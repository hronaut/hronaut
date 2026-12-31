import { pageScript } from '../../../shared/page-script.js'
import { boundedSnapshotDelta, type BrowserSnapshotDeltaChange } from '../../../shared/snapshot-delta.js'
import type { BrowserSnapshot } from '../../../shared/snapshot.js'
import type { Browser } from '../browser.js'
import { getTab } from '../browser-core.js'
import { ISOLATED_WORLDS } from '../isolated-worlds.js'
import { pageAtRestInPage } from './changes-after-action.page.js'
import { snapshotDetails } from './page-snapshots.js'

/** How long the page must stay as it is to count as done with the action, and how long it may take. */
const QUIET_MS = 150
const MAX_WAIT_MS = 1_500
/** A page that reads slower than this goes without. */
const READ_MS = 5_000
const SNAPSHOT_CHARS = 100_000
const REPORT_CHARS = 6_000

export type PageChangesAfterAction = {
  /** What a snapshot shows differently since just before the action, whatever caused it. */
  status: 'changed' | 'unchanged'
  changes: BrowserSnapshotDeltaChange[]
  /** Further changes beyond the listed bound. */
  more?: number
  /** The page is longer than was compared. */
  partial?: true
} | {
  /** The tab shows another document, so there is nothing to compare. */
  status: 'new-page'
} | {
  /** A website dialog holds the page, so it cannot be read until the dialog is answered. */
  status: 'dialog'
} | {
  status: 'unavailable'
  reason: string
}

async function within<T>(milliseconds: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([work, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('The page did not answer in time')), milliseconds)
    })])
  } finally { clearTimeout(timer) }
}

const unavailable = (error: unknown): PageChangesAfterAction => ({
  status: 'unavailable', reason: error instanceof Error ? error.message : String(error)
})

/**
 * Reads the tab's page before an action. The function it returns then waits until the page rests and tells what a
 * snapshot shows differently. Neither reading fails the action, and the refs the agent has stay usable.
 */
export async function pageChangesFromNowOn(browser: Browser, tabId: string): Promise<() => Promise<PageChangesAfterAction>> {
  const tab = getTab(browser, tabId)
  const { webContents, documentGeneration } = tab
  const read = (): Promise<BrowserSnapshot> => within(READ_MS, snapshotDetails(browser, tabId, SNAPSHOT_CHARS, undefined, undefined, true))
  let before: BrowserSnapshot
  try { before = await read() } catch (error) { return async () => unavailable(error) }
  const anotherPage = (): boolean => tab.webContents !== webContents || webContents.isDestroyed()
    || tab.documentGeneration !== documentGeneration || webContents.isLoadingMainFrame()
  return async () => {
    try {
      if (tab.dialog) return { status: 'dialog' }
      // A document that goes away never answers, so main stops waiting for it by itself.
      await within(MAX_WAIT_MS + 500, webContents.executeJavaScriptInIsolatedWorld(
        ISOLATED_WORLDS.snapshot, [{ code: pageScript(pageAtRestInPage, QUIET_MS, MAX_WAIT_MS) }], false
      )).catch((error: unknown) => { if (!anotherPage()) throw error })
      if (anotherPage()) return { status: 'new-page' }
      const after = await read()
      if (anotherPage()) return { status: 'new-page' }
      if (after.urlDetail !== before.urlDetail) throw new Error('The person changed what agents read of addresses')
      const { status, changes, changeCounts } = boundedSnapshotDelta(before.text, after.text, REPORT_CHARS)
      const more = changeCounts.added + changeCounts.removed + changeCounts.updated - changes.length
      return { status, changes, ...(more ? { more } : {}), ...(before.truncated || after.truncated ? { partial: true } : {}) }
    } catch (error) {
      if (tab.dialog) return { status: 'dialog' }
      return anotherPage() ? { status: 'new-page' } : unavailable(error)
    }
  }
}
