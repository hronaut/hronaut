import { app, BrowserWindow, dialog, nativeImage, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import type { AgentServicesState } from './agent-services.js'
import { registerAgentPresenceIpc } from './agents/agent-presence-ipc.js'
import type { createAgentPresence } from './agents/agent-presence.js'
import type { TakeOverOffers } from './agents/take-over-offers.js'
import type { AppQuitState } from './app-lifecycle.js'
import { registerAppRestartIpc } from './app-restart.js'
import { registerAttentionIpc } from './attention/attention-ipc.js'
import type { createTrayAttention, UserAttentionState } from './attention/tray-attention.js'
import type { UserAttentionLifecycle } from './attention/user-attention-lifecycle.js'
import type { BookmarksAndHistoryState, createBookmarksAndHistory } from './bookmarks-history/bookmarks-and-history.js'
import { registerBookmarksFileIpc } from './bookmarks-history/bookmarks-file-ipc.js'
import { registerBrowserImportIpc } from './browser-import/ipc.js'
import type { BrowserSessionState, createBrowserSession } from './browser-session.js'
import { browserState } from './browser/browser-state/browser-state.js'
import { regionalPdfPageSize } from './browser/pdf-export/pdf-paper-size.js'
import { applySitePermissionChanges } from './browser/site-permission-changes/site-permission-changes.js'
import { focusPageAfterQuestion } from './browser/trusted-chrome-focus/trusted-chrome-focus.js'
import { browserImportDestination, importBrowserCookies } from './browser/workspace-data/browser-cookie-import.js'
import type { createClipboardOperations } from './clipboard-operations.js'
import { registerCollectionIpc } from './collection-ipc.js'
import { registerConfirmDialogIpc } from './confirm-dialog-ipc.js'
import { fillCredentialWhileMcpPaused } from './credentials/credential-fill-pause.js'
import type { createCredentialRuntime, CredentialRuntimeState } from './credentials/credential-runtime.js'
import { registerCredentialsIpc } from './credentials/credentials-ipc.js'
import { registerDiagnosticsIpc } from './diagnostics-ipc.js'
import { registerElementCommentsIpc } from './element-comments-ipc.js'
import { registerEmulationIpc } from './emulation-ipc.js'
import { registerGraphicsAccelerationIpc } from './graphics-acceleration.js'
import type { createHomeDashboard } from './home/home-dashboard.js'
import { registerHomeIpc } from './home/home-ipc.js'
import { registerIncidentPackageIpc } from './incident/incident-package-ipc.js'
import type { createIpcGuards } from './ipc-guards.js'
import type { createCommercialLicenseRuntime } from './license/commercial-license-runtime.js'
import { registerLicenseIpc } from './license/license-ipc.js'
import { LocalizedError } from './localized-error.js'
import { registerLogpointIpc } from './logpoint-ipc.js'
import { registerMcpControlIpc } from './mcp-runtime/mcp-control-ipc.js'
import type { createMcpControlState } from './mcp-runtime/mcp-control-state.js'
import type { McpPortRecovery } from './mcp-runtime/mcp-port-suggestion.js'
import type { createMcpRuntime, McpRuntimeState } from './mcp-runtime/mcp-runtime.js'
import type { McpActionTracker } from './mcp/action-tracker.js'
import { registerNavigationIpc } from './navigation-ipc.js'
import { registerNetworkRoutesIpc } from './network-routes-ipc.js'
import { registerAddressOverlayIpc } from './overlays/address-overlay-ipc.js'
import type { FollowSuspensionState } from './overlays/agent-card-overlay.js'
import { registerOverlayViewsIpc } from './overlays/overlay-views-ipc.js'
import { registerPageGeometryIpc } from './page-geometry-ipc.js'
import { registerPageInspectionIpc } from './page-inspection-ipc.js'
import { registerPanelWindowIpc } from './panel-window-ipc.js'
import { registerQrCodeIpc } from './qr-code-ipc.js'
import type { createQuitWithDownloadsConfirmation } from './quit-with-downloads.js'
import type { createInterfaceLanguage } from './settings/interface-language.js'
import { registerSecureDnsIpc } from './settings/secure-dns.js'
import { registerSettingsIpc } from './settings/settings-ipc.js'
import type { createSettingsRuntime, SettingsState } from './settings/settings-runtime.js'
import { registerSpellCheckIpc, type createSpellCheck } from './settings/spell-check.js'
import { registerShellIpc } from './shell-ipc.js'
import { registerBrowsingDataIpc } from './site-data/browsing-data-ipc.js'
import { registerPermissionsIpc } from './site-data/permissions-ipc.js'
import type { createSiteData } from './site-data/site-data.js'
import { registerSiteSearchIpc } from './site-search-ipc.js'
import type { TabRuntimeState } from './tab-runtime-startup.js'
import { registerTabsIpc } from './tabs-ipc.js'
import { registerTaskManagerIpc } from './task-manager-ipc.js'
import type { createTrustedDialogs } from './trusted-dialogs/trusted-dialogs.js'
import type { TypedIpcMain } from './typed-ipc.js'
import { registerUndoIpc } from './undo-ipc.js'
import type { UndoOffers } from './undo-offers.js'
import type { AppUpdatesState, createAppUpdates } from './updates/app-updates.js'
import { registerUpdatesIpc } from './updates/updates-ipc.js'
import { registerVirtualPasskeyIpc } from './virtual-passkey-ipc.js'
import { registerWalletIpc } from './wallet/ipc.js'
import type { createWalletRuntime, WalletRuntimeState } from './wallet/runtime.js'
import type { createAddressSuggestionOverlay } from './windows/address-suggestion-overlay.js'
import type { createWindowAppearance } from './windows/appearance.js'
import type { createMainWindow, MainWindowRefs } from './windows/main-window.js'
import type { createPanelWindow, PanelWindowRefs } from './windows/panel-window.js'
import type { createShellOverlays } from './windows/shell-overlays.js'
import type { createShellWindows } from './windows/shell-windows.js'
import { registerWorkspacesIpc } from './workspaces-ipc.js'

/** What the handlers reach: the state and services the entry point creates. */
export interface AppIpcServices {
  ipc: TypedIpcMain
  tabRuntime: TabRuntimeState
  mcpRuntime: McpRuntimeState
  walletRuntime: WalletRuntimeState
  agentServices: AgentServicesState
  settingsState: SettingsState
  browserSessionState: BrowserSessionState
  credentialRuntime: CredentialRuntimeState
  bookmarksAndHistory: BookmarksAndHistoryState
  appUpdates: AppUpdatesState
  appQuitState: AppQuitState
  userAttentionState: UserAttentionState
  userAttentionLifecycle: UserAttentionLifecycle
  mainWindowRefs: MainWindowRefs
  panelWindowRefs: PanelWindowRefs
  followSuspension: FollowSuspensionState
  addressSuggestionOverlay: ReturnType<typeof createAddressSuggestionOverlay>
  trustedDialogs: ReturnType<typeof createTrustedDialogs>
  takeOvers: TakeOverOffers
  undoOffers: UndoOffers
  mcpActionTracker: McpActionTracker
  mcpPortRecovery: McpPortRecovery
  spellCheck: ReturnType<typeof createSpellCheck>
  graphicsAccelerationInUse: boolean
  confirmQuitWithDownloads: ReturnType<typeof createQuitWithDownloadsConfirmation>
  agentPresence: ReturnType<typeof createAgentPresence>
  appUpdater: ReturnType<typeof createAppUpdates>
  collections: ReturnType<typeof createBookmarksAndHistory>
  browserSessions: ReturnType<typeof createBrowserSession>
  clipboard: ReturnType<typeof createClipboardOperations>
  license: ReturnType<typeof createCommercialLicenseRuntime>
  credentials: ReturnType<typeof createCredentialRuntime>
  homeDashboard: ReturnType<typeof createHomeDashboard>
  interfaceLanguage: ReturnType<typeof createInterfaceLanguage>
  ipcGuards: ReturnType<typeof createIpcGuards>
  mainWindow: ReturnType<typeof createMainWindow>
  mcpControl: ReturnType<typeof createMcpControlState>
  mcpServerRuntime: ReturnType<typeof createMcpRuntime>
  panelWindow: ReturnType<typeof createPanelWindow>
  settingsRuntime: ReturnType<typeof createSettingsRuntime>
  shellOverlays: ReturnType<typeof createShellOverlays>
  shellWindows: ReturnType<typeof createShellWindows>
  siteData: ReturnType<typeof createSiteData>
  trayAttention: ReturnType<typeof createTrayAttention>
  wallets: ReturnType<typeof createWalletRuntime>
  windowAppearance: ReturnType<typeof createWindowAppearance>
}

/**
 * Registers every handler of Hronaut's own pages. It runs once the main window and the browser exist, and before that
 * window loads, so what a handler needs later, such as the saved workspaces, is read when it is called.
 */
export function registerAppIpc(services: AppIpcServices): void {
  const {
    ipc, tabRuntime, mcpRuntime, walletRuntime, agentServices, settingsState, browserSessionState, credentialRuntime,
    bookmarksAndHistory, appUpdates, appQuitState, userAttentionState, userAttentionLifecycle, mainWindowRefs,
    panelWindowRefs, followSuspension, addressSuggestionOverlay, trustedDialogs, takeOvers, undoOffers,
    mcpActionTracker, mcpPortRecovery, spellCheck, graphicsAccelerationInUse, confirmQuitWithDownloads
  } = services
  const { agentPresenceSnapshot } = services.agentPresence
  const { checkForUpdates, downloadUpdate, installDownloadedUpdate } = services.appUpdater
  const {
    publishBookmarks, publishVisitHistory, undoHooks, historyCleared, historyEntryRemoved
  } = services.collections
  const { publishSitePermissions } = services.browserSessions
  const { copyTextToClipboard, reportClipboardFailure, copyPngToClipboard } = services.clipboard
  const {
    currentCommercialLicenseState, activateCommercialLicense, refreshCommercialLicense, deactivateCommercialLicense
  } = services.license
  const { publishCredentials } = services.credentials
  const { refreshHomeAfterCommittedChange } = services.homeDashboard
  const { applyLanguagePreferenceRuntime } = services.interfaceLanguage
  const {
    assertTrustedShellSender, isShellWindowSender, isMainShellSender, assertMainShellSender, assertPanelShellSender,
    assertInitializedMainShellSender, assertInitializedTrustedShellSender, runWorkspaceRead, handleBrowserIpc
  } = services.ipcGuards
  const { applyMainWindowTitleBarOverlay, applyMainWindowBackground } = services.mainWindow
  const { currentMcpControlState, setMcpPaused, acquireTemporaryMcpPause } = services.mcpControl
  const { setMcpPort, resetMcpSettings } = services.mcpServerRuntime
  const { detachedPanelTitle, openPanelWindow, closePanelWindow } = services.panelWindow
  const {
    text, defaultDownloadDirectory, effectiveDownloadDirectory, updateSettings, currentRendererSettingsState,
    applyDownloadSettings, publishSettings
  } = services.settingsRuntime
  const {
    tooltipView, agentCardView, agentCards, toastOverlayView, toastOverlay, shellTooltips, sidebarOverlayView,
    sidebarOverlay, statusBubbleView, statusBubble
  } = services.shellOverlays
  const { showWindow, sendToPanelWindow } = services.shellWindows
  const { currentBrowsingDataSiteSummary, clearWebsiteData } = services.siteData
  const { shellUserAttention, quietUserAttention, endUserAttention } = services.trayAttention
  const { assertWalletPageSender, currentWalletServiceStatus, generateWallet } = services.wallets
  const { applyTheme, applyInterfaceScale } = services.windowAppearance

  registerOverlayViewsIpc(ipc, {
    isMainShellSender,
    assertMainShellSender,
    workspaceStartupFailure: () => tabRuntime.startupFailure,
    shellTooltips: () => shellTooltips,
    agentCards: () => agentCards,
    toastOverlay: () => toastOverlay,
    agentCardView: () => agentCardView,
    toastOverlayView: () => toastOverlayView,
    tooltipView: () => tooltipView,
    sidebarOverlay: () => sidebarOverlay,
    sidebarOverlayView: () => sidebarOverlayView,
    statusBubble: () => statusBubble,
    statusBubbleView: () => statusBubbleView
  })
  registerAddressOverlayIpc(ipc, {
    assertMainShellSender,
    workspaceStartupFailure: () => tabRuntime.startupFailure,
    addressOverlay: () => addressSuggestionOverlay
  })
  registerPanelWindowIpc(ipc, {
    assertMainShellSender,
    assertTrustedSender: assertTrustedShellSender,
    assertPanelShellSender,
    openPanelWindow,
    closePanelWindow,
    panelWindowRefs,
    detachedPanelTitle,
    mainWindow: () => mainWindowRefs.window,
    sendToPanelWindow
  })
  registerMcpControlIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    currentMcpControlState,
    mcpPortRecovery: () => mcpPortRecovery,
    setMcpPaused
  })
  registerWalletIpc(ipc, {
    assertMainShellSender,
    assertWalletPageSender,
    service: () => walletRuntime.service,
    broker: () => walletRuntime.broker,
    status: currentWalletServiceStatus,
    generateWallet
  })
  registerTabsIpc({
    assertTrustedSender: assertTrustedShellSender,
    assertMainShellSender,
    handleBrowserIpc,
    runWorkspaceRead,
    tabs: () => tabRuntime.tabs,
    mcpServer: () => mcpRuntime.server,
    takeOvers: () => takeOvers
  })
  registerAttentionIpc(ipc, {
    assertMainShellSender,
    shellUserAttention,
    userAttention: () => userAttentionState.request,
    attentionDecisionId: () => userAttentionState.decisionId,
    userAttentionLifecycle: () => userAttentionLifecycle,
    mcpServer: () => mcpRuntime.server,
    endUserAttention,
    takeOvers: () => takeOvers
  })
  registerUndoIpc(ipc, {
    assertMainShellSender,
    undoOffers: () => undoOffers
  })
  registerAgentPresenceIpc(ipc, {
    assertMainShellSender,
    agentPresenceSnapshot,
    mcpServer: () => mcpRuntime.server
  })
  trustedDialogs.registerIpc({ ipcMain: ipc, isTrustedShellSender: isShellWindowSender })
  registerConfirmDialogIpc({
    ipcMain: ipc,
    assertTrustedShellSender,
    senderWindow: (event) => BrowserWindow.fromWebContents(event.sender),
    mainWindow: () => mainWindowRefs.window,
    focusAskingPage: (event) => tabRuntime.tabs ? focusPageAfterQuestion(tabRuntime.tabs, event.sender) : undefined,
    showDialog: (options) => trustedDialogs.show(options),
    text
  })
  registerShellIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    assertMainShellSender,
    isMainShellSender,
    handleBrowserIpc,
    workspaceStartupFailure: () => tabRuntime.startupFailure,
    copyTextToClipboard,
    showWindow,
    quit: appQuitState,
    quitApp: () => app.quit(),
    windowFromWebContents: (webContents) => BrowserWindow.fromWebContents(webContents),
    tabs: () => tabRuntime.tabs,
    toastOverlay: () => toastOverlay,
    sidebarOverlay: () => sidebarOverlay,
    setWindowControlsScrim: (scrim) => { mainWindowRefs.controlsScrim = scrim },
    applyMainWindowTitleBarOverlay,
    followSuspension
  })
  registerHomeIpc({
    handleBrowserIpc,
    workspaceStartupFailure: () => tabRuntime.startupFailure,
    tabs: () => tabRuntime.tabs,
    mainWindow: () => mainWindowRefs.window,
    copyTextToClipboard,
    reportClipboardFailure,
    mcpUrl: () => mcpRuntime.url,
    settings: () => settingsState.current,
    mcpTokenConfiguration: () => mcpRuntime.tokenConfiguration ?? undefined,
    mcpCredentialAccepted: (bearer) => agentServices.capabilityProfiles?.authenticate(bearer) != null,
    openExternal: (url) => shell.openExternal(url),
    mcpPortRecovery: () => mcpPortRecovery,
    showDialog: (options) => trustedDialogs.show(options),
    focusAskingPage: (event) => tabRuntime.tabs ? focusPageAfterQuestion(tabRuntime.tabs, event.sender) : undefined,
    text
  })
  registerPageGeometryIpc({
    assertMainShellSender,
    handleBrowserIpc,
    runWorkspaceRead,
    tabs: () => tabRuntime.tabs
  })
  const tabIpcHost = { assertTrustedSender: assertTrustedShellSender, handleBrowserIpc, tabs: () => tabRuntime.tabs }
  registerEmulationIpc(tabIpcHost)
  registerVirtualPasskeyIpc(tabIpcHost)
  registerLogpointIpc(tabIpcHost)
  registerWorkspacesIpc({
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    tabs: () => tabRuntime.tabs,
    humanWaiting: () => agentServices.humanWaiting,
    userAttention: () => userAttentionState.request,
    attentionDecisionId: () => userAttentionState.decisionId,
    mcpServer: () => mcpRuntime.server,
    quietUserAttention,
    endUserAttention,
    mainWindow: () => mainWindowRefs.window,
    showOpenDialog: (window, options) => dialog.showOpenDialog(window, options),
    showSaveDialog: (window, options) => dialog.showSaveDialog(window, options),
    text
  })
  const cancelBrowserImport = registerBrowserImportIpc({
    ipcMain: ipc,
    assertSender: assertInitializedMainShellSender,
    destination: id => browserImportDestination(tabRuntime.tabs!, id),
    consent: async (profile, destination) => {
      const { response } = await trustedDialogs.show({
        type: 'question', title: text('browserImport.title', { name: destination.name }),
        message: text('browserImport.readConsent', { browser: profile.browser, profile: profile.name }),
        detail: text('browserImport.readDetail', { name: destination.name }),
        buttons: [text('browserImport.cancel'), text('browserImport.continue')], defaultId: 0, cancelId: 0, primaryId: 1, noLink: true,
        variant: { kind: 'message', topic: 'browser-import' }
      })
      return response === 1
    },
    write: (destination, cookies) => fillCredentialWhileMcpPaused({
      pausePersistently: () => { setMcpPaused(true) },
      acquireTemporaryPause: acquireTemporaryMcpPause,
      getActiveRequestCount: () => mcpRuntime.server?.getActiveRequestCount() ?? mcpActionTracker.activeCount,
      fill: () => importBrowserCookies(tabRuntime.tabs!, destination, cookies)
    })
  })
  mainWindowRefs.window?.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => { if (isMainFrame) cancelBrowserImport() })
  mainWindowRefs.window?.webContents.once('destroyed', cancelBrowserImport)
  registerNavigationIpc({
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    tabs: () => tabRuntime.tabs,
    defaultPdfPageSize: () => regionalPdfPageSize(app.getLocaleCountryCode(), app.getSystemLocale())
  })
  registerNetworkRoutesIpc(tabIpcHost)
  registerTaskManagerIpc({
    assertMainSender: assertMainShellSender,
    handleBrowserIpc,
    tabs: () => tabRuntime.tabs
  })
  registerElementCommentsIpc(tabIpcHost)
  registerPageInspectionIpc({
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    tabs: () => tabRuntime.tabs,
    copyTextToClipboard,
    copyPngToClipboard
  })
  registerQrCodeIpc({
    assertTrustedSender: assertMainShellSender,
    handleBrowserIpc,
    tabs: () => tabRuntime.tabs,
    copyPngToClipboard
  })
  registerCollectionIpc(ipc, {
    runRead: (event, read) => runWorkspaceRead(event, assertTrustedShellSender, read),
    assertTrustedSender: assertInitializedTrustedShellSender,
    bookmarks: () => bookmarksAndHistory.bookmarks!,
    history: () => bookmarksAndHistory.history!,
    siteIcons: () => bookmarksAndHistory.siteIcons?.snapshot() ?? { pages: {}, icons: {} },
    downloads: () => tabRuntime.tabs!,
    tabs: () => tabRuntime.tabs ? browserState(tabRuntime.tabs).tabs : [],
    publishBookmarks,
    publishVisitHistory,
    historyCleared,
    historyEntryRemoved,
    ...undoHooks
  })
  registerBookmarksFileIpc(ipc, {
    assertTrustedSender: assertInitializedTrustedShellSender,
    bookmarks: () => bookmarksAndHistory.bookmarks!,
    pickExportFile: async (sender, suggestedName) => {
      // Over the window that asked, which is a panel's own window once the panel is detached.
      const window = BrowserWindow.fromWebContents(sender) ?? mainWindowRefs.window
      if (!window || window.isDestroyed()) throw new LocalizedError('appErrors.settings.windowUnavailable')
      const selection = await dialog.showSaveDialog(window, {
        title: text('native.dialog.exportBookmarksTitle'),
        defaultPath: join(app.getPath('downloads'), suggestedName),
        filters: [{ name: text('native.dialog.bookmarksFileFilter'), extensions: ['html', 'htm'] }],
        properties: ['showOverwriteConfirmation', 'createDirectory', 'dontAddToRecent']
      })
      return selection.canceled ? undefined : selection.filePath
    },
    pickImportFile: async (sender) => {
      const window = BrowserWindow.fromWebContents(sender) ?? mainWindowRefs.window
      if (!window || window.isDestroyed()) throw new LocalizedError('appErrors.settings.windowUnavailable')
      const selection = await dialog.showOpenDialog(window, {
        title: text('native.dialog.importBookmarksTitle'),
        buttonLabel: text('native.dialog.importBookmarksButton'),
        filters: [{ name: text('native.dialog.bookmarksFileFilter'), extensions: ['html', 'htm'] }],
        properties: ['openFile', 'dontAddToRecent']
      })
      return selection.canceled ? undefined : selection.filePaths[0]
    },
    publishBookmarks
  })
  registerBrowsingDataIpc({
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    tabs: () => tabRuntime.tabs,
    historyStore: () => bookmarksAndHistory.history,
    bookmarkStore: () => bookmarksAndHistory.bookmarks,
    credentialStore: () => credentialRuntime.store,
    sitePermissionStore: () => browserSessionState.sitePermissionStore,
    mcpServer: () => mcpRuntime.server,
    publishVisitHistory,
    currentBrowsingDataSiteSummary, clearWebsiteData
  })
  registerIncidentPackageIpc(ipc, {
    assertTrustedSender: assertInitializedTrustedShellSender,
    tabs: () => tabRuntime.tabs!,
    version: app.getVersion(),
    pickDestination: async () => {
      if (!mainWindowRefs.window || mainWindowRefs.window.isDestroyed()) throw new Error('Browser window is unavailable')
      const selection = await dialog.showSaveDialog(mainWindowRefs.window, {
        title: text('incident.save'), defaultPath: 'hronaut-incident.html',
        filters: [{ name: 'HTML', extensions: ['html'] }],
        properties: ['showOverwriteConfirmation', 'dontAddToRecent']
      })
      return selection.canceled ? undefined : selection.filePath
    }
  })
  registerDiagnosticsIpc(ipc, {
    assertTrustedSender: assertInitializedTrustedShellSender,
    tabs: () => tabRuntime.tabs!,
    pngDataUrl: (data) => nativeImage.createFromBuffer(data).toDataURL(),
    copyPng: copyPngToClipboard,
    pickVideoAudio: async () => {
      if (!mainWindowRefs.window || mainWindowRefs.window.isDestroyed()) throw new Error('Browser window is unavailable')
      const selection = await dialog.showOpenDialog(mainWindowRefs.window, {
        title: text('native.dialog.chooseVideoAudio'),
        buttonLabel: text('native.dialog.chooseAudio'),
        properties: ['openFile'],
        filters: [{ name: text('native.dialog.wavAudioFilter'), extensions: ['wav'] }]
      })
      return selection.canceled ? undefined : selection.filePaths[0]
    }
  })
  registerSettingsIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    settings: () => settingsState.current,
    currentRendererSettingsState,
    updateSettings,
    publishSettings,
    isPackaged: () => app.isPackaged,
    shouldUseDarkColors: () => nativeTheme.shouldUseDarkColors,
    applyTheme,
    applyInterfaceScale,
    applyLanguagePreferenceRuntime,
    applyMainWindowTitleBarOverlay,
    applyMainWindowBackground,
    applySpellCheck: (enabled) => spellCheck.apply(enabled),
    applySpellCheckLanguages: (languages) => spellCheck.applyLanguages(languages),
    startupLaunchManager: () => settingsState.startupLaunchManager,
    defaultDownloadDirectory,
    effectiveDownloadDirectory: () => effectiveDownloadDirectory(),
    chooseDownloadDirectory: () => {
      if (!mainWindowRefs.window) throw new LocalizedError('appErrors.settings.windowUnavailable')
      return dialog.showOpenDialog(mainWindowRefs.window, {
        title: text('native.dialog.chooseDownloadFolder'),
        defaultPath: effectiveDownloadDirectory(),
        buttonLabel: text('native.dialog.useFolder'),
        properties: ['openDirectory', 'createDirectory', 'promptToCreate']
      })
    },
    applyDownloadSettings,
    openPath: (path) => shell.openPath(path),
    tabs: () => tabRuntime.tabs,
    mcpServer: () => mcpRuntime.server,
    mcpTokenConfiguration: () => mcpRuntime.tokenConfiguration,
    refreshHomeAfterCommittedChange,
    setMcpPort,
    resetMcpSettings,
    mcpCapabilityProfiles: () => agentServices.capabilityProfiles
  })
  registerSiteSearchIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    settings: () => settingsState.current,
    updateSettings,
    publishSettings
  })
  registerSpellCheckIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    setEnabled: spellCheck.setEnabled,
    languages: spellCheck.languages,
    setLanguages: spellCheck.setLanguages
  })
  registerSecureDnsIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    app,
    settings: () => settingsState.current,
    updateSettings,
    publishSettings
  })
  registerGraphicsAccelerationIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    inUse: graphicsAccelerationInUse,
    settings: () => settingsState.current,
    updateSettings,
    publishSettings
  })
  registerAppRestartIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    confirmQuit: () => confirmQuitWithDownloads('restart'),
    quitState: appQuitState,
    relaunch: (options) => app.relaunch(options),
    quit: () => app.quit(),
    restartContext: () => ({
      argv: process.argv,
      cwd: process.cwd(),
      defaultApp: process.defaultApp,
      appPath: app.getAppPath(),
      appImage: process.env.APPIMAGE,
      portableExecutable: process.env.PORTABLE_EXECUTABLE_FILE
    })
  })
  registerPermissionsIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    sitePermissionStore: () => browserSessionState.sitePermissionStore,
    publishSitePermissions: (changed) => {
      publishSitePermissions()
      // Decisions changed or forgotten in Settings or Site controls reach the open tabs as in Chrome: Sound at once.
      if (tabRuntime.tabs) applySitePermissionChanges(tabRuntime.tabs, changed)
    }
  })
  registerCredentialsIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    handleBrowserIpc,
    credentialStorageStatus: () => credentialRuntime.storageStatus,
    credentialStore: () => credentialRuntime.store,
    publishCredentials,
    tabs: () => tabRuntime.tabs,
    mainWindow: () => mainWindowRefs.window,
    showOpenDialog: (window, options) => dialog.showOpenDialog(window, options),
    showDialog: (options) => trustedDialogs.show(options),
    text,
    setMcpPaused,
    acquireTemporaryMcpPause,
    mcpServer: () => mcpRuntime.server,
    mcpActionTracker: () => mcpActionTracker
  })
  registerLicenseIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    currentCommercialLicenseState,
    activateCommercialLicense,
    refreshCommercialLicense,
    deactivateCommercialLicense,
    openExternal: (url) => shell.openExternal(url)
  })
  registerUpdatesIpc(ipc, {
    assertTrustedSender: assertTrustedShellSender,
    updateState: () => appUpdates.current,
    checkForUpdates,
    downloadUpdate,
    // Restarting to update quits too, so it asks first about downloads in progress.
    installDownloadedUpdate: async () => await confirmQuitWithDownloads() && installDownloadedUpdate()
  })
}
