import { setTimeout as delay } from 'node:timers/promises'
import { powerMonitor, type WebContents, type WebFrameMain } from 'electron'
import { pageScript } from '../../../shared/page-script.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { ISOLATED_WORLDS } from '../isolated-worlds.js'
import { selectTabForPerson } from '../tab-selection/person-tab-switch.js'
import { leftPictureInPictureInPage } from './picture-in-picture-return.page.js'

const LEFT_PICTURE_IN_PICTURE_SCRIPT = pageScript(leftPictureInPictureInPage)
/** How long after a video left Picture in picture its window's close button may still pause it. */
const CLOSE_PAUSES_WITHIN_MS = 150
/** A person who clicked Back to tab used the computer this recently (s); a page that ends it by itself moves nothing. */
const CLICKED_WITHIN_S = 1

/**
 * Shows the tab a video in Picture in picture plays in once the person clicks **Back to tab** on it, as Chrome does.
 * Electron only closes the window then and tells nobody, so each frame showing one is asked to say when its video leaves
 * it, from the moment the page loses the keyboard: the person is in another tab or app by the time they come back.
 */
export function attachPictureInPictureReturn(browser: Browser, tab: BrowserTab, webContents: WebContents): void {
  const asked = new Set<string>()
  let playedMedia = false
  let pausedAt = -Infinity
  const askFrame = async (frame: WebFrameMain): Promise<void> => {
    const id = `${frame.processId}:${frame.frameToken}`
    if (asked.has(id) || frame.isDestroyed() || frame.detached) return
    asked.add(id)
    try {
      const left = await (frame === webContents.mainFrame
        ? webContents.executeJavaScriptInIsolatedWorld(ISOLATED_WORLDS.pictureInPicture, [{ code: LEFT_PICTURE_IN_PICTURE_SCRIPT }])
        : frame.executeJavaScript(LEFT_PICTURE_IN_PICTURE_SCRIPT))
      if (left !== true) return
      const leftAt = performance.now()
      await delay(CLOSE_PAUSES_WITHIN_MS)
      if (pausedAt >= leftAt - CLOSE_PAUSES_WITHIN_MS) return
      await showTab(browser, tab)
    } catch {
      // The frame went away or cannot run scripts, so its video no longer shows or was never seen.
    } finally {
      asked.delete(id)
    }
  }
  webContents.on('media-started-playing', () => { playedMedia = true })
  webContents.on('media-paused', () => { pausedAt = performance.now() })
  webContents.on('did-navigate', () => {
    playedMedia = false
    asked.clear()
  })
  webContents.on('blur', () => {
    if (!playedMedia || webContents.isDestroyed()) return
    for (const frame of webContents.mainFrame.framesInSubtree) void askFrame(frame)
  })
}

async function showTab(browser: Browser, tab: BrowserTab): Promise<void> {
  if (browser.tabs.get(tab.id) !== tab || browser.window.isDestroyed()) return
  // An agent's command that ends it is not the person coming back.
  if (browser.mcpActivitiesByTab.get(tab.id)?.size || powerMonitor.getSystemIdleTime() > CLICKED_WITHIN_S) return
  if (browser.activeTabId !== tab.id) await selectTabForPerson(browser, tab.id)
  browser.options.showWindow?.()
}
