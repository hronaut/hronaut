<script setup lang="ts">
import { isHronautHomeUrl } from '../../../shared/home-url.js'
import { tabTitleForDisplay } from '../../../shared/tab-title.js'
import { useI18n } from 'vue-i18n'
import { computed, nextTick, ref, watch } from 'vue'
import { applicationHasFocus } from '../composables/useModalDialogFocus.js'
import type {
  BrowserState,
  BrowserTabState,
  DroppedLinkTarget,
  HronautApi,
  UserAttentionRequest,
  SupportedLocale
} from '../../../shared/types.js'
import type { AddressBarController } from '../features/address-bar/useAddressBarController.js'
import type { AppActiveTabFeatureController } from '../composables/useAppActiveTabFeatureController.js'
import type { AppBrowserCollectionsFeatureController } from '../composables/useAppBrowserCollectionsFeatureController.js'
import type { AppEmulationFeatureController } from '../composables/useAppEmulationFeatureController.js'
import type { AppPageToolsFeatureController } from '../composables/useAppPageToolsFeatureController.js'
import type { AppPanelFeatureController } from '../composables/useAppPanelFeatureController.js'
import type { AppSettingsFeatureController } from '../composables/useAppSettingsFeatureController.js'
import type { AppShellPresentationFeatureController } from '../composables/useAppShellPresentationFeatureController.js'
import type { AppSiteManagementFeatureController } from '../composables/useAppSiteManagementFeatureController.js'
import type { AppTabRuntimeFeatureController } from '../composables/useAppTabRuntimeFeatureController.js'
import type { BrowserTabActionsController } from '../features/tabs/useBrowserTabActionsController.js'
import type { SiteDataSummaryController } from '../features/site-controls/useSiteDataSummaryController.js'
import type { FullPageView } from '../composables/useFullPageView.js'
import { useChromeSidebarOverlay } from '../composables/useChromeSidebarOverlay.js'
import IconFullscreen from '~icons/material-symbols/fullscreen-rounded'
import IconFullscreenExit from '~icons/material-symbols/fullscreen-exit-rounded'
import UiButton from '../ui/UiButton.vue'
import { vTooltip } from '../ui/tooltip.js'
import AgentLiveStrip from '../features/agents/AgentLiveStrip.vue'
import AgentPresenceAvatars from '../features/agents/AgentPresenceAvatars.vue'
import AgentTakeOverPrompt, { type AgentTakeOverBadge } from '../features/agents/AgentTakeOverPrompt.vue'
import AppTopbarActions from './AppTopbarActions.vue'
import BrowserAddressBar from '../features/address-bar/BrowserAddressBar.vue'
import BrowserNavigationControls from './BrowserNavigationControls.vue'
import BrowserPageActions from './BrowserPageActions.vue'
import BrowserTabsBar from '../features/tabs/BrowserTabsBar.vue'
import PanelResizeHandle from '../features/panels/PanelResizeHandle.vue'
import { nextAttentionRequest } from '../../../shared/attention-requests.js'
import { resolveDetachedPanelId } from '../detached-panel-window.js'
import ShellTitleBarSurface from './ShellTitleBarSurface.vue'

export interface AppBrowserChromeLayerActions {
  openHome: () => unknown
  newTabInWorkspace: (groupId?: string) => unknown
  openNewWorkspaceEditor: () => unknown
  /** Opens a workspace's settings, where its waiting decisions are reviewed. */
  reviewDecisions: (groupId: string) => unknown
  /** Opens an agent's "All steps" in a workspace. */
  showAgentSteps?: (clientKey: string, workspaceId: string) => unknown
  toggleCommandPalette: () => unknown
  toggleWorkspaceSwitcher: () => unknown
  /** Search tabs: Home's Tabs view, with its search field focused. */
  openHomeTabs: () => unknown
  openFind: () => unknown
  toggleZoom: () => unknown
  togglePageTools: () => unknown
  /** Opens License settings, from the top bar's reminder once agent access has ended. */
  openLicenseSettings: () => unknown
  prepareSplitViewMenu: () => void
  handleSplitViewError: (error: unknown, fallback: string) => void
}

const { t } = useI18n({ useScope: 'global' })

/** A tab as the agents' avatars, strip and take over offer read it. */
type AgentTab = Pick<BrowserTabState, 'id' | 'agentPaused' | 'takenOverAt'>

const props = defineProps<{
  /** The latest browser state. This layer and what it holds read only their parts of it, so each draws again only when its part changed. */
  readState: () => BrowserState
  attentionRequests: readonly UserAttentionRequest[]
  /** The palette is open on its workspace list. */
  workspaceSwitcherOpen?: boolean
  /** Hides this chrome so a website fills the window, and shows it again at the window's edge. */
  fullPage: FullPageView
  hydrated: boolean
  locale: SupportedLocale
  browser: HronautApi
  shellController: AppShellPresentationFeatureController
  runtimeController: AppTabRuntimeFeatureController
  activeTabController: AppActiveTabFeatureController
  settingsController: AppSettingsFeatureController
  collectionsController: AppBrowserCollectionsFeatureController
  emulationController: AppEmulationFeatureController
  pageToolsController: AppPageToolsFeatureController
  panelController: AppPanelFeatureController
  siteController: AppSiteManagementFeatureController
  tabActionsController: BrowserTabActionsController
  addressController: AddressBarController
  siteDataController: SiteDataSummaryController
  formatNumber: (value: number) => string
  formatPercent: (value: number) => string
  runAction: (action: () => unknown) => Promise<boolean>
  syncState: (next: Promise<BrowserState> | BrowserState) => Promise<void>
  actions: AppBrowserChromeLayerActions
}>()

const commandPaletteOpen = defineModel<boolean>('commandPaletteOpen', { required: true })
const zoomOpen = defineModel<boolean>('zoomOpen', { required: true })
const siteControlsOpen = defineModel<boolean>('siteControlsOpen', { required: true })
const splitMenuOpen = defineModel<boolean>('splitMenuOpen', { required: true })
const pageToolsOpen = defineModel<boolean>('pageToolsOpen', { required: true })
interface BrowserTabsBarHandle {
  expandTabGroup: (groupId: string) => void
  expandTabGroupForTab: (tab: BrowserTabState) => void
  toggleTabGroup?: (groupId: string) => void
  collapsedTabGroupIds?: ReadonlySet<string>
  passedOverWorkspaceIds?: ReadonlySet<string>
  tabListScrollTop?: () => number
  scrollTabListTo?: (top: number) => void
  stopWorkerCapture?: (tabId: string) => Promise<void>
  selectedTabs?: () => string[]
}

const browserTabsBar = ref<BrowserTabsBarHandle | null>(null)
const {
  overlayEnabled: customTitleBar,
  setVerticalTabRailRevealed,
  tabOrientation,
  compactVerticalTabRail,
  verticalTabRailCollapsed,
  verticalTabRailCollapsing,
  verticalTabRailPinned,
  tabRailResize,
  verticalTabRailRevealed,
  revealVerticalTabRail,
  concealVerticalTabRail,
  handleVerticalTabRailFocusOut,
  toggleVerticalTabRailPinned,
  panelDock,
  keepsSeparatePanelOpen
} = props.shellController
const { activeTab, mcpActivityByTab } = props.runtimeController
// The tab bar reads the agents' tools through this, so an agent's step draws again only the row of its tab.
const readMcpActivity = () => mcpActivityByTab.value
const {
  activeTabPresentationController,
  activeIsHome,
  activeDownloads,
  toolbarDownloads,
  currentBookmark,
  downloadButtonLabel,
  effectiveHumanInteractionLocked,
  tabHumanInteractionLocked,
  tabInteractionLockLabel,
  allInteractionLockLabel,
  tabTooltip,
  describeTabEmulation
} = props.activeTabController
const {
  settingsDialogController,
  updateSettingsController,
  mcpStatusController,
  sitePermissionsController,
  licenseAskController,
  showUpdateStatusPill,
  settings,
  toggleFollowAgentActivity,
  setFollowAgentActivity: setFollowAgentActivitySetting,
  setShowAgentCursor: setShowAgentCursorSetting,
  setPinAgentLiveStatus: setPinAgentLiveStatusSetting
} = props.settingsController
const { state: updateState } = updateSettingsController
const hasWebsiteTabs = computed(() => props.readState().tabs.some((tab) => !isHronautHomeUrl(tab.url)))
const allTabsMuted = computed(() => props.readState().allTabsMuted === true)
const allHumanInteractionLocked = computed(() => props.readState().allHumanInteractionLocked)
const agentControlLocked = computed(() => props.readState().agentControlLocked === true)
// The agents' avatars, strip and take over offer read only whether agents are paused on a tab and whether you took it
// over, so they keep this list while agents only load pages and take steps.
const agentTabs = computed<readonly AgentTab[]>((previous) => {
  const next = props.readState().tabs.map(({ id, agentPaused, takenOverAt }): AgentTab => ({ id, agentPaused, takenOverAt }))
  const same = previous?.length === next.length && previous.every((tab, index) => tab.id === next[index].id
    && tab.agentPaused === next[index].agentPaused && tab.takenOverAt === next[index].takenOverAt)
  return same ? previous : next
})
const { open: settingsOpen, toggle: toggleSettings } = settingsDialogController
watch(settingsDialogController.tabOpen, async (present, _previous, onCleanup) => {
  if (present) return
  let current = true
  onCleanup(() => { current = false })
  await nextTick()
  if (!await applicationHasFocus() || !current) return
  document.querySelector<HTMLElement>('[data-active-tab="true"], .app-home-button.active')?.focus({ preventScroll: true })
})
const {
  downloadsOpen,
  bookmarksOpen,
  historyOpen,
  toggleDownloads,
  toggleBookmarks,
  toggleVisitHistory
} = props.collectionsController
const { emulationController, resetActiveTabEmulation } = props.emulationController
async function listHistory(direction: 'back' | 'forward', anchor: { x: number; y: number }): Promise<boolean> {
  const tab = activeTab.value
  let shown = false
  if (tab) await props.runAction(async () => { shown = await props.browser.showHistoryMenu({ tabId: tab.id, direction, anchor }) })
  return shown
}
function openNavigationInNewTab(target: 'back' | 'forward' | 'reload', active: boolean): Promise<void> | undefined {
  const tab = activeTab.value
  return tab ? props.syncState(props.browser.openNavigationInNewTab({ tabId: tab.id, target, active })) : undefined
}
function clearActiveCssStatePreview(): Promise<void> | undefined {
  const tab = activeTab.value
  return tab?.cssStatePreview ? props.syncState(props.browser.clearCssStatePreview(tab.id)) : undefined
}
function stopActiveVirtualPasskey(): Promise<void> | undefined {
  const tab = activeTab.value
  return tab?.virtualPasskey ? props.syncState(props.browser.stopVirtualPasskey(tab.id)) : undefined
}
function stopActiveLogpoints(): Promise<void> | undefined {
  const tab = activeTab.value
  return tab?.logpoints ? props.syncState(props.browser.stopLogpoints(tab.id)) : undefined
}
const {
  pageToolsPresentationController,
  areaCaptureState,
  areaCaptureLabel,
  elementPickerState,
  elementPickerTitle,
  elementPickerLabel,
  toggleAreaCapture,
  toggleElementPicker
} = props.pageToolsController
const { openRequestConditions } = props.panelController
const {
  toggleSiteControls,
  openSitePermissionSettings,
  openSitePrivacySettings,
  openUpdateSettings
} = props.siteController
const {
  isTogglePending,
  reorderTab,
  selectBrowserTab,
  showWorkspaceContextMenu,
  closeTab,
  toggleTabMuted,
  toggleTabAgentPaused,
  setTabAgentPaused,
  togglePageLifecycle,
  toggleAllTabsMuted,
  toggleTabHumanInteraction,
  toggleAllHumanInteraction
} = props.tabActionsController
const {
  setDecision: setSitePermissionDecision,
  remove: removeSitePermission
} = sitePermissionsController
// One set of actions for the address field, so it does not draw again with every draw of this layer.
const addressBarActions = {
  toggleSiteControls,
  resetActiveTabEmulation,
  clearActiveCssStatePreview,
  stopActiveVirtualPasskey,
  stopActiveLogpoints,
  openRequestConditions,
  setSitePermission: setSitePermissionDecision,
  resetSitePermission: removeSitePermission,
  openSitePermissionSettings,
  openSitePrivacySettings,
  reloadTab: (tabId: string) => props.syncState(props.browser.reload(tabId))
}

function expandTabGroup(groupId: string): void {
  browserTabsBar.value?.expandTabGroup(groupId)
}

function expandTabGroupForTab(tab: BrowserTabState): void {
  browserTabsBar.value?.expandTabGroupForTab(tab)
}

function selectTab(tabId: string): void {
  settingsDialogController.close()
  void props.runAction(() => selectBrowserTab(tabId))
}

function dropLink(details: { text: string; target: DroppedLinkTarget }): void {
  // A link that opens in a new tab shows that tab, as selecting one does, so Settings closes for it.
  if (!('tabId' in details.target) || details.target.placement !== 'onto') settingsDialogController.close()
  void props.runAction(() => props.syncState(props.browser.dropLink(details.text, details.target)))
}

const agentPresenceAvatars = ref<{ openCard: (options?: { reopen?: boolean }) => boolean; focus: () => boolean; cardOpen: boolean } | null>(null)
const activeWorkspaceName = computed(() => {
  const workspaceId = activeTab.value?.mcpGroupId
  return workspaceId ? props.readState().mcpTabGroups.find((group) => group.id === workspaceId)?.name : undefined
})

function setAgentPaused(tabId: string, paused: boolean): void {
  void props.runAction(() => setTabAgentPaused(tabId, paused))
}

// Taking over pauses agents on the tab first, so none of their steps lands after you start, and tells
// them you have control until you hand the tab back.
// Whatever you chose meanwhile wins: another take over, another tab, Home included, or Settings.
let takeOverGeneration = 0
function takeOverTab(tabId: string): void {
  const generation = ++takeOverGeneration
  const before = { tabId: activeTab.value?.id, settings: settingsOpen.value }
  void props.runAction(async () => {
    const paused = await setTabAgentPaused(tabId, true, { takeOver: true })
    if (!paused || generation !== takeOverGeneration || activeTab.value?.id !== before.tabId
      || (settingsOpen.value && !before.settings)) return
    settingsDialogController.close()
    await selectBrowserTab(tabId)
  })
}

function setFollowAgentActivity(follow: boolean): void {
  void props.runAction(() => setFollowAgentActivitySetting(follow))
}

function setShowAgentCursor(show: boolean): void {
  void props.runAction(() => setShowAgentCursorSetting(show))
}

function setPinAgentLiveStatus(pin: boolean): void {
  void props.runAction(() => setPinAgentLiveStatusSetting(pin))
}

// Main answers only the request still open with this id; an answer from an older card changes nothing.
function answerAttention(id: string, answer: 'resolved' | 'skipped' | 'dismissed'): void {
  void props.runAction(() => props.browser.answerUserAttention(id, answer))
}

/** Opens an agent card for the workspace in view; false when it has no agents. */
function openAgentCard(): boolean {
  return agentPresenceAvatars.value?.openCard() ?? false
}

const agentTakeOver = ref<{ takeOver: () => boolean; offerText: string; badge?: AgentTakeOverBadge } | null>(null)

/** Takes over from the agent working on the page you just touched; false when none is offered. */
function takeOverFromAgent(): boolean {
  return agentTakeOver.value?.takeOver() ?? false
}

// The strip's Answer shows the card even when it was open, since pressing Answer closes it.
function answerInAgentCard(): void {
  agentPresenceAvatars.value?.openCard({ reopen: true })
}

/** Goes to the agent that has waited for you longest, then to the next one; with the only one in view, opens its card. */
function showWaitingAgent(): void {
  const state = props.readState()
  const next = nextAttentionRequest(props.attentionRequests, state)
  if (!next || (next.inView && !settingsOpen.value)) {
    answerInAgentCard()
    return
  }
  const { tabId, workspaceId } = next.request
  const target = tabId ?? state.mcpTabGroups.find((group) => group.id === workspaceId)?.activeTabId
  if (target) selectTab(target)
  else if (workspaceId) props.actions.reviewDecisions(workspaceId)
}

const liveStripShown = computed(() => !activeIsHome.value && !settingsOpen.value && Boolean(activeTab.value?.mcpGroupId)
  && (settings.value.pinAgentLiveStatus || activeTab.value?.takenOverAt !== undefined
    || props.attentionRequests.some((request) => request.workspaceId === activeTab.value?.mcpGroupId)))
// Answering removes a strip that is not pinned, with the Hand back you pressed; the agent's avatar takes the focus.
watch(liveStripShown, async (shown) => {
  if (shown || !document.activeElement?.closest('.agent-live-strip')) return
  await nextTick()
  if (document.activeElement === document.body) agentPresenceAvatars.value?.focus()
})

// Unpinning removes the strip with its focused chevron; focus moves to the agent's avatar, or the
// address field, unless you have put it somewhere else meanwhile.
function unpinLiveStrip(): void {
  void props.runAction(async () => {
    await setPinAgentLiveStatusSetting(false)
    await nextTick()
    if (document.activeElement && document.activeElement !== document.body) return
    if (!agentPresenceAvatars.value?.focus()) document.querySelector<HTMLElement>('.toolbar .address-form input')?.focus({ preventScroll: true })
  })
}

const { active: fullPageActive, concealed: fullPageConcealed, fullScreen: tabFullScreen } = props.fullPage
// An agent card sits under its avatar, so the chrome stays in view while one is open. The avatars own that
// state: a toolbar that leaves and comes back starts with no card.
props.fullPage.holdWhile(() => agentPresenceAvatars.value?.cardOpen === true)
const chrome = ref<HTMLElement | null>(null)
// The view can start while you work in the chrome, as from the address field; it stays in view until you leave.
watch(fullPageActive, (active) => {
  if (active && chrome.value) props.fullPage.sync(chrome.value)
})
// The band names the page, or offers to take over from the agent working on it once you touch it; resting on
// the band shows the toolbar with the button.
const fullPageTitle = computed(() => agentTakeOver.value?.offerText
  || activeTab.value?.label || (activeTab.value ? tabTitleForDisplay(activeTab.value, t('tabSearch.newTabTitle')) : ''))

// The exit button leaves with the view, whether it is pressed or the view ends by shortcut, menu or palette
// while it has focus; focus moves to the active tab, or the address field, rather than out of the window.
watch(fullPageActive, (active) => {
  if (active || !document.activeElement?.closest('.full-page-exit-button')) return
  void nextTick(() => {
    if (document.activeElement && document.activeElement !== document.body) return
    const target = document.querySelector<HTMLElement>('[data-active-tab="true"]')
      ?? document.querySelector<HTMLElement>('.toolbar .address-form input')
    target?.focus()
  })
})

// With the rail collapsed when not in use, the pointer opens it over the page in main's own view; this rail stays
// folded, so the page keeps its place. What the person does there runs here, as a click in this rail would.
const topbar = ref<HTMLElement | null>(null)
const { state: mcpState, endpoint: mcpEndpoint, pauseBusy: mcpPauseBusy } = mcpStatusController
useChromeSidebarOverlay({
  api: window.hronautSidebarOverlay,
  agentPresenceApi: window.hronautAgentPresence,
  platform: window.hronautShell?.windowChrome.platform ?? 'linux',
  shell: props.shellController,
  fullPageActive,
  topbar,
  rail: () => ({
    locale: props.locale,
    state: props.readState(),
    settingsActive: settingsOpen.value,
    workspaceSwitcherOpen: props.workspaceSwitcherOpen === true,
    attentionRequests: props.attentionRequests,
    collapsedWorkspaceIds: browserTabsBar.value?.collapsedTabGroupIds ?? [],
    scrollTop: browserTabsBar.value?.tabListScrollTop?.() ?? 0,
    mcpActivityByTab: mcpActivityByTab.value,
    tabTooltip,
    describeEmulation: describeTabEmulation,
    footer: {
      commandPaletteOpen: commandPaletteOpen.value && !props.workspaceSwitcherOpen,
      downloadsOpen: downloadsOpen.value,
      historyOpen: historyOpen.value,
      settingsOpen: settingsOpen.value,
      downloads: toolbarDownloads.value,
      activeDownloads: activeDownloads.value,
      downloadButtonLabel: downloadButtonLabel.value,
      hasWebsiteTabs: hasWebsiteTabs.value,
      allTabsMuted: allTabsMuted.value,
      allInteractionLocked: allHumanInteractionLocked.value,
      allInteractionLockLabel: allInteractionLockLabel.value,
      interactionPending: isTogglePending('interaction'),
      audioPending: isTogglePending('audio'),
      followAgentActivity: settings.value.followAgentActivity,
      showUpdateStatus: showUpdateStatusPill.value,
      updateState: updateState.value,
      licenseReminderShown: licenseAskController.reminderShown.value,
      trialLeft: licenseAskController.trialLeft.value,
      mcpEndpoint: mcpEndpoint.value,
      mcpState: mcpState.value,
      mcpPauseBusy: mcpPauseBusy.value
    }
  }),
  commands: {
    runAction: (action) => props.runAction(action),
    tabs: () => props.readState().tabs,
    openHome: () => props.actions.openHome(),
    selectTab,
    closeTab,
    toggleTabMuted,
    stopWorkerCapture: (tabId) => browserTabsBar.value?.stopWorkerCapture?.(tabId),
    reorderTab,
    newTabInWorkspace: (workspaceId) => props.actions.newTabInWorkspace(workspaceId),
    toggleWorkspace: (workspaceId) => browserTabsBar.value?.toggleTabGroup?.(workspaceId),
    openNewWorkspaceEditor: () => props.actions.openNewWorkspaceEditor(),
    toggleWorkspaceSwitcher: () => props.actions.toggleWorkspaceSwitcher(),
    stayHere: () => setFollowAgentActivity(false),
    toggleRailPinned: toggleVerticalTabRailPinned,
    scrollTabList: (top) => browserTabsBar.value?.scrollTabListTo?.(top),
    closeRail: () => setVerticalTabRailRevealed(false),
    footer: {
      'command-palette': () => props.actions.toggleCommandPalette(),
      'tab-search': () => props.actions.openHomeTabs(),
      downloads: toggleDownloads,
      history: toggleVisitHistory,
      'all-tabs-muted': toggleAllTabsMuted,
      'all-interaction': toggleAllHumanInteraction,
      'follow-agent-activity': toggleFollowAgentActivity,
      'update-settings': openUpdateSettings,
      'license-settings': () => props.actions.openLicenseSettings(),
      settings: toggleSettings,
      'waiting-agent': showWaitingAgent,
      'mcp-pause': () => mcpStatusController.togglePaused()
    },
    openMcpSummary: () => { mcpStatusController.summaryOpen.value = true },
    refuseOverlay: props.shellController.refuseVerticalTabRailOverlay
  }
})

/** The tabs selected together in the tab strip while there are several, else none. */
function selectedTabs(): string[] {
  return browserTabsBar.value?.selectedTabs?.() ?? []
}

/**
 * The workspaces folded in the tab strip or not listed in the rail, such as one hidden from the sidebar or folded into
 * its "All N workspaces" row, which the tab keys pass over: Ctrl+Tab and Ctrl+1 to 9 follow the tabs on screen.
 */
function foldedWorkspaceIds(): ReadonlySet<string> | undefined {
  return browserTabsBar.value?.passedOverWorkspaceIds
}

// Main hands the view past a folded workspace's tabs when a tab closes or sleeps, as the tab keys pass over them. Only
// the main window says which: a detached panel's window keeps its own copy of the folds, read once as it opened.
const inMainWindow = resolveDetachedPanelId(window.location.search) === null
watch(() => inMainWindow && props.hydrated && [...(foldedWorkspaceIds() ?? [])].sort().join('|'), (folded) => {
  if (folded === false) return
  void props.browser.setFoldedWorkspaces?.([...(foldedWorkspaceIds() ?? [])])
    ?.catch((error: unknown) => { console.warn('[shell] Could not tell main which workspaces are folded:', error) })
}, { immediate: true })

defineExpose({ expandTabGroup, expandTabGroupForTab, openAgentCard, takeOverFromAgent, selectedTabs, foldedWorkspaceIds })
</script>

<template>
  <!-- The chrome the full-page view hides. This wrapper has no box of its own, so the bars keep their layout,
       while the pointer anywhere on them, or focus inside them, still counts as on the chrome. -->
  <div
    ref="chrome"
    class="browser-chrome"
    @mouseover="fullPage.reveal"
    @mouseleave="fullPage.conceal"
    @focusin="fullPage.reveal"
    @focusout="fullPage.focusOut"
  >
    <!-- The window's top edge, and with the rail its left edge, stand in for the hidden bars. -->
    <div v-if="fullPageConcealed" class="full-page-edge" data-testid="full-page-edge" aria-hidden="true">
      <span class="full-page-edge-title">{{ fullPageTitle }}</span>
    </div>
    <div v-if="fullPageConcealed && tabOrientation === 'vertical'" class="full-page-side-edge" aria-hidden="true" />
    <ShellTitleBarSurface
      v-if="customTitleBar && tabOrientation === 'vertical'"
      kind="rail"
      :draggable="customTitleBar"
    />
    <ShellTitleBarSurface
      v-if="customTitleBar && (activeIsHome || settingsOpen) && tabOrientation === 'vertical'"
      :kind="settingsOpen ? 'settings' : 'home'"
      :draggable="customTitleBar"
    />
    <div
      ref="topbar"
      class="topbar"
      :class="{
        'rail-collapsing': verticalTabRailCollapsing,
        'rail-collapsed': tabOrientation === 'vertical' && verticalTabRailCollapsed,
        'compact-vertical-tab-rail': compactVerticalTabRail
      }"
      :data-titlebar-drag-surface="customTitleBar && tabOrientation === 'horizontal' ? '' : undefined"
      @mouseenter="revealVerticalTabRail"
      @mouseleave="concealVerticalTabRail"
      @focusin="revealVerticalTabRail"
      @focusout="handleVerticalTabRailFocusOut"
    >
      <BrowserTabsBar
        ref="browserTabsBar"
        :read-state="readState"
        :settings-active="settingsOpen"
        :attention-requests="attentionRequests"
        :workspace-switcher-open="workspaceSwitcherOpen"
        :hydrated="hydrated"
        :orientation="tabOrientation"
        :rail-pinned="verticalTabRailPinned"
        :rail-revealed="verticalTabRailRevealed || verticalTabRailCollapsing"
        :inert="verticalTabRailCollapsing"
        :force-rail-collapsed="tabOrientation === 'vertical' && verticalTabRailCollapsed"
        :read-mcp-activity="readMcpActivity"
        :format-number="formatNumber"
        :tab-tooltip="tabTooltip"
        :describe-emulation="describeTabEmulation"
        link-drops
        tab-selection
        @open-home="runAction(actions.openHome)"
        @stay-here="setFollowAgentActivity(false)"
        @show-workspace-context-menu="runAction(() => showWorkspaceContextMenu($event))"
        @new-tab="runAction(() => actions.newTabInWorkspace($event))"
        @create-workspace="runAction(actions.openNewWorkspaceEditor)"
        @select-tab="selectTab"
        @show-tab-context-menu="(tabId: string, selectedTabIds?: string[]) => runAction(() => browser.showTabContextMenu(tabId, selectedTabIds))"
        @reorder-tab="runAction(() => reorderTab($event))"
        @drop-link="dropLink"
        @toggle-tab-muted="runAction(() => toggleTabMuted($event))"
        @close-tab="runAction(() => closeTab($event))"
        @toggle-rail-pinned="toggleVerticalTabRailPinned"
        @switch-workspace="runAction(actions.toggleWorkspaceSwitcher)"
      />
      <AppTopbarActions
        :inert="verticalTabRailCollapsing"
        :command-palette-open="commandPaletteOpen && !workspaceSwitcherOpen"
        :downloads-open="downloadsOpen"
        :history-open="historyOpen"
        :settings-open="settingsOpen"
        :downloads="toolbarDownloads"
        :active-downloads="activeDownloads"
        :download-button-label="downloadButtonLabel"
        :has-website-tabs="hasWebsiteTabs"
        :all-tabs-muted="allTabsMuted"
        :all-interaction-locked="allHumanInteractionLocked"
        :all-interaction-lock-label="allInteractionLockLabel"
        :interaction-pending="isTogglePending('interaction')"
        :audio-pending="isTogglePending('audio')"
        :follow-agent-activity="settings.followAgentActivity"
        :show-update-status="showUpdateStatusPill"
        :license-reminder-shown="licenseAskController.reminderShown.value"
        :trial-left="licenseAskController.trialLeft.value"
        :update-state="updateState"
        :mcp-status-controller="mcpStatusController"
        @toggle-command-palette="runAction(actions.toggleCommandPalette)"
        @open-home-tabs="runAction(actions.openHomeTabs)"
        @toggle-downloads="runAction(toggleDownloads)"
        @toggle-history="runAction(toggleVisitHistory)"
        @toggle-all-tabs-muted="runAction(toggleAllTabsMuted)"
        @toggle-all-interaction="runAction(toggleAllHumanInteraction)"
        @toggle-follow-agent-activity="runAction(toggleFollowAgentActivity)"
        @open-update-settings="runAction(openUpdateSettings)"
        @open-license-settings="runAction(actions.openLicenseSettings)"
        @toggle-settings="runAction(toggleSettings)"
        @show-waiting-agent="showWaitingAgent"
      />
      <PanelResizeHandle
        v-if="tabOrientation === 'vertical' && !verticalTabRailCollapsed && !verticalTabRailCollapsing"
        class="tab-rail-resize-handle"
        dock="left"
        :active="tabRailResize.resizing.value"
        :minimum="tabRailResize.minimum.value"
        :maximum="tabRailResize.maximum.value"
        :value="tabRailResize.width.value"
        :label="t('shell.tabs.resizeRail')"
        :title="t('shell.tabs.resizeRailHelp')"
        @pointerdown="tabRailResize.startResize"
        @keydown="tabRailResize.resizeWithKeyboard"
        @reset="tabRailResize.resetSize"
      />
    </div>
    <div
      v-if="!activeIsHome && !settingsOpen"
      class="toolbar"
      :data-titlebar-drag-surface="customTitleBar && tabOrientation === 'vertical' ? '' : undefined"
    >
      <BrowserNavigationControls
        :active-tab="activeTab"
        :zoom-open="zoomOpen"
        :bookmarks-open="bookmarksOpen"
        :current-bookmark="Boolean(currentBookmark)"
        :format-percent="formatPercent"
        :list-history="listHistory"
        @back="runAction(() => syncState(browser.back()))"
        @forward="runAction(() => syncState(browser.forward()))"
        @reload="runAction(() => syncState(browser.reload()))"
        @reload-ignoring-cache="runAction(() => syncState(browser.reloadIgnoringCache()))"
        @open-in-new-tab="(target, active) => runAction(() => openNavigationInNewTab(target, active))"
        @stop="runAction(() => syncState(browser.stop()))"
        @find="runAction(actions.openFind)"
        @toggle-zoom="runAction(actions.toggleZoom)"
        @toggle-bookmarks="runAction(toggleBookmarks)"
      >
        <BrowserAddressBar
          v-model:site-controls-open="siteControlsOpen"
          v-model:panel-dock="panelDock"
          :active-tab="activeTab"
          :address-controller="addressController"
          :active-tab-presentation="activeTabPresentationController"
          :emulation-controller="emulationController"
          :page-tools-presentation="pageToolsPresentationController"
          :site-data-controller="siteDataController"
          :site-permissions-controller="sitePermissionsController"
          :locale="locale"
          :format-number="formatNumber"
          :run-action="runAction"
          :actions="addressBarActions"
          :keeps-separate-panel-open="keepsSeparatePanelOpen"
        />
        <AgentPresenceAvatars
          ref="agentPresenceAvatars"
          :workspace-id="activeTab?.mcpGroupId"
          :workspace-name="activeWorkspaceName"
          :active-tab-id="activeTab?.id"
          :attention-requests="attentionRequests"
          :browser="browser"
          :tabs="agentTabs"
          :follow="settings.followAgentActivity"
          :show-cursor="settings.showAgentCursor"
          :pin-live-status="settings.pinAgentLiveStatus"
          :all-steps="actions.showAgentSteps !== undefined"
          :agent-control-locked="agentControlLocked"
          :take-over-badge="agentTakeOver?.badge"
          @select="selectTab"
          @set-paused="setAgentPaused"
          @take-over="takeOverTab"
          @set-follow="setFollowAgentActivity"
          @set-show-cursor="setShowAgentCursor"
          @set-pin-live-status="setPinAgentLiveStatus"
          @answer-attention="answerAttention"
          @review-decision="actions.reviewDecisions"
          @show-steps="(clientKey, workspaceId) => actions.showAgentSteps?.(clientKey, workspaceId)"
        />
        <template #leading>
          <AgentTakeOverPrompt
            ref="agentTakeOver"
            :workspace-id="activeTab?.mcpGroupId"
            :active-tab-id="activeTab?.id"
            :tabs="agentTabs"
            :agent-control-locked="agentControlLocked"
            @take-over="takeOverTab"
          />
        </template>
        <template #commands>
          <BrowserPageActions
            v-model:split-menu-open="splitMenuOpen"
            :read-state="readState"
            :active-tab="activeTab"
            :browser="browser"
            :accept-state="syncState"
            :close-other-menus="actions.prepareSplitViewMenu"
            :effective-human-interaction-locked="effectiveHumanInteractionLocked"
            :tab-human-interaction-locked="tabHumanInteractionLocked"
            :tab-interaction-lock-label="tabInteractionLockLabel"
            :interaction-pending="isTogglePending('interaction')"
            :audio-pending="isTogglePending('audio')"
            :agent-pending="isTogglePending(`agents:${activeTab?.id}`)"
            :lifecycle-pending="isTogglePending(`lifecycle:${activeTab?.id}`)"
            :area-capture-state="areaCaptureState"
            :area-capture-label="areaCaptureLabel"
            :element-picker-state="elementPickerState"
            :element-picker-title="elementPickerTitle"
            :element-picker-label="elementPickerLabel"
            :page-tools-open="pageToolsOpen"
            @toggle-tab-interaction="runAction(toggleTabHumanInteraction)"
            @toggle-page-lifecycle="runAction(() => togglePageLifecycle($event))"
            @toggle-tab-agent-paused="runAction(() => toggleTabAgentPaused($event))"
            @toggle-tab-muted="runAction(() => toggleTabMuted($event))"
            @toggle-area-capture="runAction(toggleAreaCapture)"
            @toggle-element-picker="runAction(() => toggleElementPicker('context'))"
            @toggle-page-tools="actions.togglePageTools"
            @split-error="actions.handleSplitViewError"
          />
          <UiButton
            v-if="fullPageActive && !tabFullScreen"
            appearance="application"
            class="icon-button full-page-exit-button"
            type="button"
            v-tooltip="t('shell.fullPage.exit')"
            :aria-label="t('shell.fullPage.exit')"
            aria-keyshortcuts="Control+Shift+F Meta+Shift+F"
            @click="fullPage.toggle()"
          ><IconFullscreenExit aria-hidden="true" /></UiButton>
          <UiButton
            v-else
            appearance="application"
            class="icon-button full-screen-button"
            type="button"
            v-tooltip="t(tabFullScreen ? 'shell.fullPage.exitFullScreen' : 'shell.fullPage.fullScreen')"
            :aria-label="t(tabFullScreen ? 'shell.fullPage.exitFullScreen' : 'shell.fullPage.fullScreen')"
            @click="fullPage.toggleFullScreen()"
          ><component :is="tabFullScreen ? IconFullscreenExit : IconFullscreen" aria-hidden="true" /></UiButton>
        </template>
      </BrowserNavigationControls>
    </div>
    <!-- Pinned, it holds its place on every page of a workspace, so pages do not move as agents come and go.
         Not pinned, it comes only while an agent of the workspace in view waits for you or you have its tab. -->
    <AgentLiveStrip
      v-if="liveStripShown && activeTab?.mcpGroupId"
      :pinned="settings.pinAgentLiveStatus"
      :workspace-id="activeTab.mcpGroupId"
      :active-tab-id="activeTab.id"
      :attention-requests="attentionRequests"
      :tabs="agentTabs"
      :agent-control-locked="agentControlLocked"
      @set-paused="setAgentPaused"
      @take-over="takeOverTab"
      @hand-back="answerAttention($event, 'resolved')"
      @hand-back-tab="setAgentPaused($event, false)"
      @open-card="answerInAgentCard"
      @unpin="unpinLiveStrip"
    />
  </div>
</template>
