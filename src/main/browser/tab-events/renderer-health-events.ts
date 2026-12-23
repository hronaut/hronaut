import type { WebContents } from 'electron'
import { translate, type MessageKey } from '../../../shared/i18n.js'
import type { SupportedLocale } from '../../../shared/locale.js'
import type { BrowserPageProblem } from '../../../shared/types.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { appendConsoleMessage } from '../console-messages/console-messages.js'
import { setEmulationViewSize } from '../emulation/emulation-view-size.js'
import { cancelNativeSelectionSessions } from '../native-selections/native-selections.js'
import { markNetworkConditionsUnknown } from '../network-conditions/network-conditions.js'
import { invalidateTabOverviewPreview } from '../tab-overview-previews/tab-overview-previews.js'
import { publishChange } from '../browser-state/browser-state.js'
import { pageOwnTitle } from './page-own-title.js'
import { pageScript } from '../../../shared/page-script.js'
import { ISOLATED_WORLDS } from '../isolated-worlds.js'
import { answerHangCheckInPage } from './hang-check.page.js'
import { printDialogHolds } from '../print-dialog-guard.js'
import { endedByPersonOf } from '../task-manager/task-manager.js'

/** How long input may go unanswered before the page shows it is not responding, as long as Chrome's hang monitor waits. */
export const HANG_DELAY_MS = 15_000

/** Each page's hang check, which input the page receives starts, as does a debugger operation the page never answered. */
const hangChecks = new WeakMap<WebContents, () => void>()

/**
 * Asks the page to show it still answers, as a person's input does: a page that does not within HANG_DELAY_MS shows
 * that it is not responding, which a reload replaces. For a page that left a debugger command unanswered.
 */
export function checkPageResponds(webContents: WebContents): void {
  hangChecks.get(webContents)?.()
}

/** The message explaining each reason Electron gives for a renderer exit. */
const RENDERER_FAILURE_MESSAGES: Record<string, MessageKey> = {
  'abnormal-exit': 'native.pageProblem.abnormalExit',
  crashed: 'native.pageProblem.crashed',
  'integrity-failure': 'native.pageProblem.integrityFailure',
  killed: 'native.pageProblem.killed',
  'launch-failed': 'native.pageProblem.launchFailed',
  oom: 'native.pageProblem.outOfMemory'
}

/** The problem a tab shows after its renderer exits, localized, with the exit reason and code. */
function rendererFailureProblem(locale: SupportedLocale, url: string, reason: string, exitCode: number): BrowserPageProblem {
  return {
    kind: 'renderer-gone',
    title: translate(locale, 'native.pageProblem.rendererTitle'),
    message: translate(locale, RENDERER_FAILURE_MESSAGES[reason] ?? 'native.pageProblem.rendererDefault'),
    url,
    reason,
    exitCode
  }
}

/**
 * Follows the page's renderer exits and hangs. An exit advances the
 * emulation and native input generations, marks emulation and pending
 * request conditions unknown, stops sizing the view for emulation and drops
 * the tab's overview preview; unless renderer recovery caused it, it also
 * ends network waits and selection sessions, marks a held lifecycle unknown,
 * shows the problem and logs it. A hang shows a problem that responding
 * clears.
 *
 * Chromium reports no hang while a debugger is attached to the page, and Hronaut keeps one attached to every tab, so
 * Electron's `unresponsive` never came for a page stuck in a loop. As Chrome's hang monitor does, input the page has
 * not answered within HANG_DELAY_MS shows the problem: each input that finds no check under way asks the page to
 * answer in a world of its own, which a stuck main thread cannot do; so does a debugger operation the page never
 * answered. A page loading its document, holding an alert or the print dialog, which keep its main thread waiting, or
 * paused in the person's DevTools, is not checked, and a check that a navigation overtook shows nothing.
 */
export function attachRendererHealthEvents(browser: Browser, tab: BrowserTab, webContents: WebContents): void {
  webContents.on('render-process-gone', (_event, details) => {
    // Ended from the Task manager, the page was terminated as the person asked rather than crashed, as Chrome says.
    const reason = endedByPersonOf(browser).take(webContents) ? 'killed' : details.reason
    if (tab.networkConditionApplication === 'pending') markNetworkConditionsUnknown(tab)
    tab.emulationContextGeneration++
    tab.emulationRevision++
    tab.emulationApplication = 'unknown'
    tab.nativeInputEnvironmentGeneration++
    publishChange(browser, false)
    setEmulationViewSize(browser, tab, undefined)
    invalidateTabOverviewPreview(browser, tab)
    browser.tabOverviewPreviewCaptures.cancelPending(tab.id)
    if (browser.rendererRecovery.expectsExit(webContents)) return
    browser.networkWaitController.reject(tab.id, 'The tab renderer became unavailable while waiting for network activity.')
    cancelNativeSelectionSessions(browser, tab)
    if (tab.pageLifecycleState !== 'active') {
      tab.pageLifecycleState = 'unknown'
      tab.pageLifecycleUnknownRequest ??= 'frozen'
    }
    tab.loading = false
    // The tab keeps its page's title, as Chrome's crashed tab does: its icon and the problem row say what happened. A page
    // that crashes while it loads reports a failed load first, which titled the tab Site unavailable.
    tab.title = pageOwnTitle(tab, () => browser.navigationHistorySnapshot(tab))
    tab.pageProblem = rendererFailureProblem(browser.options.getLocale(), tab.url, reason, details.exitCode)
    appendConsoleMessage(tab, {
      timestamp: new Date().toISOString(),
      level: 'error',
      message: `Renderer process exited: ${reason} (exit code ${details.exitCode})`,
      lineNumber: 0,
      sourceId: tab.url,
      kind: 'lifecycle'
    }, 'lifecycle')
    publishChange(browser)
  })
  const showUnresponsive = (): void => {
    tab.pageProblem = {
      kind: 'unresponsive',
      title: browser.text('native.dialog.unresponsiveTitle'),
      message: browser.text('native.dialog.unresponsiveMessage'),
      url: tab.url
    }
    publishChange(browser, false)
  }
  const clearUnresponsive = (): void => {
    if (tab.pageProblem?.kind !== 'unresponsive') return
    tab.pageProblem = undefined
    publishChange(browser, false)
  }
  webContents.on('unresponsive', showUnresponsive)
  webContents.on('responsive', clearUnresponsive)

  // When the latest check started; a check whose answer never comes, as when the page goes away, gives way to a new
  // one after HANG_DELAY_MS.
  let checkStartedAt: number | undefined
  const waitsOnPurpose = (): boolean => webContents.isDestroyed() || webContents.isCrashed() || webContents.isLoadingMainFrame()
    || webContents.isDevToolsOpened() || tab.dialog !== undefined || printDialogHolds(webContents)
  const checkResponds = (): void => {
    if (checkStartedAt !== undefined && performance.now() - checkStartedAt < HANG_DELAY_MS) return
    if (waitsOnPurpose()) return
    const startedAt = performance.now()
    const navigation = tab.navigationGeneration
    checkStartedAt = startedAt
    const timer = setTimeout(() => {
      if (!waitsOnPurpose() && !tab.pageProblem && tab.navigationGeneration === navigation) showUnresponsive()
    }, HANG_DELAY_MS)
    void webContents.executeJavaScriptInIsolatedWorld(ISOLATED_WORLDS.hangCheck, [{ code: pageScript(answerHangCheckInPage) }])
      .then(() => {
        if (!webContents.isDestroyed()) clearUnresponsive()
      }, () => undefined)
      .finally(() => {
        clearTimeout(timer)
        if (checkStartedAt === startedAt) checkStartedAt = undefined
      })
  }
  webContents.on('input-event', checkResponds)
  hangChecks.set(webContents, checkResponds)
}
