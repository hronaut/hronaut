import { setTimeout as delay } from 'node:timers/promises'
import type { BrowserNetworkRequest } from '../../../shared/types.js'
import type { Browser } from '../browser.js'
import { getTab } from '../browser-core.js'
import type { BrowserNetworkRequestRecord } from '../network-recording.js'
import { ensureDialogMonitoring } from '../website-dialogs/website-dialogs.js'
import { currentNetworkRequests } from './network-request-records.js'
import { networkRequestSummary } from './network-request-summary.js'

/** How long nothing may start or end before the requests of an action count as done. */
const QUIET_MS = 300
const RECHECK_MS = 50
const MAX_LISTED = 20
/** Requests that stay open or report in the background, so nobody waits for them. */
const UNAWAITED = new Set(['websocket', 'eventsource', 'ping', 'media', 'prefetch', 'cspviolationreport'])

export interface RequestsAfterAction {
  /** settled: all of them ended. timed-out: some still run. dialog: a website dialog holds the page. */
  outcome: 'settled' | 'timed-out' | 'dialog'
  /** The requests that started after the action, whatever caused them, oldest first. */
  requests: BrowserNetworkRequest[]
  /** Further ones beyond the listed bound. */
  more?: number
  /** How many still ran at the end. */
  pending?: number
}

/**
 * Notes where the tab's recorded requests stand before an action. The function it returns then waits until the requests
 * that started since have ended and none has started for a moment, also on a page the action opened.
 */
export async function requestsFromNowOn(browser: Browser, tabId: string): Promise<(timeoutMs: number, signal?: AbortSignal) => Promise<RequestsAfterAction>> {
  const tab = getTab(browser, tabId)
  if (!tab.webContents.isDevToolsOpened()) await ensureDialogMonitoring(browser, tab)
  const before = tab.networkCaptureSequence
  const started = (): BrowserNetworkRequestRecord[] => currentNetworkRequests(tab).filter(request =>
    request.captureSequence > before && !UNAWAITED.has(request.resourceType.toLowerCase()))
  return async (timeoutMs, signal) => {
    const deadline = performance.now() + timeoutMs
    let seen = ''
    let quietSince = performance.now()
    let outcome: RequestsAfterAction['outcome']
    for (;;) {
      if (tab.webContents.isDestroyed()) throw new Error('The tab closed while waiting for the requests of the action')
      const requests = started()
      const pending = requests.filter(request => request.completedAt === undefined).length
      const now = performance.now()
      const state = `${tab.networkCaptureSequence}:${tab.observationGeneration}:${requests.length}:${pending}`
      if (state !== seen || pending || tab.webContents.isLoadingMainFrame()) { seen = state; quietSince = now }
      outcome = tab.dialog ? 'dialog' : now - quietSince >= QUIET_MS ? 'settled' : 'timed-out'
      if (outcome !== 'timed-out' || now >= deadline) {
        return {
          outcome,
          requests: requests.slice(0, MAX_LISTED).map(networkRequestSummary),
          ...(requests.length > MAX_LISTED ? { more: requests.length - MAX_LISTED } : {}),
          ...(pending ? { pending } : {})
        }
      }
      await delay(Math.min(RECHECK_MS, deadline - now), undefined, signal ? { signal } : undefined)
    }
  }
}
