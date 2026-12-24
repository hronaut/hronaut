import { powerMonitor } from 'electron'
import type { Browser } from '../browser.js'
import { tabsSaveOf } from '../browser-state/tabs-save.js'
import { disposeHeldResponses } from '../network-conditions/held-responses.js'
import { cancelFocusAfterTrustedChrome } from '../trusted-chrome-focus/trusted-chrome-focus.js'
import { detachDialogMonitoring } from '../website-dialogs/website-dialogs.js'
import { agentInputFocusOf } from '../agent-input-scope/agent-input-scope.js'
import { authorizedInputOf } from '../agent-input-authorization/agent-input-authorization.js'
import { heldResponsesOf } from '../network-conditions/held-responses.js'
import { routeChangesOf } from '../network-conditions/network-conditions.js'
import { disposePageDrawing } from '../page-drawing/page-drawing.js'
import { previewTimersOf } from '../tab-overview-previews/tab-overview-previews.js'
import { faviconDecoderOf } from '../tab-favicon/tab-favicon.js'
import { stopBackgroundWork } from './initialize-browser.js'
import { sessionCookiesOf } from '../session-hooks/session-hooks.js'

/** Stops the browser: every page closes, and every timer, listener and pending request it holds ends. */
export function destroyBrowser(browser: Browser): void {
  powerMonitor.removeListener('suspend', browser.pauseVideoForSuspend)
  browser.videoRecorder.destroy()
  if (browser.destroyed) return
  browser.splitDivider.cancel()
  cancelFocusAfterTrustedChrome(browser)
  browser.destroyed = true
  browser.pwaLifecycleRecorder.dispose()
  faviconDecoderOf(browser).dispose()
  browser.mcpActivityFollower.dispose()
  stopBackgroundWork(browser)
  tabsSaveOf(browser).cancel()
  browser.statePublication.dispose()
  browser.downloadController.clearPendingNotification()
  for (const timer of previewTimersOf(browser).values()) clearTimeout(timer)
  previewTimersOf(browser).clear()
  browser.tabOverviewPreviewCaptures.clear()
  browser.tabOverviewPreviews.clear()
  browser.tabOverviewSleepPreviews.clear()
  browser.networkWaitController.dispose()
  for (const session of browser.screenshotAreaSessions.values()) {
    session.canceled = true
    session.resolve({ canceled: true })
  }
  browser.screenshotAreaSessions.clear()
  for (const session of browser.elementPickerSessions.values()) {
    session.canceled = true
    session.resolve({ canceled: true })
  }
  browser.elementPickerSessions.clear()
  for (const tab of browser.tabs.values()) {
    browser.reproRecorder.clearReproRecording(tab)
    try {
      if (!tab.webContents.isDestroyed()) {
        detachDialogMonitoring(browser, tab.webContents)
        tab.webContents.close()
      }
    } catch {
      // The parent BrowserWindow may already have destroyed its child views during shutdown.
    }
  }
  disposePageDrawing(browser)
  browser.tabs.clear()
  browser.workspaceRegistry.dispose()
  browser.mcpActivitiesByTab.clear()
  browser.webContentsToTab.clear()
  authorizedInputOf(browser).mouse.clear()
  authorizedInputOf(browser).keyboard.clear()
  browser.downloadController.destroy()
  browser.reactInspectionController.dispose()
  browser.fixedDateController.dispose()
  browser.debuggerQueue.clear()
  routeChangesOf(browser).queues.clear()
  for (const timer of routeChangesOf(browser).refreshTimers.values()) clearTimeout(timer)
  routeChangesOf(browser).refreshTimers.clear()
  disposeHeldResponses(heldResponsesOf(browser))
  browser.defaultExecutionContexts.clear()
  browser.renderQueues.clear()
  browser.occlusionSnapshot.dispose()
  for (const releaseFocusGuard of agentInputFocusOf(browser).guardReleases.values()) releaseFocusGuard()
  agentInputFocusOf(browser).guardReleases.clear()
  browser.agentInputWebContents.clear()
  agentInputFocusOf(browser).snapshots.clear()
  for (const [browserSession, listener] of sessionCookiesOf(browser).listeners) {
    browserSession.cookies.removeListener('changed', listener)
  }
  sessionCookiesOf(browser).listeners.clear()
}
