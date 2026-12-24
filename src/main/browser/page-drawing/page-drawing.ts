import { BaseWindow } from 'electron'
import type { Browser } from '../browser.js'
import { findTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { subscribePageScreencast } from '../page-screencast/page-screencast.js'
import { perBrowser } from '../per-browser.js'

/**
 * How long a page goes on drawing after an agent's last call on it, so that what the call started, such as a
 * transition or a picture loading as it scrolls into view, finishes while the agent decides what to do next.
 */
export const AGENT_DRAWING_LINGER_MS = 5_000

/**
 * Chromium slows a page whose frames nobody takes to one a second, so a drawn page has a reader of its screencast, as
 * small as can be because only that there is one counts. Electron's own `beginFrameSubscription` would copy each frame
 * whole, and ends Hronaut when the page's renderer crashes meanwhile.
 */
const DRAWING_SCREENCAST = { maxWidth: 16, maxHeight: 16, quality: 1, everyNthFrame: 1 }

/** A page drawn out of sight: whether it is, the frames it presented, and who waits for the first. */
interface DrawnPage {
  /** How many calls and captures need the page drawn now. */
  users: number
  linger?: NodeJS.Timeout
  /**
   * Holds the page while it is drawn out of sight. It is never shown, so it takes no focus and no place on the screen
   * or the taskbar. Each page has its own: on macOS only the first page of such a window keeps its frame rate.
   */
  window?: BaseWindow
  /** The reader of the page's screencast, until it is let go or the screencast ends. */
  reader?: { stop: () => void }
  /** Counts the page as shown again once it has another renderer. */
  navigated?: () => void
  presented: boolean
  waiting: Set<() => void>
}

interface PageDrawingState {
  pages: Map<BrowserTab, DrawnPage>
  /** Whether the pages follow the main window as it shows and hides, which they do from the first page on. */
  following: boolean
  /**
   * Set once a window goes that this did not close. Only quitting closes them, which Hronaut never takes back, and
   * quitting waits for every window, so no page gets one from then on.
   */
  quitting: boolean
}

const pageDrawingOf = perBrowser((): PageDrawingState => ({ pages: new Map(), following: false, quitting: false }))

/** Has a page go back to the main window as that window shows, and be drawn out of sight again once it is gone. */
function followMainWindow(browser: Browser): void {
  const drawing = pageDrawingOf(browser)
  if (drawing.following) return
  drawing.following = true
  const follow = (): void => reconcilePageDrawing(browser)
  browser.window.on('show', follow)
  browser.window.on('restore', follow)
  browser.window.on('hide', follow)
  browser.window.on('minimize', follow)
  // An agent's call can still open a page's window between quitting closing the others and the main window.
  browser.window.on('closed', () => {
    drawing.quitting = true
    disposePageDrawing(browser)
  })
}

/** Whether the main window is on screen, neither hidden in the tray nor minimized. */
export function mainWindowShown(browser: Browser): boolean {
  return browser.window.isVisible() && !browser.window.isMinimized()
}

/** Whether the main window shows the tab's page: the active tab's, or a split view pane's. */
export function pageShownInWindow(browser: Browser, tab: BrowserTab): boolean {
  return mainWindowShown(browser) && (tab.id === browser.activeTabId || browser.splitViewContains(tab.id))
}

/** Whether the tab's page is drawn out of sight now, in a window of its own; `whenPagePresents` tells of its first frame. */
export function pageDrawnOutOfSight(browser: Browser, tab: BrowserTab): boolean {
  return pageDrawingOf(browser).pages.get(tab)?.window !== undefined
}

/**
 * Whether native input that needs a drawn page, such as a held key or the wheel, may go to the tab: with the main
 * window on screen, only to the one page it shows, uncovered, and with that window in the tray or minimized, to a page
 * drawn for its agent.
 */
export function pageTakesNativeInput(browser: Browser, tab: BrowserTab): boolean {
  if (!mainWindowShown(browser)) return pageDrawnOutOfSight(browser, tab)
  return browser.activeTabId === tab.id && !browser.splitView && !browser.browserContentOccluded
    && tab.view.getVisible() && browser.window.contentView.children.includes(tab.view)
}

/**
 * Keeps the tab's page drawn until the returned release is called, and `lingerMs` longer. Chromium draws no page
 * outside a window on screen: its animation frames, transitions and intersection observers stop and its timers slow
 * down, so a page an agent works in behind another tab, or while Hronaut is in the tray, would never get on.
 */
export function keepPageDrawn(browser: Browser, tab: BrowserTab, lingerMs = 0): () => void {
  followMainWindow(browser)
  const { pages } = pageDrawingOf(browser)
  const page = pages.get(tab) ?? { users: 0, presented: false, waiting: new Set() }
  pages.set(tab, page)
  page.users += 1
  clearTimeout(page.linger)
  page.linger = undefined
  reconcilePage(browser, tab, page)
  let released = false
  return () => {
    if (released) return
    released = true
    page.users -= 1
    if (page.users > 0 || pages.get(tab) !== page) return
    if (lingerMs <= 0) {
      letPageRest(browser, tab, page)
      return
    }
    page.linger = setTimeout(() => letPageRest(browser, tab, page), lingerMs)
    page.linger.unref()
  }
}

/** Calls back once the page has presented a frame since it was last drawn out of sight; returns how to stop waiting. */
export function whenPagePresents(browser: Browser, tab: BrowserTab, presented: () => void): () => void {
  const page = pageDrawingOf(browser).pages.get(tab)
  if (!page || page.presented) {
    presented()
    return () => undefined
  }
  page.waiting.add(presented)
  return () => { page.waiting.delete(presented) }
}

/** Moves each page that is to be drawn to where it is drawn now, after what the main window shows changed. */
export function reconcilePageDrawing(browser: Browser): void {
  for (const [tab, page] of pageDrawingOf(browser).pages) reconcilePage(browser, tab, page)
}

/** Stops drawing a tab's page, as when the tab closes. */
export function forgetPageDrawing(browser: Browser, tab: BrowserTab): void {
  const page = pageDrawingOf(browser).pages.get(tab)
  if (page) letPageRest(browser, tab, page)
}

/** Stops drawing every page and closes the windows that held them, as the browser stops. */
export function disposePageDrawing(browser: Browser): void {
  const { pages } = pageDrawingOf(browser)
  for (const page of pages.values()) {
    clearTimeout(page.linger)
    page.reader?.stop()
    const { window } = page
    page.window = undefined
    window?.destroy()
  }
  pages.clear()
}

function letPageRest(browser: Browser, tab: BrowserTab, page: DrawnPage): void {
  clearTimeout(page.linger)
  const { pages } = pageDrawingOf(browser)
  if (pages.get(tab) === page) pages.delete(tab)
  stopDrawing(browser, tab, page)
}

function tabIsLive(browser: Browser, tab: BrowserTab): boolean {
  return !browser.destroyed && !browser.window.isDestroyed() && findTab(browser, tab.id) === tab && !tab.webContents.isDestroyed()
}

function reconcilePage(browser: Browser, tab: BrowserTab, page: DrawnPage): void {
  // A page frozen on request stays as it is, and a sleeping tab shows no page of its own.
  const wanted = tabIsLive(browser, tab) && !pageShownInWindow(browser, tab)
    && !tab.sleeping && tab.pageLifecycleState === 'active' && tab.pageLifecycleOperation?.requestedState !== 'frozen'
  if (!wanted) stopDrawing(browser, tab, page)
  else if (!page.window) {
    if (!pageDrawingOf(browser).quitting) startDrawing(browser, tab, page)
  }
  // Selecting the tab puts its page in the main window, which draws nothing while it is in the tray.
  else if (!page.window.contentView.children.includes(tab.view)) drawInWindow(browser, tab, page, page.window)
  else if (!page.reader) readFrames(browser, tab, page)
}

function startDrawing(browser: Browser, tab: BrowserTab, page: DrawnPage): void {
  openWindow(browser, tab, page)
  page.navigated = () => drawAfterNavigation(browser, tab, page)
  tab.webContents.on('did-navigate', page.navigated)
}

function openWindow(browser: Browser, tab: BrowserTab, page: DrawnPage): void {
  // As large as the main window, whose places the views keep: a page wholly outside its window never learns that its
  // view was resized. A minimized window on Windows reports no content area, so this goes by its restored size.
  const { width, height } = browser.window.getNormalBounds()
  const window = new BaseWindow({ show: false, width, height, frame: false, focusable: false, skipTaskbar: true })
  page.window = window
  window.once('closed', () => {
    if (page.window !== window) return
    pageDrawingOf(browser).quitting = true
    page.window = undefined
    page.reader?.stop()
    page.reader = undefined
  })
  drawInWindow(browser, tab, page, window)
}

/**
 * Has the page drawn on after it went somewhere: another site, or a page loaded after a crash, comes with a renderer
 * that Chromium takes for hidden and never draws. On macOS that renderer draws only one frame a second once the page
 * was captured, which nothing but a window of its own again puts right.
 */
function drawAfterNavigation(browser: Browser, tab: BrowserTab, page: DrawnPage): void {
  const { window } = page
  if (!window) return
  if (process.platform !== 'darwin' || pageDrawingOf(browser).quitting) {
    countAsShown(tab)
    return
  }
  openWindow(browser, tab, page)
  window.destroy()
}

/**
 * Has Chromium count the page as shown though its window is not, as it does without throttling. Only a change of the
 * setting makes it look again, and a page that was just moved may already have throttling off.
 */
function countAsShown({ webContents }: BrowserTab): void {
  webContents.setBackgroundThrottling(true)
  webContents.setBackgroundThrottling(false)
}

function drawInWindow(browser: Browser, tab: BrowserTab, page: DrawnPage, window: BaseWindow): void {
  const { view } = tab
  try {
    // The view keeps its place and size, so the page's viewport stays the one it has in front.
    window.contentView.addChildView(view)
    view.setVisible(true)
    countAsShown(tab)
    readFrames(browser, tab, page)
  } catch (error) {
    // Electron can tear a view down as its page closes or its renderer exits.
    console.warn(`[browser] Could not draw tab ${tab.id} out of sight:`, error)
  }
}

/** Takes the page's frames from now on, anew when it already does, and tells who waits of the first. */
function readFrames(browser: Browser, { webContents }: BrowserTab, page: DrawnPage): void {
  page.reader?.stop()
  page.presented = false
  let stopped = false
  let unsubscribe: (() => void) | undefined
  const reader = {
    stop: (): void => {
      stopped = true
      unsubscribe?.()
    }
  }
  page.reader = reader
  // As while the page's Developer Tools are open, which use its only debugger connection: the page draws slowly then.
  const ended = (): void => { if (page.reader === reader) page.reader = undefined }
  subscribePageScreencast(browser, webContents, DRAWING_SCREENCAST, {
    frame: () => {
      if (page.presented || page.reader !== reader) return
      page.presented = true
      for (const presented of [...page.waiting]) presented()
      page.waiting.clear()
    },
    stopped: ended
  }).then((stop) => {
    unsubscribe = stop
    if (stopped) stop()
  }, ended)
}

function stopDrawing(browser: Browser, tab: BrowserTab, page: DrawnPage): void {
  const { window } = page
  if (!window) return
  page.window = undefined
  page.reader?.stop()
  page.reader = undefined
  try {
    if (!tab.webContents.isDestroyed()) {
      if (page.navigated) tab.webContents.removeListener('did-navigate', page.navigated)
      tab.webContents.setBackgroundThrottling(true)
    }
    const held = window.contentView.children.includes(tab.view)
    if (held) window.contentView.removeChildView(tab.view)
    if (tabIsLive(browser, tab) && (tab.id === browser.activeTabId || browser.splitViewContains(tab.id))) {
      // Below what Hronaut draws over the pages, such as its toasts.
      if (held) browser.window.contentView.addChildView(tab.view, 0)
      browser.layout()
    }
  } catch (error) {
    console.warn(`[browser] Could not stop drawing tab ${tab.id} out of sight:`, error)
  } finally {
    window.destroy()
  }
}
