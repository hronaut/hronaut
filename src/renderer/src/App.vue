<script setup lang="ts">
import LicenseAskCard from './components/LicenseAskCard.vue'
import { isHronautHomeUrl } from '../../shared/home-url.js'
import { bind as bindFoley } from '@foleyjs/core'
import { computed, nextTick, ref } from 'vue'
import { storeToRefs } from 'pinia'
import AppToastRegion from './components/AppToastRegion.vue'
import PageProblemBar from './components/PageProblemBar.vue'
import PanelDockResizer from './features/panels/PanelDockResizer.vue'
import DetachedPanelUnavailableState from './features/panels/DetachedPanelUnavailableState.vue'
import AppBrowserChromeLayer from './components/AppBrowserChromeLayer.vue'
import AppPageToolsLayer from './components/AppPageToolsLayer.vue'
import AppPageBacking from './components/AppPageBacking.vue'
import AppTrustedDialogsLayer from './components/AppTrustedDialogsLayer.vue'
import AppTransientShellLayer from './components/AppTransientShellLayer.vue'
import { useAppBase } from './composables/useAppBase'
import { useAppLifecycleController } from './composables/useAppLifecycleController'
import { useAppEmulationFeatureController } from './composables/useAppEmulationFeatureController'
import { useAppPageToolsPanelFeatureController } from './composables/useAppPageToolsPanelFeatureController'
import { useAppSettingsFeatureController } from './composables/useAppSettingsFeatureController'
import { useHelpDialogController } from './features/help/useHelpDialogController'
import { useAppEventsController } from './composables/useAppEventsController'
import { useAppBrowserCollectionsFeatureController } from './composables/useAppBrowserCollectionsFeatureController'
import { useAppShellInteractionFeatureController } from './composables/useAppShellInteractionFeatureController'
import { useAppSiteNavigationFeatureController } from './composables/useAppSiteNavigationFeatureController'
import { useAppStartupFeatureController } from './composables/useAppStartupFeatureController'
import { friendlyUiError } from './composables/useAppToastController'
import { useAppDialogsFeatureController } from './composables/useAppDialogsFeatureController'
import { useAppShellLayoutFeatureController } from './composables/useAppShellLayoutFeatureController'
import { useAppActiveTabFeatureController } from './composables/useAppActiveTabFeatureController'
import { useAppTransientShellLayerController } from './composables/useAppTransientShellLayerController'
import { useSettingsWorkspaceActionsController } from './features/settings/useSettingsWorkspaceActionsController'
import { useAppBrowserChromeFeatureController } from './composables/useAppBrowserChromeFeatureController'
import type { TransientPanelsCloseOptions } from './composables/useTransientPanelsController'
import { createInWindowTooltipPort } from './composables/in-window-tooltips'
import { useShellTooltips } from './composables/shell-tooltips'
import { useWorkspaceShellTint } from './features/workspaces/useWorkspaceShellTint'
import { useFullPageView } from './composables/useFullPageView'
import { useSettingsWorkspaceLists } from './features/settings/useSettingsWorkspaceLists'
import { confirmAction } from './confirm-action.js'

const { browser, browserStore, settingsStore, translate, formatters, attention, feedback, tabRuntime, presentation } = useAppBase()
const { state, initialized: browserStateInitialized, allHumanInteractionLocked } = storeToRefs(browserStore)
const { settings, resolvedLocale, effectiveTheme } = storeToRefs(settingsStore)
const { sync: syncState, readState, readTabs } = browserStore
const { requests: attentionRequests } = attention
const { toasts, toastsMirrored, toastHandlers } = feedback
const { activeTab, diagnosticLogPreservationBusy } = tabRuntime
const {
  detachedPanelId,
  isDetachedPanelWindow,
  overlayEnabled: customTitleBar,
  tabRailWidth,
  expandedTabRailWidth,
  tabOrientation,
  compactVerticalTabRail,
  verticalTabRailCollapsed,
  panelDock
} = presentation
const shell = ref<HTMLElement | null>(null)
const appTransientShellLayerController = useAppTransientShellLayerController()
const {
  layer: transientShellLayer,
  credentialPickerOpen,
  findOpen, findFocused,
  zoomOpen,
  commandPaletteOpen,
  commandPaletteView,
  agentStepsOpen,
  agentStepsTarget,
  showAgentSteps,
  workspaceEditorOpen,
  openWorkspace: openTabGroupEditor,
  openWorkspaceDecisions,
  openNewWorkspace: openNewWorkspaceEditor,
  closeFind, returnFindFocus,
  openCredentialPicker
} = appTransientShellLayerController
const appEmulationFeatureController = useAppEmulationFeatureController({
  activeTab,
  browser,
  syncState,
  closeTransientPanels,
  translate,
  formatNumber: formatters.formatNumber,
  formatPercent: formatters.formatPercent,
  showToast: feedback.showToast
})
const {
  responsivePanelOpen,
  environmentPanelOpen,
  emulationController,
  emulationDescription,
  environmentState,
  activeEnvironmentOverrideCount,
  loadResponsiveDraft,
  loadEnvironmentDraft
} = appEmulationFeatureController
const browserChromeLayer = ref<InstanceType<typeof AppBrowserChromeLayer> | null>(null)
const helpDialogController = useHelpDialogController({
  beforeOpen: closeTransientPanels,
  translate,
  platform: window.hronautShell?.windowChrome.platform
})
const { open: helpDialogOpen } = helpDialogController
const appSettingsFeatureController = useAppSettingsFeatureController({
  detachedWindow: isDetachedPanelWindow,
  settings,
  browserState: state,
  browserStateLoaded: browserStateInitialized,
  settingsStore,
  syncBrowserState: browserStore.syncOperation,
  apis: {
    browser,
    browsingData: window.hronautBrowsingData,
    settings: window.hronautSettings,
    mcp: window.hronautMcp,
    permissions: window.hronautPermissions,
    credentials: window.hronautCredentials,
    updates: window.hronautUpdates,
    license: window.hronautLicense,
    wallets: window.hronautWallets
  },
  commandPaletteOpen,
  closeHelpDialog: helpDialogController.close,
  closeTransientPanels,
  applyTheme: presentation.applySettings,
  copyText: feedback.copyText,
  translate,
  formatNumber: formatters.formatNumber,
  confirm: confirmAction,
  showToast: feedback.showToast,
  onSettingError: feedback.reportSettingError
})
const {
  updateNoticeOpen,
  sitePermissionsController,
  credentialsController,
  privacySettingsController,
  mcpStatusController,
  settingsDialogController,
  walletsController
} = appSettingsFeatureController
const { open: releaseHistoryOpen } = appSettingsFeatureController.releaseHistoryController
const appDialogsFeatureController = useAppDialogsFeatureController({
  taskManagerApi: window.hronautTaskManager,
  browser,
  trustedDialogsApi: window.hronautTrustedDialogs,
  walletsApi: window.hronautWallets,
  tabIds: computed(() => state.value.tabs.map((tab) => tab.id)),
  beforeOpen: () => {
    commandPaletteOpen.value = false
    closeTransientPanels()
  },
  translate
})
const { taskManagerController, qrCodeController, trustedDialogController } = appDialogsFeatureController
const { entries: credentials, storage: credentialStorage } = credentialsController
const {
  open: settingsOpen,
  section: settingsSection,
  openSection: openSettingsSection,
  close: closeSettings
} = settingsDialogController
useWorkspaceShellTint({ state, settingsOpen, tabOrientation, detachedWindow: isDetachedPanelWindow })
const fullPageView = useFullPageView({
  available: computed(() => !isDetachedPanelWindow && !settingsOpen.value
    && Boolean(state.value.activeTabId) && isHronautHomeUrl(activeTab.value?.url) !== true),
  attention: computed(() => attentionRequests.value.length > 0),
  fullScreen: isDetachedPanelWindow ? undefined : { api: window.hronautShell, translate, showToast: feedback.showToast }
})
const { active: fullPageActive, concealed: fullPageConcealed } = fullPageView
// A hidden rail gives the page its room; the tabs keep their vertical layout for when it shows again.
const pageRailWidth = computed(() => fullPageConcealed.value ? 0 : tabRailWidth.value)
const { approvalOpen: walletApprovalOpen } = walletsController
const { walletWorkspaces, dataWorkspaces } = useSettingsWorkspaceLists(state)

const {
  manage: openWorkspaceFromSettings,
  create: createWorkspaceFromSettings,
  transfer: transferWorkspaceDataFromSettings
} = useSettingsWorkspaceActionsController({
  closeSettings,
  openExisting: openTabGroupEditor,
  openNew: openNewWorkspaceEditor,
  openTransfer: appTransientShellLayerController.openWorkspaceTransfer,
  onError: feedback.reportActionError
})
const browserCollectionsFeatureController = useAppBrowserCollectionsFeatureController({
  browser,
  downloadsApi: window.hronautDownloads,
  bookmarksApi: window.hronautBookmarks,
  historyApi: window.hronautHistory,
  settingsOpen,
  syncState,
  browserState: () => state.value,
  // The startup tasks read the browser state once the shell has mounted, so its panels are there by then too.
  browserStateReady: isDetachedPanelWindow ? browserStore.whenInitialized : undefined,
  bookmarksInOwnWindow: presentation.panelsInOwnWindow,
  panelWindow: window.hronautPanelWindow, historyShown: isDetachedPanelWindow ? undefined : window.hronautShell
})
const {
  downloads,
  bookmarks,
  visitHistory,
  downloadsOpen,
  bookmarksOpen,
  historyOpen
} = browserCollectionsFeatureController
const appSiteNavigationFeatureController = useAppSiteNavigationFeatureController({
  state,
  activeTab,
  browser,
  syncState,
  collections: {
    bookmarks,
    history: visitHistory,
    removeHistoryEntry: browserCollectionsFeatureController.browserCollectionsController.removeHistoryEntry,
    downloadsOpen,
    bookmarksOpen,
    historyOpen
  },
  shell: {
    setFollowAgentActivitySuspended: (suspended) => { if (!isDetachedPanelWindow) window.hronautShell.setFollowAgentActivitySuspended(suspended) },
    tabFieldFocus: isDetachedPanelWindow ? undefined : window.hronautShell,
    settingsOpen,
    settingsSection,
    updateNoticeOpen,
    zoomOpen,
    findOpen,
    findFocused
  },
  site: {
    keepsSeparatePanelOpen: presentation.keepsSeparatePanelOpen,
    activeUrl: () => activeWebUrl.value,
    activeOrigin: () => activeOrigin.value,
    settingsEntryBlocked: () => workspaceEditorOpen.value || credentialPickerOpen.value
  },
  address: {
    overlay: isDetachedPanelWindow ? undefined : window.hronautAddressOverlay,
    siteSearches: () => settings.value.siteSearches,
    theme: () => effectiveTheme.value,
    locale: () => resolvedLocale.value,
    translate,
    formatNumber: formatters.formatNumber
  },
  privacy: { janitorSearch: privacySettingsController.search, refresh: privacySettingsController.refresh },
  actions: {
    closeTransientPanels,
    closeHelp: helpDialogController.close,
    closeFind,
    returnFindFocus,
    openSettingsSection,
    loadSiteSummary: ({ url, tabId }) => window.hronautBrowsingData.siteSummary(url, tabId),
    clearSiteData: ({ url, tabId }) => window.hronautBrowsingData.clearSite(url, tabId),
    onActionError: feedback.reportActionError,
    showToast: feedback.showToast
  }
})
const {
  siteStorageOpen,
  siteControlsOpen,
  siteDataController,
  browserTabActionsController,
  addressBarController,
  siteManagementController: appSiteManagementFeatureController,
  setSiteStoragePanel
} = appSiteNavigationFeatureController
const {
  selectBrowserTab,
  retryPageProblem,
  proceedPastPageCertificateError,
  toggleDeveloperTools,
  showDeveloperToolsConsole
} = browserTabActionsController
const {
  input: addressInput,
  open: addressSuggestionsOpen,
  close: closeAddressSuggestions,
  handleResize: resizeAddressSuggestions
} = addressBarController
const {
  refreshSiteDataSummary,
  resetSiteStorageView,
  refreshSiteStorage,
  openUpdateSettings
} = appSiteManagementFeatureController
const {
  pageToolsController: appPageToolsFeatureController,
  panelController: appPanelFeatureController,
  pageToolsOpen,
  consolePanelOpen,
  networkMonitorOpen,
  togglePageTools,
  layerHandles: pageToolsLayerHandles,
  dispose: disposeAppPageToolsPanelFeatureController
} = useAppPageToolsPanelFeatureController({
  pageTools: {
    activeTab, browser,
    tabs: computed(() => state.value.tabs),
    emulation: emulationController,
    environmentState,
    environmentOverrideCount: activeEnvironmentOverrideCount,
    copyText: feedback.copyText,
    closeTransientPanels,
    keepsSeparatePanelOpen: presentation.keepsSeparatePanelOpen,
    translate,
    formatNumber: formatters.formatNumber,
    formatPercent: formatters.formatPercent,
    formatBytes: formatters.formatBytes,
    showToast: feedback.showToast
  },
  panel: {
    registry: {
      siteControlsOpen,
      siteStorageOpen,
      responsivePanelOpen,
      environmentPanelOpen,
      bookmarksOpen,
      onActivate: presentation.setActivePanelTitle
    },
    transient: {
      shouldCloseDockedPanels: () => !presentation.panelsInOwnWindow(),
      addressSuggestionsOpen,
      zoomOpen,
      downloadsOpen,
      historyOpen,
      updateNoticeOpen,
      findOpen,
      closeFind
    },
    developer: { keepsSeparatePanelOpen: presentation.keepsSeparatePanelOpen },
    detached: {
      panelId: detachedPanelId,
      detachedWindow: isDetachedPanelWindow,
      api: window.hronautPanelWindow,
      context: () => ({
        tabId: state.value.activeTabId,
        url: activeTab.value?.url,
        loading: activeTab.value?.loading
      }),
      refreshSiteData: refreshSiteDataSummary,
      refreshSiteStorage,
      loadResponsiveDraft,
      loadEnvironmentDraft
    },
    dock: { panelDock, persistDock: presentation.persistDock },
    onError: feedback.reportActionError
  },
  setResponsivePanel: appEmulationFeatureController.setResponsivePanel,
  setSiteStoragePanel
})
const {
  transientPanelsController,
  activePanelId,
  dockedPanelOpen,
  closeDockedPanels,
  closeDockedPanelsExcept
} = appPanelFeatureController
const shellInteraction = useAppShellInteractionFeatureController({
  state,
  activeTab,
  browser,
  syncState,
  transient: appTransientShellLayerController,
  surfaces: {
    settings: settingsDialogController,
    updateNotice: updateNoticeOpen,
    help: helpDialogController,
    releaseHistory: appSettingsFeatureController.releaseHistoryController,
    taskManager: taskManagerController,
    qrCode: qrCodeController,
    walletApproval: walletApprovalOpen,
    trustedDialog: trustedDialogController,
    siteStorage: siteStorageOpen,
    siteControls: siteControlsOpen,
    addressSuggestions: addressSuggestionsOpen,
    pageTools: pageToolsOpen,
    console: consolePanelOpen,
    network: networkMonitorOpen,
    panelsInOwnWindow: presentation.panelsInOwnWindow
  },
  features: {
    collections: browserCollectionsFeatureController,
    emulation: appEmulationFeatureController,
    pageTools: appPageToolsFeatureController,
    panels: appPanelFeatureController,
    site: appSiteManagementFeatureController
  },
  navigation: {
    selectBrowserTab,
    focusAddressInput: () => {
      addressInput.value?.focus()
      addressInput.value?.select()
    },
    expandTabGroup: (groupId) => browserChromeLayer.value?.expandTabGroup(groupId),
    togglePageTools,
    toggleDeveloperTools,
    showDeveloperToolsConsole,
    openAgentCard: () => browserChromeLayer.value?.openAgentCard(),
    takeOverFromAgent: () => browserChromeLayer.value?.takeOverFromAgent(),
    fullPageView,
    tabStrip: () => browserChromeLayer.value ?? undefined
  },
  actions: {
    closeTransientPanels,
    toggleMcpPaused: mcpStatusController.togglePaused,
    license: window.hronautLicense,
    reportActionError: feedback.reportActionError,
    reportSplitViewError: feedback.reportSplitViewError,
    reportWorkspaceError: feedback.reportWorkspaceError,
    reportShortcutError: feedback.reportShortcutError
  }
})
const { splitMenuOpen, runShellAction, openSupportSettings, guardShellInteraction } = shellInteraction
const startup = useAppStartupFeatureController({
  tasks: [
    { id: 'settings', run: () => settingsStore.initialize() },
    { id: 'browser', run: () => browserStore.initialize() },
    ...appSettingsFeatureController.bootstrapTasks,
    { id: 'collections', run: browserCollectionsFeatureController.initialize }
  ],
  onFailure: feedback.reportStartupFailure,
  onAttemptSettled: () => {
    void nextTick().then(reportShellHeight)
  },
  onRecovered: feedback.reportStartupRecovered
})
// A panel window has no page views over the shell, so it draws its tooltips itself.
const shellTooltips = useShellTooltips(isDetachedPanelWindow ? createInWindowTooltipPort() : window.hronautShell)
const appEvents = useAppEventsController({
  browserApi: browser,
  permissionsApi: window.hronautPermissions,
  credentialsApi: window.hronautCredentials,
  updatesApi: window.hronautUpdates,
  shellApi: window.hronautShell,
  onUserAttention: presentation.playAttentionSound,
  // Main runs a shortcut pressed in a page or another view here; like a key pressed here, it keeps tooltips away from
  // a panel it opens under the resting pointer.
  onShortcut: (action) => {
    shellTooltips.hold()
    return shellInteraction.runBrowserShortcut(action)
  },
  onTabGroupEdit: openTabGroupEditor,
  // New Tab in a tab's or workspace's menu opens the tab as the + button does, with the cursor in the address field.
  onNewTab: shellInteraction.newTabInWorkspace,
  onVisitHistory: browserCollectionsFeatureController.openVisitHistory,
  onBookmarkAllTabs: browserCollectionsFeatureController.bookmarkAllTabs,
  // A page's menu can still be open when another dialog comes up, so the QR code waits for none to be open.
  onQrCode: (request) => {
    if (!shellFullModalOpen.value) qrCodeController.openFor(request)
  },
  onAddressPasteAndGo: addressBarController.pasteAndGo,
  onPermissionsChanged: sitePermissionsController.replace,
  onCredentialsChanged: credentialsController.replace,
  onCredentialStorageChanged: credentialsController.acceptStorage,
  onUpdateOpen: openUpdateSettings,
  onHelp: shellInteraction.handleHelpRequested,
  onClipboardFailure: feedback.reportClipboardFailure,
  onActionFailure: feedback.reportBrowserActionFailure,
  onError: feedback.reportActionError
})
const shellLayout = useAppShellLayoutFeatureController({
  layout: {
    dock: panelDock,
    shell,
    dockedPanelOpen,
    tabRailWidth: pageRailWidth,
    chromeHidden: fullPageConcealed,
    detachedWindow: isDetachedPanelWindow,
    shellApi: window.hronautShell
  },
  modals: {
    settings: settingsOpen,
    commandPalette: commandPaletteOpen,
    helpDialog: helpDialogOpen,
    releaseHistory: releaseHistoryOpen,
    taskManager: taskManagerController.open,
    qrCode: qrCodeController.open,
    workspaceEditor: workspaceEditorOpen,
    credentialPicker: credentialPickerOpen,
    walletApproval: walletApprovalOpen,
    trustedDialog: trustedDialogController.open,
    agentSteps: agentStepsOpen
  },
  overlays: {
    mcpReadiness: mcpStatusController.summaryOpen,
    updateNotice: updateNoticeOpen,
    find: findOpen,
    zoom: zoomOpen,
    activePanel: activePanelId,
    addressSuggestions: addressSuggestionsOpen,
    downloads: downloadsOpen,
    history: historyOpen,
    splitMenu: splitMenuOpen,
    siteControls: siteControlsOpen,
    siteStorage: siteStorageOpen,
    bookmarks: bookmarksOpen
  },
  keepsSeparatePanelOpen: presentation.keepsSeparatePanelOpen,
  closePanelsExcept: closeDockedPanelsExcept,
  closeAddressSuggestions
})
const { size: panelDockSize, shellContentTop, reportShellHeight, fullModalOpen: shellFullModalOpen, surfaceBesideFindOpen } = shellLayout
// What opens from the tabs and the toolbar keeps them in view while it is open, and so does a bar shown
// under the toolbar (Find, Zoom, a shown page that failed, in either pane, or the license card), so it does not move.
fullPageView.holdWhile(() => [
  mcpStatusController.summaryOpen, updateNoticeOpen, addressSuggestionsOpen,
  downloadsOpen, historyOpen, splitMenuOpen, siteControlsOpen, findOpen, zoomOpen
].some((open) => open.value === true) || shownPageProblems.value.length > 0
  || appSettingsFeatureController.licenseAskController.cardReason.value !== null)
const appActiveTabFeatureController = useAppActiveTabFeatureController({
  presentation: {
    state,
    activeTab,
    sitePermissions: sitePermissionsController.entries,
    credentials,
    downloads,
    bookmarks,
    translate,
    formatNumber: formatters.formatNumber,
    describeEmulation: emulationDescription
  },
  credentialFill: {
    pickerOpen: credentialPickerOpen,
    openPicker: openCredentialPicker,
    fillCredential: (tabId, credentialId) => window.hronautCredentials.fill(tabId, credentialId),
    showToast: feedback.showToast
  },
  detachedPanel: {
    window: isDetachedPanelWindow,
    activePanelId,
    label: presentation.panelLabel
  },
  context: {
    keepsSeparatePanelOpen: presentation.keepsSeparatePanelOpen,
    siteControlsOpen,
    pageToolsOpen,
    responsivePanelOpen,
    environmentPanelOpen,
    emulation: appEmulationFeatureController,
    siteData: siteDataController,
    resetSiteStorage: resetSiteStorageView,
    panels: appPanelFeatureController,
    rememberWebsiteTab: shellInteraction.rememberWebsiteTab
  }
})
const {
  activeIsHome,
  activeWebUrl,
  activeOrigin,
  currentBookmark,
  pageProblemDetails, shownPageProblems,
  fillSelectedCredential,
  detachedPanelUnavailable,
  detachedPanelLabelText
} = appActiveTabFeatureController
const appBrowserChromeFeatureController = useAppBrowserChromeFeatureController({
  browserChromeLayer,
  resize: {
    syncTitleBarGeometry: presentation.syncGeometry,
    updateViewportWidth: presentation.updateViewportWidth,
    reportShellHeight,
    resizeAddressSuggestions
  },
  actions: {
    openHome: shellInteraction.openApplicationHome,
    newTabInWorkspace: shellInteraction.newTabInWorkspace,
    openNewWorkspaceEditor,
    reviewDecisions: openWorkspaceDecisions,
    showAgentSteps,
    toggleCommandPalette: shellInteraction.toggleCommandPalette,
    toggleWorkspaceSwitcher: shellInteraction.toggleWorkspaceSwitcher,
    openHomeTabs: shellInteraction.openHomeTabs,
    openFind: shellInteraction.openFind,
    toggleZoom: shellInteraction.toggleZoom,
    togglePageTools,
    openLicenseSettings: openSupportSettings,
    prepareSplitViewMenu: shellInteraction.prepareSplitViewMenu,
    handleSplitViewError: shellInteraction.handleSplitViewError
  }
})
const { expandTabGroupForTab, handleWindowResize, browserChromeActions } = appBrowserChromeFeatureController
function closeTransientPanels(options?: TransientPanelsCloseOptions): void {
  transientPanelsController.close(options)
}

useAppLifecycleController({
  shell,
  onKeyDown: shellInteraction.handleKeyDown,
  onWindowResize: handleWindowResize,
  onShellResize: reportShellHeight,
  start: () => {
    bindFoley()
    startup.start()
  },
  disposers: [
    startup.dispose,
    tabRuntime.dispose,
    shellLayout.dispose,
    appActiveTabFeatureController.dispose,
    appEmulationFeatureController.dispose,
    shellInteraction.dispose,
    browserStore.dispose,
    settingsStore.dispose,
    appEvents.dispose,
    attention.dispose,
    disposeAppPageToolsPanelFeatureController,
    helpDialogController.dispose,
    appSiteNavigationFeatureController.dispose,
    appSettingsFeatureController.dispose,
    browserCollectionsFeatureController.dispose,
    feedback.dispose,
    appDialogsFeatureController.dispose
  ]
})
</script>

<template>
  <AppPageBacking
    v-if="!isDetachedPanelWindow"
    :rail-width="pageRailWidth"
    :attention-requests="attentionRequests"
    :read-tabs="readTabs"
    :sync-state="syncState"
    :emulation="appEmulationFeatureController"
  />
  <header
    ref="shell"
    class="shell"
    :class="[
      {
        'all-human-interaction-locked': allHumanInteractionLocked,
        'home-shell': activeIsHome || settingsOpen,
        'detached-panel-window': isDetachedPanelWindow,
        'detached-panel-unavailable': detachedPanelUnavailable,
        'custom-title-bar': customTitleBar,
        'vertical-tabs-shell': tabOrientation === 'vertical',
        'compact-vertical-tab-rail': compactVerticalTabRail,
        'compact-vertical-tab-rail-revealed': compactVerticalTabRail && !verticalTabRailCollapsed,
        'full-page-view': fullPageActive,
        'full-page-concealed': fullPageConcealed
      },
      `panel-dock-${panelDock}`
    ]"
    :style="{
      '--panel-dock-size': `${panelDockSize}px`,
      '--shell-content-top': `${shellContentTop}px`,
      '--tab-rail-width': `${pageRailWidth}px`,
      '--tab-rail-expanded-width': `${expandedTabRailWidth}px`
    }"
    @click.capture="guardShellInteraction"
    @pointerdown.capture="guardShellInteraction"
    @contextmenu.capture="guardShellInteraction"
    @wheel.capture="guardShellInteraction"
    @submit.capture="guardShellInteraction"
  >
    <AppBrowserChromeLayer
      ref="browserChromeLayer"
      v-model:command-palette-open="commandPaletteOpen"
      v-model:zoom-open="zoomOpen"
      v-model:site-controls-open="siteControlsOpen"
      v-model:split-menu-open="splitMenuOpen"
      v-model:page-tools-open="pageToolsOpen"
      :read-state="readState"
      :attention-requests="attentionRequests"
      :workspace-switcher-open="commandPaletteOpen && commandPaletteView === 'workspaces'"
      :full-page="fullPageView"
      :hydrated="browserStateInitialized"
      :locale="resolvedLocale"
      :browser="browser"
      :shell-controller="presentation"
      :runtime-controller="tabRuntime"
      :active-tab-controller="appActiveTabFeatureController"
      :settings-controller="appSettingsFeatureController"
      :collections-controller="browserCollectionsFeatureController"
      :emulation-controller="appEmulationFeatureController"
      :page-tools-controller="appPageToolsFeatureController"
      :panel-controller="appPanelFeatureController"
      :site-controller="appSiteManagementFeatureController"
      :tab-actions-controller="browserTabActionsController"
      :address-controller="addressBarController"
      :site-data-controller="siteDataController"
      :format-number="formatters.formatNumber"
      :format-percent="formatters.formatPercent"
      :run-action="runShellAction"
      :sync-state="syncState"
      :actions="browserChromeActions"
    />
    <LicenseAskCard
      v-if="!isDetachedPanelWindow"
      :reason="appSettingsFeatureController.licenseAskController.cardReason.value"
      @manage="openSupportSettings"
      @purchase="shellInteraction.purchaseCommercialLicense" @feedback="shellInteraction.openTrialFeedback"
      @dismiss="appSettingsFeatureController.licenseAskController.dismiss"
    />
    <AppPageToolsLayer
      v-model:dock="panelDock"
      v-model:page-tools-open="pageToolsOpen"
      v-model:responsive-panel-open="responsivePanelOpen"
      v-model:environment-panel-open="environmentPanelOpen"
      v-model:console-panel-open="consolePanelOpen"
      v-model:network-monitor-open="networkMonitorOpen"
      v-model:site-storage-open="siteStorageOpen"
      :website-available="!activeIsHome"
      :active-tab="activeTab"
      :locale="resolvedLocale"
      :handles="pageToolsLayerHandles"
      :active-tab-controller="appActiveTabFeatureController"
      :emulation-controller="appEmulationFeatureController"
      :page-tools-controller="appPageToolsFeatureController"
      :panel-controller="appPanelFeatureController"
      :site-management-controller="appSiteManagementFeatureController"
      :credential-storage-available="credentialStorage.available"
      :sync-state="syncState"
      :copy-text="feedback.copyText"
      :close-transient-panels="closeTransientPanels"
      :open-support="shellInteraction.openSupport"
      :preservation-busy="diagnosticLogPreservationBusy"
      :update-preservation="tabRuntime.updateDiagnosticLogPreservation"
      :keeps-separate-panel-open="presentation.keepsSeparatePanelOpen"
    />
    <PageProblemBar
      v-for="problem in shownPageProblems" :key="problem.tab.id"
      :tab="problem.tab" :pane="problem.pane"
      :details="pageProblemDetails"
      @retry="runShellAction(() => retryPageProblem(problem.tab.id))"
      @proceed="runShellAction(() => proceedPastPageCertificateError(problem.tab.id))"
    />
    <AppTransientShellLayer
      ref="transientShellLayer"
      v-model:dock="panelDock"
      v-model:find-open="findOpen"
      v-model:find-focused="findFocused"
      v-model:zoom-open="zoomOpen"
      v-model:workspace-editor-open="workspaceEditorOpen"
      v-model:credential-picker-open="credentialPickerOpen"
      v-model:command-palette-open="commandPaletteOpen"
      v-model:command-palette-view="commandPaletteView"
      v-model:agent-steps-open="agentStepsOpen"
      :agent-steps-target="agentStepsTarget"
      :read-state="readState"
      :active-tab="activeTab"
      :attention-requests="attentionRequests"
      :credentials="credentials"
      :collections-controller="browserCollectionsFeatureController"
      :active-url="activeWebUrl"
      :active-title="activeTab?.title ?? ''"
      :current-bookmark="currentBookmark"
      :active-origin="activeOrigin"
      :help-dialog-open="helpDialogOpen"
      :settings-open="settingsOpen"
      :find-waits="surfaceBesideFindOpen"
      :website-available="Boolean(activeTab && !activeIsHome)"
      :browser="browser"
      :sync-state="syncState"
      :select-tab="selectBrowserTab"
      :expand-tab-group="expandTabGroupForTab"
      v-bind="formatters"
      :format-error="friendlyUiError"
      :show-error="feedback.reportSearchError"
      :fill-credential="fillSelectedCredential"
      :run-command="shellInteraction.runCommandPaletteCommand"
      :report-command-error="feedback.reportActionError"
      :open-settings-section="openSettingsSection"
      :report-zoom-error="feedback.reportActionError"
      @search-tabs="shellInteraction.runBrowserShortcut('search-tabs')"
      @create-workspace="openNewWorkspaceEditor"
    />
    <AppTrustedDialogsLayer
      :settings-controller="appSettingsFeatureController"
      :help-controller="helpDialogController"
      :dialogs-controller="appDialogsFeatureController"
      :detached-window="isDetachedPanelWindow"
      :read-tabs="readTabs"
      :workspaces="walletWorkspaces"
      :data-workspaces="dataWorkspaces"
      :format-bytes="formatters.formatBytes"
      :format-number="formatters.formatNumber"
      :format-date-time="formatters.formatDateTime"
      :test-sound="presentation.playAttentionSound"
      :report-setting-error="feedback.reportSettingError"
      :open-url="shellInteraction.openSupport"
      :purchase-commercial-license="shellInteraction.purchaseCommercialLicense"
      :open-support-settings="openSupportSettings"
      :report-layout="reportShellHeight"
      @manage-workspace="openWorkspaceFromSettings"
      @create-workspace="createWorkspaceFromSettings"
      @transfer-workspace-data="transferWorkspaceDataFromSettings"
    />
    <DetachedPanelUnavailableState
      v-if="detachedPanelUnavailable"
      v-model:dock="panelDock"
      :label="detachedPanelLabelText"
      @close="closeDockedPanels"
    />
    <PanelDockResizer v-if="dockedPanelOpen && panelDock !== 'window'" :dock="panelDock" :layout="shellLayout" />
  </header>
  <AppToastRegion :toasts="toasts" :home="activeIsHome" :rail-width="pageRailWidth" :mirrored="toastsMirrored" v-on="toastHandlers" />
</template>
