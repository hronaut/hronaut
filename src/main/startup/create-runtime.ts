import { app, dialog, ipcMain, session } from 'electron'
import electronUpdater from 'electron-updater'
import { join } from 'node:path'
import { createAgentServices } from '../agent-services.js'
import { createAgentPresence } from '../agents/agent-presence.js'
import { TakeOverOffers } from '../agents/take-over-offers.js'
import { registerAppIpc, type AppIpcServices } from '../app-ipc.js'
import type { AppQuitState, AppRuntime } from '../app-lifecycle.js'
import { createTrayAttention, type UserAttentionState } from '../attention/tray-attention.js'
import { UserAttentionLifecycle } from '../attention/user-attention-lifecycle.js'
import { createBookmarksAndHistory } from '../bookmarks-history/bookmarks-and-history.js'
import { createBrowserSession, type BrowserSessionState } from '../browser-session.js'
import { createBrowserShortcutRouting } from '../browser-shortcut-routing.js'
import { handleMcpTabActivity } from '../browser/agent-follow/agent-follow.js'
import { isTabAgentPaused } from '../browser/agent-pause/agent-pause.js'
import { captureAgentStepThumbnail } from '../browser/agent-step-thumbnail/agent-step-thumbnail.js'
import { Browser } from '../browser/browser.js'
import { listMcpTabGroups } from '../browser/mcp-tab-groups/mcp-tab-groups.js'
import { failHeldNetworkResponses } from '../browser/network-conditions/held-responses.js'
import { windowFullScreenToSave } from '../browser/page-fullscreen/page-fullscreen.js'
import { noteShellKey } from '../browser/tab-events/shell-held-keys.js'
import { focusPageAfterQuestion, keyboardPage, withholdFocusAfterTrustedChrome } from '../browser/trusted-chrome-focus/trusted-chrome-focus.js'
import { workspacePartition } from '../browser/workspace-storage.js'
import { createClipboardOperations } from '../clipboard-operations.js'
import { createCredentialRuntime, type CredentialRuntimeState } from '../credentials/credential-runtime.js'
import { DownloadsUnderWayIcons } from '../download-progress/download-progress-icon.js'
import { createHomeDashboard } from '../home/home-dashboard.js'
import { homeWorkspaceState } from '../home/home-workspace-actions.js'
import { createIpcGuards, trustedShellUrl, trustedUrlMatches } from '../ipc-guards.js'
import { createCommercialLicenseRuntime } from '../license/commercial-license-runtime.js'
import { withTranslatedIpcErrors } from '../localized-error.js'
import { senderCheckedIpc } from '../typed-ipc.js'
import { paceCommandProgress } from '../mcp-runtime/command-progress.js'
import { createMcpControlState } from '../mcp-runtime/mcp-control-state.js'
import { McpPauseState } from '../mcp-runtime/mcp-pause-state.js'
import { McpPortRecovery } from '../mcp-runtime/mcp-port-suggestion.js'
import { createMcpRuntime } from '../mcp-runtime/mcp-runtime.js'
import { McpActionTracker } from '../mcp/action-tracker.js'
import { McpHttpServer } from '../mcp/server.js'
import type { FollowSuspensionState } from '../overlays/agent-card-overlay.js'
import { registerPageBootstrapIpc } from '../page-bootstrap-ipc.js'
import { createHomeProtocolHandler } from '../platform/home-protocol.js'
import { createQuitRequest, createQuitWithDownloadsConfirmation } from '../quit-with-downloads.js'
import { createRuntimeShutdown } from '../runtime-shutdown.js'
import { createInterfaceLanguage } from '../settings/interface-language.js'
import { createSettingsRuntime } from '../settings/settings-runtime.js'
import { createSpellCheck } from '../settings/spell-check.js'
import { createSiteData } from '../site-data/site-data.js'
import { createTrustedDialogs } from '../trusted-dialogs/trusted-dialogs.js'
import { UndoOffers } from '../undo-offers.js'
import { createAppUpdates, type AppUpdatesState } from '../updates/app-updates.js'
import { createWalletRuntime, type WalletRuntimeState } from '../wallet/runtime.js'
import { walletStartingStatus } from '../wallet/startup-status.js'
import { createAddressSuggestionOverlay } from '../windows/address-suggestion-overlay.js'
import { THEME_BACKGROUND, createWindowAppearance, resolvedTheme } from '../windows/appearance.js'
import { createApplicationMenu } from '../windows/application-menu.js'
import { attachHistoryMouseButtons } from '../windows/history-mouse-buttons.js'
import { followMainWindow } from '../windows/main-window-events.js'
import { createMainWindowSnapshot } from '../windows/main-window-snapshot.js'
import { createMainWindow, type MainWindowRefs } from '../windows/main-window.js'
import { createOverlaySurfaces } from '../windows/overlay-surfaces.js'
import { createPanelWindow, type PanelWindowRefs } from '../windows/panel-window.js'
import { attachShellEditContextMenu } from '../windows/shell-edit-context-menu.js'
import { createShellOverlays } from '../windows/shell-overlays.js'
import { createShellWindows } from '../windows/shell-windows.js'
import { showSavedWindow } from '../windows/show-saved-window.js'
import { createWindowStatePersistence } from '../windows/window-state-persistence.js'
import { WorkspaceStartupReads } from '../workspace-startup-reads.js'
import { createNativeBrowserActions, type WorkspaceStartupState } from '../workspace-startup.js'
import { AGENT_PRESENCE_IPC } from '../../shared/ipc/agent-presence.js'
import { MCP_IPC } from '../../shared/ipc/mcp.js'
import { TABS_IPC } from '../../shared/ipc/tabs.js'
import { UNDO_IPC } from '../../shared/ipc/undo.js'
import { createBrowserOptions } from './browser-options.js'
import type { Profile } from './open-profile.js'
import { openWorkspaces } from './open-workspaces.js'

const { autoUpdater } = electronUpdater
const PARTITION = 'persist:hronaut'

interface RuntimeHost {
  /** Everything read from the profile. */
  profile: Profile
  /** Whether the app is quitting. */
  quit: AppQuitState
  graphicsAccelerationInUse: boolean
  /** Whether the person asked to see the window while the profile was read. */
  showRequested: boolean
}

export interface Runtime extends AppRuntime {
  /** Asks on the main window, or on its own while there is none. */
  showMessageBox: ReturnType<typeof createShellWindows>['showMessageBox']
  /** Loads the shell and restores the saved workspaces, then shows the window unless it starts hidden in the tray. */
  open(startMinimized: boolean): Promise<void>
  /** Puts up the tray, starts the agents' listener, and then the update check and license refreshes. */
  serve(startMinimized: boolean): Promise<void>
}

/**
 * Creates the main window, the browser and every service around them from the profile, all in one turn of the event loop:
 * nothing awaits here, so no message, timer or event finds a part that is not there yet. The services and the browser
 * need each other, so `tabs` answers with the browser created at the end; a service calls it as it works, not as it is
 * created.
 */
export function createRuntime(host: RuntimeHost): Runtime {
  const { profile, quit: appQuitState } = host
  const { settings: settingsState, mcpRuntime, agentServices, bookmarksAndHistory, commercialLicense } = profile
  const tabs = (): Browser => browser
  const workspaceStartup: WorkspaceStartupState = { initialization: null, initialized: false, failure: undefined }

  const mainWindowRefs: MainWindowRefs = {
    window: null,
    chromeMode: 'system',
    controlsScrim: null,
    material: null,
    lastState: null,
    showRequested: host.showRequested
  }
  const panelWindowRefs: PanelWindowRefs = {
    window: null,
    url: null,
    panel: null,
    redocking: false,
    lastState: null
  }
  const downloadsUnderWayIcons = new DownloadsUnderWayIcons(() => [mainWindowRefs.window, panelWindowRefs.window])
  const shellWindows = createShellWindows({
    mainWindowRefs,
    panelWindowRefs,
    workspaceStartupFailure: () => workspaceStartup.failure,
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
    keyboardPage: () => keyboardPage(tabs()),
    // Only a page in view gets it back; the shell keeps its own focus on the control it restores.
    returnKeyboard: (page) => focusPageAfterQuestion(tabs(), page),
    withholdKeyboard: () => withholdFocusAfterTrustedChrome(tabs())
  })
  const addressSuggestionOverlay = createAddressSuggestionOverlay({
    trustedShellUrl,
    trustedUrlMatches,
    mainWindowRefs,
    settings: () => settingsState.current,
    resolvedLocale: () => settingsState.resolvedLocale
  })
  const followSuspension: FollowSuspensionState = { shellSuspended: false, agentCardOpen: false }
  const shellOverlays = createShellOverlays({
    trustedUrlMatches,
    mainWindowRefs,
    addressSuggestionOverlay,
    followSuspension,
    tabs,
    workspaceStartup,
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
  const runNativeBrowserAction = createNativeBrowserActions({ workspaceStartup, reportBrowserActionFailure })
  const walletRuntime: WalletRuntimeState = {
    service: null,
    broker: null,
    unavailableStatus: walletStartingStatus()
  }
  const wallets = createWalletRuntime({
    state: walletRuntime,
    sendToMainWindow,
    commercialLicenseStore: () => commercialLicense.store,
    tabs,
    workspaceStartupFailure: () => workspaceStartup.failure,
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
  const confirmQuitWithDownloads = createQuitWithDownloadsConfirmation({
    downloads: () => tabs().downloadController.listDownloads(),
    window: () => mainWindowRefs.window ?? undefined,
    showWindow: () => showWindow(),
    showDialog: (options) => trustedDialogs.show(options),
    text: (key, parameters) => text(key, parameters)
  })
  /** Quits from the menu, the tray or the window's Close, unless downloads are in progress and the person keeps them. */
  const requestQuit = createQuitRequest(confirmQuitWithDownloads, appQuitState, () => app.quit())
  const {
    currentState: currentWindowState,
    scheduleSave: scheduleWindowStateSave,
    flush: flushWindowState
  } = createWindowStatePersistence({
    window: () => mainWindowRefs.window,
    // A page's full screen, such as a video's, ends with the page, so the next start opens the window as the person had it.
    fullScreen: () => windowFullScreenToSave(tabs()),
    stateUntilShown: () => mainWindowRefs.stateUntilShown,
    store: profile.mainWindowStateStore,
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
    store: profile.panelWindowStateStore,
    stateUntilShown: () => panelWindowRefs.stateUntilShown,
    lastState: () => panelWindowRefs.lastState,
    setLastState: (state) => { panelWindowRefs.lastState = state },
    logPrefix: '[panel-window]'
  })
  const browserSessionState: BrowserSessionState = {
    persistentSession: session.fromPartition(PARTITION, { cache: true }),
    sitePermissionStore: profile.sitePermissionStore
  }
  const settingsRuntime = createSettingsRuntime({
    state: settingsState,
    mainWindowRefs,
    sendToShellWindows,
    persistentSession: browserSessionState.persistentSession,
    tabs
  })
  const {
    text, effectiveDownloadDirectory, updateSettings, currentRendererSettingsState, publishSettings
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
    workspaces: () => [...listMcpTabGroups(tabs()), ...tabs().listSavedTabGroups()],
    state: browserSessionState,
    sendToShellWindows,
    settings: () => settingsState.current,
    trackSpellCheck: (browserSession) => spellCheck.track(browserSession)
  })
  const {
    configureBrowserSession, forgetRemovedWorkspacesSitePermissions, flushBrowserProfile
  } = browserSessions
  const credentialRuntime: CredentialRuntimeState = {
    storageStatus: { available: false, reason: 'Secure storage is initializing.' },
    store: null
  }
  const license = createCommercialLicenseRuntime({
    text,
    credentialStorageStatus: () => credentialRuntime.storageStatus,
    quit: appQuitState,
    sendToShellWindows,
    state: commercialLicense
  })
  const {
    authorizeAutomation, assertAutomationAccess, startBackgroundLicenseRefresh,
    publishCommercialLicenseState
  } = license
  const collections = createBookmarksAndHistory({
    state: bookmarksAndHistory,
    sendToShellWindows,
    mcpServer: () => mcpRuntime.server,
    tabs,
    offerUndo: (action) => undoOffers.offer(action)
  })
  const { publishVisitHistory, agentBookmarks, agentHistory } = collections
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
    tabs,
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
    setTrayContextMenu, userAttentionShown, endUserAttention, acknowledgeUserAttention,
    requestUserAttention, userAttentionForAgents, openUserAttentionId, agentMovedOn, noteMcpTabActivity, createTray
  } = trayAttention
  const receipts = createAgentServices({
    state: agentServices,
    mcpActionTracker,
    userAttention: userAttentionState,
    endUserAttention
  })
  const clipboard = createClipboardOperations({
    text,
    mainWindow: () => mainWindowRefs.window
  })

  const agentPresence = createAgentPresence({
    mcpRuntime,
    tabs,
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
    isTabAgentPaused: (tabId) => isTabAgentPaused(tabs(), tabId),
    isTabTakenOver: (tabId) => tabs().isTabTakenOver(tabId),
    setTabAgentPaused: (tabId, paused, options) => {
      if (!mcpRuntime.server) throw new Error('Agent service is unavailable')
      mcpRuntime.server.setTabAgentPaused(tabId, paused, options)
    },
    sendOffer: (offer) => sendToMainWindow(AGENT_PRESENCE_IPC.takeOverOffer, offer),
    onError: () => console.error('[take-over] Failed to change agent control for a tab.')
  })

  const shortcuts = createBrowserShortcutRouting({
    takeOvers,
    tabs,
    agentPresenceSnapshot,
    mainWindowRefs
  })

  const { runPageShortcut, runPageNextPane } = shortcuts

  const homeDashboard = createHomeDashboard({
    mcpRuntime,
    workspaceStartup,
    tabs,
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
    tabs,
    sendToShellWindows,
    refreshHomeAfterCommittedChange
  })
  const { currentMcpControlState, publishMcpControlState } = mcpControl

  const siteData = createSiteData({
    tabs,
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
  const { configureCredentialStore } = credentials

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
    checkForUpdates: () => workspaceStartup.failure ? Promise.resolve({ ...appUpdates.current }) : checkForUpdates(),
    requestQuit,
    runNativeBrowserAction,
    runShortcut: (action) => runPageShortcut(action),
    runPageNextPane,
    tabs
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
      noteKey: (input) => noteShellKey(tabs(), input),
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
    tabs,
    workspaceStartup,
    stateStore: profile.panelWindowStateStore,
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
    tabs,
    workspaceStartup,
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

  // Every handler registers here, so none answers before its sender check and a LocalizedError reaches Hronaut's own pages
  // in the interface language. isHronautPageSender is read only when a handler fails, after the guards below exist.
  const hronautIpcMain = senderCheckedIpc(withTranslatedIpcErrors(ipcMain, {
    isHronautPage: (event) => isHronautPageSender(event),
    text
  }))

  const ipcGuards = createIpcGuards({
    ipcMain: hronautIpcMain,
    workspaceStartup,
    mainWindowRefs,
    panelWindowRefs,
    workspaceStartupReads
  })
  const { isHronautPageSender, assertWorkspaceInitialized } = ipcGuards

  function createRuntimeMcpServer(
    port: number,
    authenticationEnabled = settingsState.current.mcpAuthentication
  ): McpHttpServer {
    return new McpHttpServer(tabs(), {
      actionTracker: mcpActionTracker,
      authorizeAutomation,
      assertAutomationAccess,
      auditReceipts: agentServices.auditReceipts,
      humanWaiting: agentServices.humanWaiting,
      taskRuns: agentServices.taskRuns,
      host: mcpRuntime.host,
      port,
      token: authenticationEnabled ? mcpRuntime.tokenConfiguration.token : undefined,
      capabilityProfiles: agentServices.capabilityProfiles,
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
        handleMcpTabActivity(tabs(), activity, agent)
        sendToMainWindow(TABS_IPC.mcpTabActivity, activity)
      },
      onAgentPresenceChanged: scheduleAgentPresencePublish,
      captureAgentStepThumbnail: async (tabId, workspaceId) => captureAgentStepThumbnail(tabs(), tabId, workspaceId)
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
    tabs,
    text,
    showDialog: (options) => trustedDialogs.show(options)
  })
  const { startMcpServer, setMcpPort } = mcpServerRuntime

  const services: AppIpcServices = {
    ipc: hronautIpcMain,
    tabs, workspaceStartup, mcpRuntime, walletRuntime, agentServices, settingsState, browserSessionState, credentialRuntime,
    bookmarksAndHistory, appUpdates, appQuitState, userAttentionState, userAttentionLifecycle, mainWindowRefs,
    panelWindowRefs, followSuspension, addressSuggestionOverlay, trustedDialogs, takeOvers, undoOffers,
    mcpActionTracker, mcpPortRecovery, spellCheck, graphicsAccelerationInUse: host.graphicsAccelerationInUse, confirmQuitWithDownloads,
    agentPresence, appUpdater, collections, browserSessions, clipboard, license, credentials, homeDashboard,
    interfaceLanguage, ipcGuards, mainWindow, mcpControl, mcpServerRuntime, panelWindow, settingsRuntime,
    shellOverlays, shellWindows, siteData, trayAttention, wallets, windowAppearance
  }

  // Everything the browser tells exists; from here on, so does what is seen.
  followSystemTheme()
  configureAutoUpdater()
  installApplicationMenu()
  configureBrowserSession(browserSessionState.persistentSession)
  const homeSession = session.fromPartition(workspacePartition(PARTITION, 'home'), { cache: true })
  configureBrowserSession(homeSession)
  homeSession.protocol.handle('hronaut', createHomeProtocolHandler({
    rendererDirectory: join(__dirname, '../renderer'),
    developmentOrigin: process.env.ELECTRON_RENDERER_URL,
    state: () => ({
      endpoint: mcpRuntime.url,
      tokenPath: mcpRuntime.tokenConfiguration.tokenPath,
      authenticationDisabled: !settingsState.current.mcpAuthentication,
      initialState: homeDashboardState(),
      workspaces: homeWorkspaceState(tabs()),
      locale: settingsState.resolvedLocale,
      platform: process.platform
    })
  }))
  applyTheme(settingsState.current.theme)
  const window = openMainWindow(profile.savedMainWindowState)
  mainWindowRefs.window = window
  attachShellEditContextMenu(window, text, { addressBar: true, spelling: spellCheck })
  window.webContents.setZoomFactor(settingsState.current.interfaceScale)
  const browser = new Browser(window, createBrowserOptions({
    partition: PARTITION, profile, services, receipts, shortcuts, requestHelp, downloadsUnderWayIcons
  }))
  registerPageBootstrapIpc({ ipcMain: hronautIpcMain, tabs })
  registerAppIpc(services)
  followMainWindow(window, {
    mainWindowRefs, panelWindowRefs, tabs, settingsState, appQuitState, undoOffers, addressSuggestionOverlay, shellOverlays,
    clearWindowControlsScrim, scheduleWindowStateSave, requestQuit
  })
  attachMenuBarGesture()
  attachHistoryMouseButtons(window, { runNativeBrowserAction, runShortcut: runPageShortcut, tabs })
  window.webContents.on('did-finish-load', () => {
    applyInterfaceScale(settingsState.current.interfaceScale)
    sendPageLoadedSnapshot(mainWindowRefs.window)
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== trustedShellUrl()) event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  const { releaseRuntimeResources } = createRuntimeShutdown({
    browser,
    workspaceStartup,
    mcpRuntime,
    walletRuntime,
    bookmarksAndHistory,
    agentServices,
    undoOffers,
    credentialRuntime,
    browserSessionState,
    commercialLicenseRuntime: commercialLicense,
    settingsState,
    flushWindowState,
    flushPanelWindowState,
    flushBrowserProfile
  })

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

  return {
    showWindow,
    showMessageBox,
    async open(startMinimized) {
      // Saved passwords and wallets wait for the operating system's secure storage, which waits as long as the person
      // takes to unlock it, as a keyring that stayed locked at sign-in asks to. The workspaces and the agents' listener
      // start meanwhile.
      void openSecureStorageFeatures()
      await openWorkspaces({ window, browser, workspaceStartup, quit: appQuitState, forgetRemovedWorkspacesSitePermissions })
      sendWorkspacesRestoredSnapshot(mainWindowRefs.window)
      showSavedWindow(mainWindowRefs, profile.savedMainWindowState, startMinimized)
    },
    async serve(startMinimized) {
      if (!settingsState.current.mcpAuthentication) {
        console.warn('[mcp] Authentication is disabled. Anyone who can reach the listener can control this browser profile.')
      }
      if (!createTray() && startMinimized) showWindow()
      await startMcpServer()
      if (settingsState.current.checkForUpdatesOnStartup) setTimeout(() => void checkForUpdates(), 5_000)
      startBackgroundLicenseRefresh()
    },
    beforeQuit() {
      clearTimeout(commercialLicense.stateTimer)
      mainWindowRefs.lastState = currentWindowState() ?? mainWindowRefs.lastState
      panelWindowRefs.lastState = currentPanelWindowState() ?? panelWindowRefs.lastState
      // A page that closes with a request still held lets Chromium send it to its real destination.
      failHeldNetworkResponses(browser)
    },
    release: releaseRuntimeResources
  }
}
