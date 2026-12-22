import type { BrowserPageProblem } from '../../../shared/types.js'
import { findTab } from '../browser-core.js'
import type { Browser } from '../browser.js'

/** How long an agent's new tab waits to hear that its address is wrong. A refused connection or an unknown host tells in well under it. */
export const FIRST_LOAD_PROBLEM_WAIT_MS = 1_000

/**
 * Follows a tab's first load from the moment the tab exists, and resolves the problem its page shows, or nothing once
 * the page opened, the tab closed or the wait passed while the page still loads.
 */
export function firstLoadProblem(browser: Browser, tabId: string): Promise<BrowserPageProblem | undefined> {
  const contents = findTab(browser, tabId)?.webContents
  if (!contents || contents.isDestroyed()) return Promise.resolve(undefined)
  return new Promise((resolve) => {
    const settle = (): void => {
      clearTimeout(wait)
      contents.removeListener('did-navigate', settle)
      contents.removeListener('did-stop-loading', settle)
      contents.removeListener('destroyed', settle)
      resolve(findTab(browser, tabId)?.pageProblem)
    }
    const wait = setTimeout(settle, FIRST_LOAD_PROBLEM_WAIT_MS)
    contents.on('did-navigate', settle)
    contents.on('did-stop-loading', settle)
    contents.once('destroyed', settle)
  })
}
