import { app } from 'electron'
import { join } from 'node:path'
import type { createAgentServices } from '../agent-services.js'
import type { AppIpcServices } from '../app-ipc.js'
import { createBrowserQuestions } from '../browser-questions.js'
import type { createBrowserShortcutRouting } from '../browser-shortcut-routing.js'
import type { BrowserOptions } from '../browser/browser.js'
import { forgetWorkspaceVisualBaselines } from '../browser/visual-compare/visual-baseline-store.js'
import { fillCredentialWhileMcpPaused } from '../credentials/credential-fill-pause.js'
import type { DownloadsUnderWayIcons } from '../download-progress/download-progress-icon.js'
import { trustedShellUrl } from '../ipc-guards.js'
import { createWalletLifecycleCallbacks } from '../wallet/lifecycle-callbacks.js'
import type { createApplicationMenu } from '../windows/application-menu.js'
import { DOWNLOADS_IPC } from '../../shared/ipc/downloads.js'
import { TABS_IPC } from '../../shared/ipc/tabs.js'
import type { Profile } from './open-profile.js'

interface BrowserOptionsHost {
  /** The partition of the profile's persistent browser session. */
  partition: string
  profile: Profile
  /** The services the browser tells what its tabs do, all created before it. */
  services: AppIpcServices
  receipts: ReturnType<typeof createAgentServices>
  shortcuts: ReturnType<typeof createBrowserShortcutRouting>
  requestHelp: ReturnType<typeof createApplicationMenu>['requestHelp']
  downloadsUnderWayIcons: DownloadsUnderWayIcons
}

/** What the browser starts with, and what it asks and tells the rest of the app as its tabs change. */
export function createBrowserOptions(host: BrowserOptionsHost): BrowserOptions {
  const { partition, profile, services, receipts, shortcuts, requestHelp, downloadsUnderWayIcons } = host
  const {
    tabs, mcpRuntime, walletRuntime, credentialRuntime, settingsState, userAttentionLifecycle,
    mainWindowRefs, trustedDialogs, takeOvers, undoOffers, mcpActionTracker, spellCheck
  } = services
  const { text, browserDownloadOptions } = services.settingsRuntime
  const { shellTooltips, statusBubble, sidebarOverlay, toastOverlay, agentCards } = services.shellOverlays
  const { sendToPanelWindow, reportBrowserActionFailure, showWindow } = services.shellWindows
  const { acknowledgeUserAttention, endUserAttention, reconcileUserAttention } = services.trayAttention
  const { configureBrowserSession, publishSitePermissions, forgetWorkspaceSitePermissions } = services.browserSessions
  const { copyTextToClipboard, copyPageImageToClipboard, copyVideoFrameToClipboard, reportClipboardFailure } = services.clipboard
  const { setMcpPaused, acquireTemporaryMcpPause } = services.mcpControl
  const { offerToSaveCredential, rememberSuggestedPassword } = services.credentials

  return {
    partition,
    sessionDataPath: app.getPath('sessionData'),
    storePath: join(app.getPath('userData'), 'tabs.json'),
    tabHistoryPath: join(app.getPath('userData'), 'tab-history.json'),
    closedTabsPath: join(app.getPath('userData'), 'closed-tabs.json'),
    downloadHistory: profile.downloadHistory,
    requireExistingMetadata: profile.requireExistingWorkspaceMetadata,
    mcpUrl: mcpRuntime.url,
    profilePath: app.getPath('userData'),
    ...browserDownloadOptions(),
    memorySaverEnabled: settingsState.current.memorySaverEnabled,
    memorySaverTimeoutMinutes: settingsState.current.memorySaverTimeoutMinutes,
    followAgentActivity: settingsState.current.followAgentActivity,
    getShowAgentCursor: () => settingsState.current.showAgentCursor,
    getChallengeDetectionEnabled: () => settingsState.current.challengeDetectionEnabled,
    getOmitAgentUrlDetail: () => settingsState.current.omitAgentUrlDetail,
    getSearchEngine: () => settingsState.current.searchEngine,
    spellCheck,
    offersSpellCheckLanguages: () => spellCheck.languages().available.length > 0,
    openSpellCheckSettings: () => requestHelp('settings'),
    sitePermissionStore: () => profile.sitePermissionStore,
    onSitePermissionsChanged: publishSitePermissions,
    getLocale: () => settingsState.resolvedLocale,
    getTabPosition: () => settingsState.current.tabPosition,
    // Hronaut's own pages, the main window and its overlays among them, all load from the shell's folder.
    isInterfacePage: (url) => url.startsWith(new URL('.', trustedShellUrl()).href),
    configureSession: configureBrowserSession,
    showWindow,
    onUserInteraction: (touched) => {
      // A key press in a page hides a shell tooltip, as it hides a native one.
      shellTooltips.hide()
      acknowledgeUserAttention(touched)
      if (touched) takeOvers.touched(touched.tabId, touched.workspaceId)
    },
    getTabAttention: (tabId, workspaceId) => userAttentionLifecycle.forTab(tabId, workspaceId),
    resolveTabAttention: (id, tabId, workspaceId) => {
      if (!userAttentionLifecycle.resolve(id, tabId, workspaceId)) return
      mcpRuntime.server?.recordAgentAnswer(id, 'handedBack')
      endUserAttention(id)
      takeOvers.resolvedOn(tabId)
    },
    onWorkspaceNavigationDecision: receipts.recordSiteAccess,
    onWorkspaceClosed: (workspaceId) => {
      mcpRuntime.server?.forgetAgentWorkspaceSteps(workspaceId)
      receipts.finalizeWorkspaceReceipts(workspaceId)
    },
    onWorkspaceForgotten: (workspaceId) => {
      void forgetWorkspaceSitePermissions(workspaceId)
      void forgetWorkspaceVisualBaselines(app.getPath('userData'), workspaceId)
    },
    shortcutAvailable: shortcuts.pageShortcutAvailable,
    agentWorkingOnTab: (tabId, workspaceId) => takeOvers.available(tabId, workspaceId) !== undefined,
    onShortcutRequested: shortcuts.runPageShortcut,
    copyText: copyTextToClipboard,
    copyImageAt: copyPageImageToClipboard,
    copyVideoFrameAt: copyVideoFrameToClipboard,
    onClipboardCopyFailed: reportClipboardFailure,
    onActionFailed: reportBrowserActionFailure,
    offerUndo: (action) => undoOffers.offer(action),
    endUndo: () => undoOffers.end(),
    onStateChanged: (state) => {
      reconcileUserAttention(state)
      sendToPanelWindow(TABS_IPC.stateChanged, state)
      services.agentPresence.scheduleAgentPresencePublish()
    },
    onChanged: () => {
      // A page view attached meanwhile goes on top of the open rail's, the toast's and the card's views; put them back
      // above it at once, the toast above the rail and the card above the toast.
      statusBubble.restack()
      sidebarOverlay.restack()
      toastOverlay.restack()
      agentCards.restack()
    },
    // The rail opened over the page and the status bubble come down over a page in full screen, which the window may not
    // report itself.
    onPageFullscreenChanged: () => {
      sidebarOverlay.relayout()
      statusBubble.layoutChanged()
    },
    // Chrome's status bubble: the address of the link the person points at, at the page's bottom corner.
    onPageTargetUrl: (tabId, url) => statusBubble.targetUrl(tabId, url),
    onPagePointer: (tabId, pointer) => {
      if (pointer) statusBubble.pointerMoved(tabId, pointer.x, pointer.y)
      else statusBubble.pointerLeft(tabId)
    },
    onPagesLaidOut: () => statusBubble.layoutChanged(),
    onDownloadsChanged: (downloads) => {
      sendToPanelWindow(DOWNLOADS_IPC.changed, downloads)
      downloadsUnderWayIcons.show(downloads)
    },
    ...createBrowserQuestions({ trustedDialogs, tabs, mainWindowRefs, text }),
    ...createWalletLifecycleCallbacks(() => walletRuntime.broker),
    ...services.collections.pageHistoryCallbacks,
    onCredentialSubmitted: offerToSaveCredential,
    suggestedPasswords: {
      available: () => credentialRuntime.storageStatus.available && credentialRuntime.store !== null,
      whileAgentsPaused: (fill) => fillCredentialWhileMcpPaused({
        pausePersistently: () => { setMcpPaused(true) },
        acquireTemporaryPause: acquireTemporaryMcpPause,
        getActiveRequestCount: () => mcpRuntime.server?.getActiveRequestCount() ?? mcpActionTracker.activeCount,
        fill
      }),
      suggested: rememberSuggestedPassword
    }
  }
}
