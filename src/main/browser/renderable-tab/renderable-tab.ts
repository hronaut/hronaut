import type { WebContents } from 'electron'
import { LocalizedError } from '../../localized-error.js'
import { RendererExitedError } from '../renderer-exit-guard.js'
import type { Browser } from '../browser.js'
import { findTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { withDebugger } from '../debugger-lease/debugger-lease.js'
import { contentAreaBounds } from '../window-layout/content-area.js'
import { tabViewBounds } from '../emulation/tab-view-bounds.js'
import { keepPageDrawn, mainWindowShown, pageDrawnOutOfSight, pageShownInWindow, whenPagePresents } from '../page-drawing/page-drawing.js'
import { reconcileTabPresentation } from '../presented-view-visibility.js'

/** How long a page drawn out of sight has for its first frame before a redraw and capture probes help. */
const OFFSCREEN_FRAME_FALLBACK_MS = 1_000
/** How long a hidden page may take to present a frame. */
const OFFSCREEN_PRESENTATION_TIMEOUT_MS = 15_000
/** How long a capture holds the page's debugger for its answer once it asked the page to draw again. */
const OFFSCREEN_REDRAW_TIMEOUT_MS = 5_000
/** The pages asked to draw again for a capture that have not answered yet, which are not asked again meanwhile. */
const unansweredRedraws = new WeakSet<WebContents>()

/**
 * Runs an operation that needs the tab's page rendered, one at a time per
 * page. A tab on screen runs it directly. Otherwise its page is made to
 * present frames for as long as it takes, waiting for a presented frame unless the mode
 * needs only a surface or prints. It fails when the tab closes meanwhile, and
 * at once when the page's renderer has exited: a crashed page never presents
 * a frame.
 */
export async function withRenderableTab<T>(
  browser: Browser,
  tab: BrowserTab,
  operation: () => Promise<T>,
  mode: 'presented-frame' | 'surface' | 'print' = 'presented-frame'
): Promise<T> {
  const webContents = tab.webContents
  const webContentsId = webContents.id
  const tabIsLive = (): boolean => (
    !browser.destroyed
    && !browser.window.isDestroyed()
    && findTab(browser, tab.id) === tab
    && !webContents.isDestroyed()
  )
  const previous = browser.renderQueues.get(webContentsId) ?? Promise.resolve()
  let releaseQueue!: () => void
  const gate = new Promise<void>((resolve) => { releaseQueue = resolve })
  const tail = previous.then(() => gate)
  browser.renderQueues.set(webContentsId, tail)
  await previous

  try {
    if (!tabIsLive()) throw new LocalizedError('appErrors.pageTools.renderClosed')
    if (webContents.isCrashed()) throw new RendererExitedError(false)
    try {
      if (pageShownInWindow(browser, tab)) return await operation()

      // A page drawn for its agent is captured as it is. Another page behind the one in the window is held just outside
      // the window's viewport, where it presents frames for the capture without being told that it shows, and with no
      // such window it is drawn out of sight meanwhile.
      const besideShownPage = mainWindowShown(browser) && !pageDrawnOutOfSight(browser, tab)
      const viewSizeAtStart = tab.emulationViewSize
      const release = besideShownPage ? holdBesideShownPage(browser, tab) : keepPageDrawn(browser, tab)
      browser.offscreenCaptureTabIds.add(tab.id)
      try {
        // Electron's print pipeline does not consume a compositor screenshot.
        // Waiting for a presented frame before printToPDF can stall forever
        // under renderer pressure even though PDF generation is ready.
        if (mode === 'presented-frame') {
          await waitForPresentation(
            webContents,
            (presented) => besideShownPage ? nextFrame(browser, tab, presented) : whenPagePresents(browser, tab, presented),
            (stillWaiting) => withDebugger(browser, webContents, () => redrawPage(webContents, stillWaiting))
          )
        }
        return await operation()
      } finally {
        browser.offscreenCaptureTabIds.delete(tab.id)
        release()
        // A viewport change during the capture left the view's size to its end.
        if (tabIsLive() && tab.emulationViewSize !== viewSizeAtStart) {
          if (browser.window.contentView.children.includes(tab.view)) browser.layout()
          else tab.view.setBounds(tabViewBounds(browser, tab, contentAreaBounds(browser)))
        }
      }
    } catch (error) {
      if (!tabIsLive()) throw new LocalizedError('appErrors.pageTools.renderClosed')
      throw error
    }
  } finally {
    releaseQueue()
    if (browser.renderQueues.get(webContentsId) === tail) browser.renderQueues.delete(webContentsId)
    if (tabIsLive()) reconcileTabPresentation(browser, tab)
  }
}

/**
 * Holds a background tab's page in the visible window, outside its viewport,
 * so that it cannot cover the UI and no native window opens. Returns how to
 * put it back where the tab now belongs: the person may have selected it, or
 * an agent's call may have had it drawn out of sight, meanwhile.
 */
function holdBesideShownPage(browser: Browser, tab: BrowserTab): () => void {
  const { view, webContents } = tab
  const { contentView } = browser.window
  const bounds = view.getBounds()
  const visible = view.getVisible()
  view.setBounds({ ...bounds, x: -Math.max(1, bounds.width), y: 0 })
  contentView.addChildView(view, 0)
  view.setVisible(true)
  return () => {
    if (browser.destroyed || browser.window.isDestroyed() || findTab(browser, tab.id) !== tab || webContents.isDestroyed()) return
    if (pageShownInWindow(browser, tab)) {
      browser.layout()
      return
    }
    view.setBounds(bounds)
    if (pageDrawnOutOfSight(browser, tab)) return
    if (contentView.children.includes(view)) contentView.removeChildView(view)
    view.setVisible(visible)
  }
}

/** Calls back at the page's next frame; returns how to stop waiting for it. */
function nextFrame(browser: Browser, tab: BrowserTab, presented: () => void): () => void {
  const { webContents } = tab
  webContents.beginFrameSubscription(false, presented)
  return () => {
    // A page has one subscription, which since then may be the one that keeps it drawn for its agent.
    if (!webContents.isDestroyed() && !pageDrawnOutOfSight(browser, tab)) webContents.endFrameSubscription()
  }
}

/**
 * Makes the page draw again, as a Developer Tools screenshot of its viewport
 * does, and reports whether it drew within a bounded time. A capture that no
 * longer waits, as when the page presented while this waited for the
 * debugger, and a page that has not answered an earlier request are not
 * asked.
 */
async function redrawPage(webContents: WebContents, stillWaiting: () => boolean): Promise<boolean> {
  if (!stillWaiting() || unansweredRedraws.has(webContents)) return false
  unansweredRedraws.add(webContents)
  // Without a clip, the screenshot leaves the page's emulated viewport and its view's size alone.
  const screenshot = (async () => await webContents.debugger.sendCommand('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 10,
    fromSurface: true
  }))()
  const answered = (): void => { unansweredRedraws.delete(webContents) }
  screenshot.then(answered, answered)
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      screenshot.then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), OFFSCREEN_REDRAW_TIMEOUT_MS)
        timer.unref()
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Waits, within a bounded time, until a page not in view presents a
 * frame, requesting fresh frames and, when none comes, a redraw of the page
 * and capture probes.
 */
async function waitForPresentation(
  webContents: WebContents,
  onPresented: (presented: () => void) => () => void,
  redraw: (stillWaiting: () => boolean) => Promise<boolean>
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let finished = false
    let captureProbeInFlight = false
    let captureProbeTimer: NodeJS.Timeout | undefined
    let stopWaiting = (): void => undefined
    const finish = (error?: Error): void => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      clearInterval(invalidateTimer)
      clearTimeout(captureProbeTimer)
      stopWaiting()
      if (error) reject(error)
      else resolve()
    }
    const pageClosed = (): boolean => {
      if (!webContents.isDestroyed()) return false
      finish(new LocalizedError('appErrors.pageTools.renderFrameClosed'))
      return true
    }
    // A hidden Chromium compositor can take longer to produce its first frame
    // when several renderer processes have recently been active. Keep this
    // bounded, but allow enough time for captures on slower or heavily loaded
    // machines.
    const timer = setTimeout(() => finish(new LocalizedError('appErrors.pageTools.renderTimedOut')), OFFSCREEN_PRESENTATION_TIMEOUT_MS)
    // Chromium can miss the first request for a frame while its compositor is
    // busy. Retry within the bounded wait instead of failing for passing load.
    const invalidateTimer = setInterval(() => {
      if (pageClosed()) return
      try {
        webContents.invalidate()
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)))
      }
    }, 250)
    invalidateTimer.unref()
    const probeCapture = async (): Promise<void> => {
      if (finished || captureProbeInFlight || pageClosed()) return
      captureProbeInFlight = true
      try {
        const image = await webContents.capturePage()
        if (!image.isEmpty()) finish()
      } catch (error) {
        // A renderer that exited presents no frame, so waiting is pointless.
        if (error instanceof RendererExitedError) finish(error)
        // Otherwise the compositor may still be attaching. Retry within the
        // same bounded wait; invalidate() continues to request fresh frames.
      } finally {
        captureProbeInFlight = false
        if (!finished) {
          captureProbeTimer = setTimeout(() => { void probeCapture() }, 250)
          captureProbeTimer.unref()
        }
      }
    }
    captureProbeTimer = setTimeout(() => {
      // Overlapping a missed subscription with a direct capture can leave the capture pending under renderer pressure.
      stopWaiting()
      // An idle page can stay unpresented for good, so no frame arrives and a capture of it waits until the page draws
      // again. A page that drew again on request has presented. One that refuses, as while its Developer Tools are open,
      // is left to the probes.
      redraw(() => !finished).then((drew) => { if (drew) finish() }, () => undefined)
      void probeCapture()
    }, OFFSCREEN_FRAME_FALLBACK_MS)
    captureProbeTimer.unref()
    stopWaiting = onPresented(() => finish())
  })
}
