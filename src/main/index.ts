import { registerAppIpc } from './app-ipc.js'
import { createBrowserQuestions } from './browser-questions.js'
import { followMainWindow } from './windows/main-window-events.js'
import { WorkspaceStartupReads } from './workspace-startup-reads.js'
import { DownloadsUnderWayIcons } from './download-progress/download-progress-icon.js'
import { UserAttentionLifecycle } from './attention/user-attention-lifecycle.js'
import { isLoopbackHost, mcpLocalHost } from '../shared/mcp-network.js'
import { registerPageBootstrapIpc } from './page-bootstrap-ipc.js'
import type { FollowSuspensionState } from './overlays/agent-card-overlay.js'
import { createShellOverlays } from './windows/shell-overlays.js'
import { createAgentPresence } from './agents/agent-presence.js'
import { TakeOverOffers } from './agents/take-over-offers.js'
import { homeWorkspaceState } from './home/home-workspace-actions.js'
import { createTrayAttention, type UserAttentionState } from './attention/tray-attention.js'
import { join } from 'node:path'
import { createIpcGuards, trustedShellUrl, trustedUrlMatches } from './ipc-guards.js'
import { withTranslatedIpcErrors } from './localized-error.js'
import { app, autoUpdater as nativeAutoUpdater, dialog, ipcMain, protocol, session } from 'electron'
import electronUpdater from 'electron-updater'
import { enableNativeWebMcp } from './native-webmcp-switch.js'
import { createAppUpdates, type AppUpdatesState } from './updates/app-updates.js'
import { DownloadHistoryStore } from './browser/download-history/download-history.js'
import { Browser } from './browser/browser.js'
import { TabStateStore, WorkspaceMetadataError } from './browser/tab-store.js'
import { createTabRuntimeStartup, type TabRuntimeState } from './tab-runtime-startup.js'
import { createWalletRuntime, type WalletRuntimeState } from './wallet/runtime.js'
import { walletStartingStatus } from './wallet/startup-status.js'
import { createWalletLifecycleCallbacks } from './wallet/lifecycle-callbacks.js'
import { workspacePartition } from './browser/workspace-storage.js'
import { createBookmarksAndHistory, type BookmarksAndHistoryState } from './bookmarks-history/bookmarks-and-history.js'
import { UndoOffers } from './undo-offers.js'
import { createCredentialRuntime, type CredentialRuntimeState } from './credentials/credential-runtime.js'
import { fillCredentialWhileMcpPaused } from './credentials/credential-fill-pause.js'
import { createCommercialLicenseRuntime, type CommercialLicenseRuntimeState } from './license/commercial-license-runtime.js'
import { createSiteData } from './site-data/site-data.js'
import { createHomeProtocolHandler } from './platform/home-protocol.js'
import { paceCommandProgress } from './mcp-runtime/command-progress.js'
import { McpPortRecovery } from './mcp-runtime/mcp-port-suggestion.js'
import { shouldStartMinimized } from './startup-launch.js'
import { McpHttpServer } from './mcp/server.js'
import { createHomeDashboard } from './home/home-dashboard.js'
import { createBrowserShortcutRouting } from './browser-shortcut-routing.js'
import { loadMcpToken } from './mcp-runtime/mcp-token-store.js'
import { createAgentServices, type AgentServicesState } from './agent-services.js'
import { McpPauseState } from './mcp-runtime/mcp-pause-state.js'
import { McpActionTracker } from './mcp/action-tracker.js'
import { createMcpRuntime, type McpRuntimeState } from './mcp-runtime/mcp-runtime.js'
import { DEFAULT_SETTINGS } from './settings/settings-store.js'
import { createSettingsRuntime, type SettingsState } from './settings/settings-runtime.js'
import { createAddressSuggestionOverlay } from './windows/address-suggestion-overlay.js'
import { applySavedSecureDns } from './settings/secure-dns.js'
import { createSpellCheck } from './settings/spell-check.js'
import { applySavedGraphicsAcceleration } from './graphics-acceleration.js'
import { createBrowserSession, type BrowserSessionState } from './browser-session.js'
import { WindowStateStore } from './window-state.js'
import { createMainWindow, type MainWindowRefs } from './windows/main-window.js'
import { attachShellEditContextMenu } from './windows/shell-edit-context-menu.js'
import { createShellWindows } from './windows/shell-windows.js'
import { createWindowAppearance, resolvedTheme, THEME_BACKGROUND } from './windows/appearance.js'
import { showStartupNoticeWindow } from './windows/startup-notice-window.js'
import { createInterfaceLanguage } from './settings/interface-language.js'
import { DEFAULT_MCP_PORT } from '../shared/mcp-port.js'
import { AGENT_PRESENCE_IPC } from '../shared/ipc/agent-presence.js'
import { DOWNLOADS_IPC } from '../shared/ipc/downloads.js'
import { MCP_IPC } from '../shared/ipc/mcp.js'
import { TABS_IPC } from '../shared/ipc/tabs.js'
import { UNDO_IPC } from '../shared/ipc/undo.js'
import { createTrustedDialogs } from './trusted-dialogs/trusted-dialogs.js'
import { createClipboardOperations } from './clipboard-operations.js'
import { createPanelWindow, type PanelWindowRefs } from './windows/panel-window.js'
import { createMainWindowSnapshot } from './windows/main-window-snapshot.js'
import { createApplicationMenu } from './windows/application-menu.js'
import { attachHistoryMouseButtons } from './windows/history-mouse-buttons.js'
import { createWindowStatePersistence } from './windows/window-state-persistence.js'
import { showSavedWindow } from './windows/show-saved-window.js'
import { createOverlaySurfaces } from './windows/overlay-surfaces.js'
import { createMcpControlState } from './mcp-runtime/mcp-control-state.js'
import { registerAppLifecycle, type AppQuitState } from './app-lifecycle.js'
import { createQuitRequest, createQuitWithDownloadsConfirmation } from './quit-with-downloads.js'
import { createRuntimeShutdown } from './runtime-shutdown.js'
import { logMainProcessErrors } from './uncaught-exceptions.js'
import { isTabAgentPaused } from './browser/agent-pause/agent-pause.js'
import { listMcpTabGroups } from './browser/mcp-tab-groups/mcp-tab-groups.js'
import { captureAgentStepThumbnail } from './browser/agent-step-thumbnail/agent-step-thumbnail.js'
import { initializeBrowser } from './browser/browser-lifecycle/initialize-browser.js'
import { withholdFocusAfterTrustedChrome, keyboardPage, focusPageAfterQuestion } from './browser/trusted-chrome-focus/trusted-chrome-focus.js'
import { windowFullScreenToSave } from './browser/page-fullscreen/page-fullscreen.js'
import { handleMcpTabActivity } from './browser/agent-follow/agent-follow.js'
import { noteShellKey } from './browser/tab-events/shell-held-keys.js'

logMainProcessErrors()

const mcpRuntime: McpRuntimeState = {
  host: process.env.HRONAUT_MCP_HOST || '127.0.0.1',
  server: null,
  port: DEFAULT_MCP_PORT,
  url: '',
  status: 'starting',
  startupError: undefined,
  tokenConfiguration: null
}
mcpRuntime.url = `http://${mcpLocalHost(mcpRuntime.host)}:${mcpRuntime.port}/mcp`
const MCP_AUTH_DISABLED = process.env.HRONAUT_DISABLE_MCP_AUTH === '1'
const PARTITION = 'persist:hronaut'
const { autoUpdater } = electronUpdater

enableNativeWebMcp(app.commandLine)

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hronaut',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
])

if (process.env.HRONAUT_USER_DATA_DIR) {
  app.setPath('userData', process.env.HRONAUT_USER_DATA_DIR)
} else if (!app.isPackaged) {
  app.setPath('userData', join(app.getPath('appData'), 'hronaut-dev'))
}
// Chromium takes this choice only before Electron is ready.
const graphicsAccelerationInUse = applySavedGraphicsAcceleration(app, join(app.getPath('userData'), 'settings.json'))

const mainWindowRefs: MainWindowRefs = {
  window: null,
  chromeMode: 'system',
  controlsScrim: null,
  material: null,
  stateStore: null,
  lastState: null,
  showRequested: false
}
const panelWindowRefs: PanelWindowRefs = {
  window: null,
  url: null,
  panel: null,
  redocking: false,
  stateStore: null,
  lastState: null
}
const downloadsUnderWayIcons = new DownloadsUnderWayIcons(() => [mainWindowRefs.window, panelWindowRefs.window])
const shellWindows = createShellWindows({
  mainWindowRefs,
  panelWindowRefs,
  workspaceStartupFailure: () => tabRuntime.startupFailure,
  text: (key, parameters) => text(key, parameters)
})
const {
  reportBrowserActionFailure, showWindow, showWindowInactive, sendToShellWindows, sendToMainWindow,
  sendToPanelWindow, showMessageBox
} = shellWindows
// Hronaut's own dialogs over the shell, such as a website's permission request; the system dialog while none can show.
const trustedDialogs = createTrustedDialogs({
  mainWindow: () => mainWindowRefs.window,
  quitting: () => appQuitState.quitting,
  showNativeMessageBox: (window, options) => window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options),
  keyboardPage: () => tabRuntime.tabs ? keyboardPage(tabRuntime.tabs) : null,
  // Only a page in view gets it back; the shell keeps its own focus on the control it restores.
  returnKeyboard: (page) => tabRuntime.tabs ? focusPageAfterQuestion(tabRuntime.tabs, page) : undefined,
  withholdKeyboard: () => tabRuntime.tabs ? withholdFocusAfterTrustedChrome(tabRuntime.tabs) : undefined
})
const addressSuggestionOverlay = createAddressSuggestionOverlay({
  trustedShellUrl,
  trustedUrlMatches,
  mainWindowRefs,
  settings: () => settingsState.current,
  resolvedLocale: () => settingsState.resolvedLocale
})
const tabRuntime: TabRuntimeState = {
  tabs: null,
  initialization: null,
  initializedTabs: null,
  startupFailure: undefined
}
const followSuspension: FollowSuspensionState = { shellSuspended: false, agentCardOpen: false }
const shellOverlays = createShellOverlays({
  trustedUrlMatches,
  mainWindowRefs,
  addressSuggestionOverlay,
  followSuspension,
  tabRuntime,
  trustedAgentCardUrl: () => trustedAgentCardUrl(),
  ensureAgentCardSurface: () => ensureAgentCardSurface(),
  trustedToastOverlayUrl: () => trustedToastOverlayUrl(),
  ensureToastOverlaySurface: () => ensureToastOverlaySurface(),
  trustedTooltipOverlayUrl: () => trustedTooltipOverlayUrl(),
  ensureTooltipSurface: () => ensureTooltipSurface(),
  trustedSidebarOverlayUrl: () => trustedSidebarOverlayUrl(),
  ensureSidebarOverlaySurface: () => ensureSidebarOverlaySurface(),
  trustedStatusBubbleUrl: () => trustedStatusBubbleUrl(),
  ensureStatusBubbleSurface: () => ensureStatusBubbleSurface(),
  theme: () => resolvedTheme(settingsState.current.theme),
  text: (key, parameters) => text(key, parameters), spelling: () => spellCheck
})
const {
  tooltipView, agentCardView, agentCards, toastOverlayView, toastOverlay, shellTooltips, sidebarOverlayView,
  sidebarOverlay, statusBubbleView, statusBubble
} = shellOverlays
const workspaceStartupReads = new WorkspaceStartupReads()
let requireExistingWorkspaceMetadata = false
const { runNativeBrowserAction, showWorkspaceRecoveryNotice, showStartupFailureNotice } = createTabRuntimeStartup({
  state: tabRuntime,
  text: (key, parameters) => text(key, parameters),
  showStartupNotice: (notice) => {
    const theme = resolvedTheme(settingsState.current.theme)
    return showStartupNoticeWindow(notice, { theme, background: THEME_BACKGROUND[theme], locale: settingsState.resolvedLocale })
  },
  showMessageBox,
  reportBrowserActionFailure
})
const agentServices: AgentServicesState = {
  capabilityProfiles: null,
  auditReceipts: null,
  humanWaiting: null,
  taskRuns: null
}
const walletRuntime: WalletRuntimeState = {
  service: null,
  broker: null,
  unavailableStatus: walletStartingStatus()
}
const wallets = createWalletRuntime({
  state: walletRuntime,
  sendToMainWindow,
  commercialLicenseStore: () => commercialLicenseRuntime.store,
  tabs: () => tabRuntime.tabs,
  workspaceStartupFailure: () => tabRuntime.startupFailure,
  mainWindowRefs,
  showDialog: (options) => trustedDialogs.show(options),
  text: (key, parameters) => text(key, parameters)
})
const { startWallets, agentWallets } = wallets
const mcpPauseState = new McpPauseState()
// Command progress updates the shell without reloading a visible Home tab.
const mcpActionTracker = new McpActionTracker(paceCommandProgress(() => sendToShellWindows(MCP_IPC.changed, currentMcpControlState())))
/** Why the listener could not start on its port, and the free port to offer instead; cleared once it listens. */
const mcpPortRecovery = new McpPortRecovery({
  host: () => mcpRuntime.host,
  failed: () => mcpRuntime.status === 'error',
  listen: (port) => setMcpPort(port),
  changed: () => publishMcpControlState({ refreshHome: false })
})
const appQuitState: AppQuitState = { quitting: false }
const confirmQuitWithDownloads = createQuitWithDownloadsConfirmation({
  downloads: () => tabRuntime.tabs?.downloadController.listDownloads() ?? [],
  window: () => mainWindowRefs.window ?? undefined,
  showWindow: () => showWindow(),
  showDialog: (options) => trustedDialogs.show(options),
  text: (key, parameters) => text(key, parameters)
})
/** Quits from the menu, the tray or the window's Close, unless downloads are in progress and the person keeps them. */
const requestQuit = createQuitRequest(confirmQuitWithDownloads, appQuitState, () => app.quit())
// Installing an update on macOS closes every window before before-quit. Those closes must quit rather than hide the
// window in the tray, which stopped the install, or ask again about the downloads the person already chose to cancel.
if (process.platform === 'darwin') nativeAutoUpdater.on('before-quit-for-update', () => { appQuitState.quitting = true })
const {
  currentState: currentWindowState,
  scheduleSave: scheduleWindowStateSave,
  flush: flushWindowState
} = createWindowStatePersistence({
  window: () => mainWindowRefs.window,
  // A page's full screen, such as a video's, ends with the page, so the next start opens the window as the person had it.
  fullScreen: () => tabRuntime.tabs ? windowFullScreenToSave(tabRuntime.tabs) : Boolean(mainWindowRefs.window?.isFullScreen()),
  stateUntilShown: () => mainWindowRefs.stateUntilShown,
  store: () => mainWindowRefs.stateStore,
  lastState: () => mainWindowRefs.lastState,
  setLastState: (state) => { mainWindowRefs.lastState = state },
  logPrefix: '[window]'
})
const {
  currentState: currentPanelWindowState,
  scheduleSave: schedulePanelWindowStateSave,
  flush: flushPanelWindowState
} = createWindowStatePersistence({
  window: () => panelWindowRefs.window,
  store: () => panelWindowRefs.stateStore, stateUntilShown: () => panelWindowRefs.stateUntilShown,
  lastState: () => panelWindowRefs.lastState,
  setLastState: (state) => { panelWindowRefs.lastState = state },
  logPrefix: '[panel-window]'
})
const browserSessionState: BrowserSessionState = {
  persistentSession: null,
  sitePermissionStore: null
}
const settingsState: SettingsState = {
  store: null,
  persisted: { ...DEFAULT_SETTINGS },
  current: { ...DEFAULT_SETTINGS },
  systemLocale: 'en-US',
  resolvedLocale: 'en-US',
  mutationQueue: Promise.resolve(),
  startupLaunchManager: null
}
const settingsRuntime = createSettingsRuntime({
  state: settingsState,
  mainWindowRefs,
  sendToShellWindows,
  mcpRuntime,
  mcpAuthDisabled: MCP_AUTH_DISABLED,
  persistentSession: () => browserSessionState.persistentSession,
  tabs: () => tabRuntime.tabs
})
const {
  text, effectiveDownloadDirectory, updateSettings, currentRendererSettingsState, browserDownloadOptions,
  publishSettings, createStartupLaunchManager, loadAuthoritativeSettings, reconcileStartupSetting
} = settingsRuntime
const spellCheck = createSpellCheck({
  settings: () => settingsState.current,
  updateSettings,
  publishSettings,
  // On macOS the system's spell checker picks the language, so Chromium's dictionaries are not used there.
  availableLanguages: () => process.platform === 'darwin' ? [] : session.defaultSession.availableSpellCheckerLanguages,
  locale: () => app.getLocale()
})
const browserSessions = createBrowserSession({
  text,
  effectiveDownloadDirectory,
  showDialog: (options) => trustedDialogs.show(options),
  workspaces: () => tabRuntime.tabs ? [...listMcpTabGroups(tabRuntime.tabs), ...tabRuntime.tabs.listSavedTabGroups()] : [],
  state: browserSessionState,
  sendToShellWindows,
  partition: PARTITION,
  settings: () => settingsState.current,
  trackSpellCheck: (browserSession) => spellCheck.track(browserSession)
})
const {
  configureBrowserSession, configurePersistentSession, publishSitePermissions, forgetWorkspaceSitePermissions,
  forgetRemovedWorkspacesSitePermissions, flushBrowserProfile
} = browserSessions
const credentialRuntime: CredentialRuntimeState = {
  storageStatus: { available: false, reason: 'Secure storage is initializing.' },
  store: null
}
const commercialLicenseRuntime: CommercialLicenseRuntimeState = {
  store: null,
  stateTimer: undefined
}
const license = createCommercialLicenseRuntime({
  text,
  credentialStorageStatus: () => credentialRuntime.storageStatus,
  quit: appQuitState,
  sendToShellWindows,
  state: commercialLicenseRuntime
})
const {
  configureCommercialLicenseStore, authorizeAutomation, assertAutomationAccess, startBackgroundLicenseRefresh,
  publishCommercialLicenseState
} = license
const bookmarksAndHistory: BookmarksAndHistoryState = { bookmarks: null, history: null, siteIcons: null }
const collections = createBookmarksAndHistory({
  state: bookmarksAndHistory,
  sendToShellWindows,
  mcpServer: () => mcpRuntime.server,
  tabs: () => tabRuntime.tabs,
  offerUndo: (action) => undoOffers.offer(action)
})
const {
  publishVisitHistory, openBookmarks, openVisitHistory, pageHistoryCallbacks, agentBookmarks, agentHistory
} = collections
// The person's latest reversible action, until its Undo toast closes.
const undoOffers = new UndoOffers(
  (offer) => sendToMainWindow(UNDO_IPC.offered, offer),
  (token) => sendToMainWindow(UNDO_IPC.ended, token),
  (action, error) => {
    console.error(`[undo] Could not ${action}:`, error)
    reportBrowserActionFailure(action, error)
  }
)
const appUpdates: AppUpdatesState = { current: { status: 'idle', currentVersion: app.getVersion() } }
const appUpdater = createAppUpdates({
  autoUpdater,
  text,
  state: appUpdates,
  sendToShellWindows,
  mainWindow: () => mainWindowRefs.window,
  panelWindow: () => panelWindowRefs.window,
  confirmQuit: confirmQuitWithDownloads
})
const { configureAutoUpdater, checkForUpdates } = appUpdater
const userAttentionLifecycle = new UserAttentionLifecycle()
const userAttentionState: UserAttentionState = {
  request: null,
  quiet: false,
  decisionId: undefined
}
const trayAttention = createTrayAttention({
  text,
  showWindow,
  mainWindow: () => mainWindowRefs.window,
  tabs: () => tabRuntime.tabs,
  mcpServer: () => mcpRuntime.server,
  runNativeBrowserAction,
  checkForUpdates,
  requestQuit,
  userAttentionLifecycle,
  state: userAttentionState,
  agentPresenceSnapshot: () => agentPresenceSnapshot(),
  scheduleAgentPresencePublish: () => scheduleAgentPresencePublish(),
  settings: () => settingsState.current,
  setSettings: (value) => { settingsState.current = value },
  publishSettings,
  updateSettings
})
const {
  setTrayContextMenu, userAttentionShown, endUserAttention, reconcileUserAttention, acknowledgeUserAttention,
  requestUserAttention, userAttentionForAgents, openUserAttentionId, agentMovedOn, noteMcpTabActivity, createTray
} = trayAttention
const { openCapabilityProfiles, startAgentServices, recordSiteAccess, finalizeWorkspaceReceipts } = createAgentServices({
  state: agentServices,
  mcpActionTracker,
  userAttention: userAttentionState,
  endUserAttention
})
const clipboard = createClipboardOperations({
  text,
  mainWindow: () => mainWindowRefs.window
})
const { copyTextToClipboard, reportClipboardFailure, copyPageImageToClipboard, copyVideoFrameToClipboard } = clipboard

if (!isLoopbackHost(mcpRuntime.host)) {
  throw new Error('HRONAUT_MCP_HOST must be a loopback host. Use an authenticated TLS proxy for remote access.')
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
const quitRequestedAtStartup = process.argv.includes('--quit')

const agentPresence = createAgentPresence({
  mcpRuntime,
  tabs: () => tabRuntime.tabs,
  publishMcpControlState: (options) => publishMcpControlState(options),
  attentionQuiet: () => userAttentionState.quiet,
  userAttentionShown,
  endUserAttention,
  sendToMainWindow
})
const { agentPresenceSnapshot, scheduleAgentPresencePublish, connectedAgents } = agentPresence

/** Offers a take over when the person touches a page an agent is working on, and takes it from the page's key. */
const takeOvers = new TakeOverOffers({
  agents: (workspaceId) => mcpRuntime.server?.getAgentPresence()[workspaceId],
  isTabAgentPaused: (tabId) => !tabRuntime.tabs || isTabAgentPaused(tabRuntime.tabs, tabId),
  isTabTakenOver: (tabId) => tabRuntime.tabs?.isTabTakenOver(tabId) === true,
  setTabAgentPaused: (tabId, paused, options) => {
    if (!mcpRuntime.server) throw new Error('Agent service is unavailable')
    mcpRuntime.server.setTabAgentPaused(tabId, paused, options)
  },
  sendOffer: (offer) => sendToMainWindow(AGENT_PRESENCE_IPC.takeOverOffer, offer),
  onError: () => console.error('[take-over] Failed to change agent control for a tab.')
})

const { pageShortcutAvailable, runPageShortcut, runPageNextPane } = createBrowserShortcutRouting({
  takeOvers,
  tabs: () => tabRuntime.tabs,
  agentPresenceSnapshot,
  mainWindowRefs
})

const homeDashboard = createHomeDashboard({
  mcpRuntime,
  workspaceStartupFailure: () => tabRuntime.startupFailure,
  tabsInitializationPromise: () => tabRuntime.initialization,
  tabs: () => tabRuntime.tabs,
  connectedAgents,
  currentMcpControlState: () => currentMcpControlState(),
  settings: () => settingsState.current,
  mcpPauseState,
  resolvedTheme
})
const { refreshHomeAfterCommittedChange, homeDashboardState } = homeDashboard

const mcpControl = createMcpControlState({
  mcpPauseState,
  mcpActionTracker,
  mcpPortRecovery,
  mcpServer: () => mcpRuntime.server,
  mcpRuntimeStatus: () => mcpRuntime.status,
  mcpStartupError: () => mcpRuntime.startupError,
  connectedAgents,
  tabs: () => tabRuntime.tabs,
  sendToShellWindows,
  refreshHomeAfterCommittedChange
})
const { currentMcpControlState, publishMcpControlState, setMcpPaused, acquireTemporaryMcpPause } = mcpControl

const siteData = createSiteData({
  tabs: () => tabRuntime.tabs,
  historyStore: () => bookmarksAndHistory.history,
  publishVisitHistory
})
const { agentSiteData } = siteData

const credentials = createCredentialRuntime({
  text,
  showDialog: (options) => trustedDialogs.show(options),
  mainWindow: () => mainWindowRefs.window,
  state: credentialRuntime,
  sendToShellWindows,
  reportBrowserActionFailure
})
const { offerToSaveCredential, rememberSuggestedPassword, configureCredentialStore } = credentials

const mainWindow = createMainWindow({
  refs: mainWindowRefs,
  settings: () => settingsState.current,
  resolvedTheme, themeBackground: THEME_BACKGROUND,
  acknowledgeUserAttention,
  quitting: () => appQuitState.quitting
})
const {
  openMainWindow, attachMenuBarGesture, clearWindowControlsScrim, applyMainWindowTitleBarOverlay,
  applyMainWindowBackground
} = mainWindow

const windowAppearance = createWindowAppearance({
  mainWindowRefs,
  panelWindowRefs,
  settings: () => settingsState.current,
  applyMainWindowBackground,
  applyMainWindowTitleBarOverlay,
  addressSuggestionOverlay,
  toastOverlay,
  sidebarOverlay,
  statusBubble,
  sendToShellWindows,
  currentRendererSettingsState
})
const { applyTheme, applyInterfaceScale, followSystemTheme } = windowAppearance

function registerHomeProtocol(): void {
  if (!browserSessionState.persistentSession) throw new Error('Persistent session must be configured before registering Hronaut Home')
  const homeSession = session.fromPartition(workspacePartition(PARTITION, 'home'), { cache: true })
  configureBrowserSession(homeSession)
  homeSession.protocol.handle('hronaut', createHomeProtocolHandler({
    rendererDirectory: join(__dirname, '../renderer'),
    developmentOrigin: process.env.ELECTRON_RENDERER_URL,
    state: () => ({
        endpoint: mcpRuntime.url,
        tokenPath: mcpRuntime.tokenConfiguration?.tokenPath,
        authenticationDisabled: !settingsState.current.mcpAuthentication,
        initialState: homeDashboardState(),
        workspaces: tabRuntime.tabs ? homeWorkspaceState(tabRuntime.tabs) : undefined,
        locale: settingsState.resolvedLocale,
        platform: process.platform
    })
  }))
}

if (process.env.HRONAUT_INTEGRATION_TEST_HOOKS === '1') {
  ;(globalThis as typeof globalThis & {
    __hronautRequestUserAttentionForTest?: typeof requestUserAttention
  }).__hronautRequestUserAttentionForTest = requestUserAttention
}

const { installApplicationMenu, requestHelp } = createApplicationMenu({
  text,
  showWindow,
  mainWindow: () => mainWindowRefs.window,
  // While startup is stopped there is no window to show updates in, and an update could restart Hronaut.
  checkForUpdates: () => tabRuntime.startupFailure ? Promise.resolve({ ...appUpdates.current }) : checkForUpdates(),
  requestQuit,
  runNativeBrowserAction,
  runShortcut: (action) => runPageShortcut(action),
  runPageNextPane,
  tabs: () => tabRuntime.tabs
})

const {
  trustedAgentCardUrl,
  ensureAgentCardSurface,
  trustedToastOverlayUrl,
  ensureToastOverlaySurface,
  trustedTooltipOverlayUrl,
  ensureTooltipSurface,
  trustedSidebarOverlayUrl,
  ensureSidebarOverlaySurface,
  trustedStatusBubbleUrl,
  ensureStatusBubbleSurface
} = createOverlaySurfaces({
  trustedShellUrl,
  agentCardView,
  agentCards,
  toastOverlayView,
  toastOverlay,
  tooltipView,
  sidebarOverlayView,
  sidebarOverlay,
  sidebarOverlayKeyboard: {
    noteKey: (input) => tabRuntime.tabs ? noteShellKey(tabRuntime.tabs, input) : undefined,
    // The rail is the shell's own: the shell takes the keyboard and runs the shortcut, as if it was pressed there.
    runShortcut: (action) => {
      const window = mainWindowRefs.window
      if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.focus()
      runPageShortcut(action)
    }
  },
  shellTooltips,
  statusBubbleView,
  statusBubble
})

const panelWindow = createPanelWindow({
  text, spelling: spellCheck,
  trustedShellUrl,
  mainWindow: () => mainWindowRefs.window,
  refs: panelWindowRefs,
  sendToPanelWindow,
  settings: () => settingsState.current,
  resolvedTheme,
  themeBackground: THEME_BACKGROUND,
  tabRuntime,
  currentRendererSettingsState,
  updateState: () => appUpdates.current,
  currentMcpControlState,
  credentialStore: () => credentialRuntime.store,
  sitePermissionStore: () => browserSessionState.sitePermissionStore,
  bookmarkStore: () => bookmarksAndHistory.bookmarks,
  historyStore: () => bookmarksAndHistory.history,
  currentPanelWindowState,
  schedulePanelWindowStateSave,
  flushPanelWindowState
})
const { detachedPanelTitle } = panelWindow
const { sendPageLoadedSnapshot, sendWorkspacesRestoredSnapshot } = createMainWindowSnapshot({
  tabRuntime,
  settings: () => settingsState.current,
  currentRendererSettingsState,
  updateState: () => appUpdates.current,
  currentMcpControlState,
  credentialStore: () => credentialRuntime.store,
  bookmarkStore: () => bookmarksAndHistory.bookmarks,
  historyStore: () => bookmarksAndHistory.history
})

const interfaceLanguage = createInterfaceLanguage({
  state: settingsState,
  publishSettings,
  installApplicationMenu,
  setTrayContextMenu,
  mainWindowRefs,
  panelWindowRefs,
  detachedPanelTitle,
  refreshHomeAfterCommittedChange
})

// Hronaut's handlers register here, so a LocalizedError reaches Hronaut's own pages in the interface language; only the
// synchronous bootstraps below stay on ipcMain itself. The sender check is read only when a handler fails, after the
// guards below exist.
const hronautIpcMain = withTranslatedIpcErrors(ipcMain, {
  isHronautPage: (event) => isHronautPageSender(event),
  text
})

const ipcGuards = createIpcGuards({
  ipcMain: hronautIpcMain,
  workspaceStartupFailure: () => tabRuntime.startupFailure,
  tabsInitializationPromise: () => tabRuntime.initialization,
  tabs: () => tabRuntime.tabs,
  initializedTabs: () => tabRuntime.initializedTabs,
  mainWindowRefs,
  panelWindowRefs,
  workspaceStartupReads
})
const { isHronautPageSender, assertWorkspaceInitialized } = ipcGuards

/**
 * Opens saved passwords and wallets once the operating system's secure storage answers, and tells the shell the license
 * state again, which says whether that storage is available. It never fails.
 */
async function openSecureStorageFeatures(): Promise<void> {
  await Promise.all([
    configureCredentialStore(),
    startWallets().catch((error: unknown) => { console.error('[wallet] Wallet startup failed:', error) })
  ])
  if (!appQuitState.quitting) publishCommercialLicenseState()
}

async function createWindow(startMinimized = false): Promise<void> {
  await openBookmarks()
  await openVisitHistory()
  browserSessionState.persistentSession?.setDownloadPath(effectiveDownloadDirectory())
  await configureCommercialLicenseStore()
  // Saved passwords and wallets wait for the operating system's secure storage, which waits as long as the person takes
  // to unlock it, as a keyring that stayed locked at sign-in asks to. The window, the workspaces and the agents'
  // listener start meanwhile.
  void openSecureStorageFeatures()
  applyTheme(settingsState.current.theme)
  mainWindowRefs.stateStore = new WindowStateStore(join(app.getPath('userData'), 'window-state.json'))
  panelWindowRefs.stateStore = new WindowStateStore(join(app.getPath('userData'), 'panel-window-state.json'))
  const savedWindowState = await mainWindowRefs.stateStore.load()
  mainWindowRefs.window = openMainWindow(savedWindowState)
  attachShellEditContextMenu(mainWindowRefs.window, text, { addressBar: true, spelling: spellCheck })
  mainWindowRefs.window.webContents.setZoomFactor(settingsState.current.interfaceScale)

  const walletLifecycleCallbacks = createWalletLifecycleCallbacks(() => walletRuntime.broker)
  await startAgentServices()
  const downloadHistory = new DownloadHistoryStore(join(app.getPath('userData'), 'download-history.json'))
  const savedDownloads = await downloadHistory.load()
  tabRuntime.tabs = new Browser(mainWindowRefs.window, {
    partition: PARTITION,
    sessionDataPath: app.getPath('sessionData'),
    storePath: join(app.getPath('userData'), 'tabs.json'),
    tabHistoryPath: join(app.getPath('userData'), 'tab-history.json'),
    closedTabsPath: join(app.getPath('userData'), 'closed-tabs.json'),
    downloadHistory: { store: downloadHistory, saved: savedDownloads },
    requireExistingMetadata: requireExistingWorkspaceMetadata,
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
    sitePermissionStore: () => browserSessionState.sitePermissionStore,
    onSitePermissionsChanged: publishSitePermissions,
    getLocale: () => settingsState.resolvedLocale,
    getTabPosition: () => settingsState.current.tabPosition,
    // Hronaut's own pages, the main window and its overlays among them, all load from the shell's folder.
    isInterfacePage: (url) => url.startsWith(new URL('.', trustedShellUrl()).href),
    configureSession: configureBrowserSession,
    onUserInteraction: (touched) => {
      // A key press in a page hides a shell tooltip, as it hides a native one.
      shellTooltips.hide()
      acknowledgeUserAttention()
      if (touched) takeOvers.touched(touched.tabId, touched.workspaceId)
    },
    getTabAttention: (tabId, workspaceId) => userAttentionLifecycle.forTab(tabId, workspaceId),
    resolveTabAttention: (id, tabId, workspaceId) => {
      if (!userAttentionLifecycle.resolve(id, tabId, workspaceId)) return
      mcpRuntime.server?.recordAgentAnswer(id, 'handedBack')
      if (userAttentionState.request?.id === id) endUserAttention({ keepPending: true })
      takeOvers.resolvedOn(tabId)
    },
    onWorkspaceNavigationDecision: recordSiteAccess,
    onWorkspaceClosed: (workspaceId) => {
      mcpRuntime.server?.forgetAgentWorkspaceSteps(workspaceId)
      finalizeWorkspaceReceipts(workspaceId)
    },
    onWorkspaceForgotten: (workspaceId) => { void forgetWorkspaceSitePermissions(workspaceId) },
    shortcutAvailable: pageShortcutAvailable,
    agentWorkingOnTab: (tabId, workspaceId) => takeOvers.available(tabId, workspaceId) !== undefined,
    onShortcutRequested: runPageShortcut,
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
      scheduleAgentPresencePublish()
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
    ...createBrowserQuestions({ trustedDialogs, tabRuntime, mainWindowRefs, text }),
    ...walletLifecycleCallbacks,
    ...pageHistoryCallbacks,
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
  })
  registerPageBootstrapIpc({ ipcMain, tabs: () => tabRuntime.tabs })
  registerAppIpc({
    ipc: hronautIpcMain,
    tabRuntime, mcpRuntime, walletRuntime, agentServices, settingsState, browserSessionState, credentialRuntime,
    bookmarksAndHistory, appUpdates, appQuitState, userAttentionState, userAttentionLifecycle, mainWindowRefs,
    panelWindowRefs, followSuspension, addressSuggestionOverlay, trustedDialogs, takeOvers, undoOffers,
    mcpActionTracker, mcpPortRecovery, spellCheck, graphicsAccelerationInUse, confirmQuitWithDownloads,
    agentPresence, appUpdater, collections, browserSessions, clipboard, license, credentials, homeDashboard,
    interfaceLanguage, ipcGuards, mainWindow, mcpControl, mcpServerRuntime, panelWindow, settingsRuntime,
    shellOverlays, shellWindows, siteData, trayAttention, wallets, windowAppearance
  })

  followMainWindow(mainWindowRefs.window, {
    mainWindowRefs, panelWindowRefs, tabRuntime, settingsState, appQuitState, undoOffers, addressSuggestionOverlay, shellOverlays,
    clearWindowControlsScrim, scheduleWindowStateSave, requestQuit
  })
  attachMenuBarGesture()
  attachHistoryMouseButtons(mainWindowRefs.window, { runNativeBrowserAction, runShortcut: runPageShortcut, tabs: () => tabRuntime.tabs })
  mainWindowRefs.window.webContents.on('did-finish-load', () => {
    applyInterfaceScale(settingsState.current.interfaceScale)
    sendPageLoadedSnapshot(mainWindowRefs.window)
  })
  mainWindowRefs.window.webContents.on('will-navigate', (event, url) => {
    if (url !== trustedShellUrl()) event.preventDefault()
  })
  mainWindowRefs.window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  let releaseTabsInitialization = (): void => undefined
  const currentTabsInitialization = new Promise<void>((resolve) => { releaseTabsInitialization = resolve })
  tabRuntime.initializedTabs = null
  tabRuntime.initialization = currentTabsInitialization
  try {
    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
      await mainWindowRefs.window.loadURL(trustedShellUrl())
    } else {
      await mainWindowRefs.window.loadFile(join(__dirname, '../renderer/index.html'))
    }
    await initializeBrowser(tabRuntime.tabs)
    tabRuntime.initializedTabs = tabRuntime.tabs
    // Only workspaces that loaded can tell which decisions belong to none: a forget that failed, or a crash, leaves those.
    const loadedTabs = tabRuntime.tabs
    void forgetRemovedWorkspacesSitePermissions(() => tabRuntime.tabs === loadedTabs
      ? [
          ...listMcpTabGroups(loadedTabs).map((workspace) => workspace.id),
          ...loadedTabs.listSavedTabGroups().map((workspace) => workspace.id)
        ]
      : null)
  } catch (error) {
    if (error instanceof WorkspaceMetadataError) tabRuntime.startupFailure = error
    throw error
  } finally {
    releaseTabsInitialization()
    if (tabRuntime.initialization === currentTabsInitialization) tabRuntime.initialization = null
  }
  sendWorkspacesRestoredSnapshot(mainWindowRefs.window)
  showSavedWindow(mainWindowRefs, savedWindowState, startMinimized)
}

const { releaseRuntimeResources } = createRuntimeShutdown({
  tabRuntime,
  mcpRuntime,
  walletRuntime,
  bookmarksAndHistory,
  agentServices,
  undoOffers,
  credentialRuntime,
  browserSessionState,
  commercialLicenseRuntime,
  settingsState,
  flushWindowState,
  flushPanelWindowState,
  flushBrowserProfile
})

function createRuntimeMcpServer(
  port: number,
  authenticationEnabled = settingsState.current.mcpAuthentication
): McpHttpServer {
  if (!tabRuntime.tabs || !mcpRuntime.tokenConfiguration) throw new Error('MCP runtime is not initialized')
  return new McpHttpServer(tabRuntime.tabs, {
    actionTracker: mcpActionTracker,
    authorizeAutomation,
    assertAutomationAccess,
    auditReceipts: agentServices.auditReceipts ?? undefined,
    humanWaiting: agentServices.humanWaiting ?? undefined,
    taskRuns: agentServices.taskRuns ?? undefined,
    host: mcpRuntime.host,
    port,
    token: authenticationEnabled ? mcpRuntime.tokenConfiguration.token : undefined,
    capabilityProfiles: agentServices.capabilityProfiles ?? undefined,
    version: app.getVersion(),
    toolSet: settingsState.current.mcpToolSet,
    showWindowInactive,
    userAttentionLifecycle,
    getUserAttention: userAttentionForAgents,
    getOpenUserAttentionId: openUserAttentionId,
    onAgentMovedOn: agentMovedOn,
    requestUserAttention,
    bookmarks: agentBookmarks,
    history: agentHistory,
    siteData: agentSiteData,
    wallets: agentWallets,
    onTabActivity: (activity, agent) => {
      noteMcpTabActivity(activity)
      if (tabRuntime.tabs) handleMcpTabActivity(tabRuntime.tabs, activity, agent)
      sendToMainWindow(TABS_IPC.mcpTabActivity, activity)
    },
    onAgentPresenceChanged: scheduleAgentPresencePublish,
    captureAgentStepThumbnail: async (tabId, workspaceId) => tabRuntime.tabs ? captureAgentStepThumbnail(tabRuntime.tabs, tabId, workspaceId) : undefined
  })
}

const mcpServerRuntime = createMcpRuntime({
  state: mcpRuntime,
  createServer: createRuntimeMcpServer,
  mcpPauseState,
  mcpPortRecovery,
  settings: () => settingsState.current,
  persistedSettings: () => settingsState.persisted,
  updateSettings,
  publishSettings,
  publishMcpControlState,
  refreshHomeAfterCommittedChange,
  assertWorkspaceInitialized,
  tabs: () => tabRuntime.tabs,
  text,
  showDialog: (options) => trustedDialogs.show(options)
})
const { startMcpServer, setMcpPort } = mcpServerRuntime

/**
 * Everything startup does once Electron is ready and this process owns the profile: settings, the menu, the session,
 * the main window and saved workspaces, the tray, the MCP listener, the update check and license refreshes.
 */
async function startRuntime(): Promise<void> {
  followSystemTheme()
  mcpRuntime.tokenConfiguration = await loadMcpToken(
    join(app.getPath('userData'), 'mcp-token'),
    process.env.HRONAUT_MCP_TOKEN
  )
  await openCapabilityProfiles()
  configureAutoUpdater()
  const startupLaunchManager = createStartupLaunchManager()
  await loadAuthoritativeSettings()
  // Before any page or request looks up an address.
  applySavedSecureDns(app, settingsState.current)
  if (app.isPackaged) await reconcileStartupSetting()
  installApplicationMenu()
  const startMinimized = shouldStartMinimized(settingsState.current, { platform: process.platform, argv: process.argv, wasOpenedAtLogin: startupLaunchManager.wasOpenedAtLogin() })
  try {
    // Validate workspace metadata before any window, session or MCP server opens.
    // A snapshot accepted here must still exist when the tabs load.
    requireExistingWorkspaceMetadata = await new TabStateStore(join(app.getPath('userData'), 'tabs.json'))
      .load({ persistRepairs: false }) !== null
    await configurePersistentSession()
    registerHomeProtocol()
    await createWindow(startMinimized)
  } catch (error) {
    if (!(error instanceof WorkspaceMetadataError)) throw error
    await showWorkspaceRecoveryNotice(error)
    return
  }
  if (!settingsState.current.mcpAuthentication) {
    console.warn('[mcp] Authentication is disabled. Anyone who can reach the listener can control this browser profile.')
  }
  if (!createTray() && startMinimized) showWindow()
  await startMcpServer()
  if (settingsState.current.checkForUpdatesOnStartup) setTimeout(() => void checkForUpdates(), 5_000)
  startBackgroundLicenseRefresh()
}

registerAppLifecycle(app, {
  gotLock,
  quitRequestedAtStartup,
  quit: appQuitState,
  settings: () => settingsState.current,
  showWindow,
  commercialLicenseStateTimer: () => commercialLicenseRuntime.stateTimer,
  mainWindowRefs,
  currentWindowState,
  panelWindowRefs,
  currentPanelWindowState,
  startRuntime,
  startupFailed: showStartupFailureNotice,
  tabs: () => tabRuntime.tabs,
  mcpRuntime,
  releaseRuntimeResources
})
