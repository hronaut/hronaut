import type { NativeImage } from 'electron'
import type { Browser } from '../browser.js'
import { findTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { captureTabPage } from '../element-comments/comment-marks.js'
import { shownTabIsHome } from '../home-tabs/home-tabs.js'
import { perBrowser } from '../per-browser.js'
import { PrintDialogOpenError } from '../print-dialog-guard.js'
import { RendererExitedError } from '../renderer-exit-guard.js'
import { encodePreview } from '../screenshots/image-encoder.js'
import { isHronautHomeUrl } from '../url.js'
import { WebsiteDialogOpenError } from '../website-dialog-guard.js'
import { keepBackgroundTabOverviewPreview, tabOverviewPreviewSize } from './tab-overview-previews.js'

/** How long a background tab's picture is new enough, and how soon a page that gave none is tried again. */
const BACKGROUND_PREVIEW_MAX_AGE_MS = 30_000
/** The same for a tab an agent called on since, whose page has likely changed. */
const AGENT_PREVIEW_MAX_AGE_MS = 5_000

interface BackgroundPreviews {
  /** The tabs still to picture, in the order Home shows them. */
  wanted: string[]
  running: boolean
  /** The tabs of the latest request, asked for again once a picture an agent's call has outdated may be taken anew. */
  asked: string[]
  again?: NodeJS.Timeout
  /** When each tab was last pictured, or tried, and the document it showed then. */
  taken: Map<string, { navigationGeneration: number; at: number }>
}

const backgroundPreviews = perBrowser((): BackgroundPreviews => ({ wanted: [], running: false, asked: [], taken: new Map() }))

/**
 * Takes a new picture of the given background tabs whose picture is missing or old, for the cards Home's Tabs view
 * shows now. A tab an agent opened in the background was never in view, so without this it had no picture. One page is
 * drawn at a time, only while Home is in view, and a newer request replaces the tabs still waiting; nothing is taken
 * while nobody looks. Home hears of each picture as it is kept.
 */
export function refreshBackgroundTabPreviews(browser: Browser, tabIds: readonly string[]): void {
  const previews = backgroundPreviews(browser)
  previews.wanted = [...tabIds]
  previews.asked = [...tabIds]
  for (const tabId of previews.taken.keys()) if (!findTab(browser, tabId)) previews.taken.delete(tabId)
  if (previews.running) return
  previews.running = true
  void takeWanted(browser, previews).finally(() => { previews.running = false })
}

async function takeWanted(browser: Browser, previews: BackgroundPreviews): Promise<void> {
  while (previews.wanted.length) {
    if (!homeInView(browser)) {
      previews.wanted = []
      return
    }
    const tab = findTab(browser, previews.wanted.shift()!)
    if (!tab || !canPicture(browser, tab)) continue
    const last = previews.taken.get(tab.id)
    if (last?.navigationGeneration === tab.navigationGeneration) {
      const agentCalled = tab.agentCallStartedAt > last.at
      const left = last.at + (agentCalled ? AGENT_PREVIEW_MAX_AGE_MS : BACKGROUND_PREVIEW_MAX_AGE_MS) - performance.now()
      if (left > 0) {
        // Nothing else may ask after an agent's last call, so what that call left on the page is pictured in time.
        if (agentCalled) askAgain(browser, previews, left)
        continue
      }
    }
    previews.taken.set(tab.id, { navigationGeneration: tab.navigationGeneration, at: performance.now() })
    try {
      await picture(browser, tab)
    } catch (error) {
      // A page that crashed, or that a dialog holds, keeps the picture it has.
      if (error instanceof RendererExitedError || error instanceof PrintDialogOpenError || error instanceof WebsiteDialogOpenError) continue
      if (!browser.destroyed && findTab(browser, tab.id) === tab && !tab.webContents.isDestroyed()) {
        console.warn(`[browser] Could not picture the background tab ${tab.id}:`, error)
      }
    }
  }
}

function askAgain(browser: Browser, previews: BackgroundPreviews, afterMs: number): void {
  if (previews.again) return
  previews.again = setTimeout(() => {
    previews.again = undefined
    if (!browser.destroyed) refreshBackgroundTabPreviews(browser, previews.asked)
  }, afterMs)
  previews.again.unref()
}

function homeInView(browser: Browser): boolean {
  return !browser.destroyed && !browser.window.isDestroyed() && browser.window.isVisible() && !browser.window.isMinimized() && shownTabIsHome(browser)
}

/** Whether the tab is a loaded page in the background that no agent's call is working in now. */
function canPicture(browser: Browser, tab: BrowserTab): boolean {
  return !isHronautHomeUrl(tab.url)
    && !tab.webContents.isDestroyed()
    && !tab.webContents.isCrashed()
    && !tab.sleeping
    && !tab.wakePromise
    && !tab.loading
    && !tab.webContents.isLoadingMainFrame()
    && tab.webContents.getURL() !== ''
    && tab.id !== browser.activeTabId
    && !browser.splitViewContains(tab.id)
    && !browser.mcpActivitiesByTab.has(tab.id)
    && !browser.cssStatePreview.active(tab)
}

async function picture(browser: Browser, tab: BrowserTab): Promise<void> {
  const frame = { navigationGeneration: tab.navigationGeneration, overviewPreviewSequence: tab.overviewPreviewSequence }
  const captured = await captureTabPage(browser, tab, async (): Promise<NativeImage | undefined> => (
    // The page may have navigated or come into view while it waited for its turn.
    canPicture(browser, tab) ? tab.webContents.capturePage() : undefined
  ))
  if (!captured || captured.isEmpty() || tab.loading) return
  const preview = encodePreview(captured, tabOverviewPreviewSize(browser))
  keepBackgroundTabOverviewPreview(browser, tab, preview, frame)
  await preview
}
