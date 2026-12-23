import type { IpcMainInvokeEvent } from 'electron'
import type { SenderCheck, TypedIpcMain } from './typed-ipc.js'
import type { Browser } from './browser/browser.js'
import type { McpHttpServer } from './mcp/server.js'
import { LocalizedError } from './localized-error.js'
import { tabAgentPauseOptions, type TakeOverOffers } from './agents/take-over-offers.js'
import type { DroppedLinkTarget, NewTabOptions } from '../shared/types.js'
import { showTabContextMenu } from './browser/context-menus/tab-context-menu.js'
import { openDroppedLink } from './browser/dropped-links/dropped-links.js'
import { setAllHumanInteractionLocked, setTabHumanInteractionLocked } from './browser/interaction-lock/interaction-lock.js'
import { reorderTab, reorderTabs, setTabPinned } from './browser/tab-arrangement/tab-arrangement.js'
import { setAllTabsMuted, setTabMuted } from './browser/tab-muting/tab-muting.js'
import { sleepInactiveTabs } from './browser/tab-sleep/memory-saver.js'
import { setTabSleeping } from './browser/tab-sleep/tab-sleep.js'
import { setTabPageLifecycle } from './browser/page-lifecycle/page-lifecycle.js'
import { openSplitViewAndWait, updateSplitView, closeSplitView } from './browser/split-view/split-view.js'
import { browserState } from './browser/browser-state/browser-state.js'
import { closeTabsForPerson } from './browser/tab-close/close-tabs-for-person.js'
import { saveTabLabel } from './browser/tab-labels/tab-labels.js'
import { openHome, openHomeTabs } from './browser/home-tabs/home-tabs.js'
import { newTab } from './browser/new-tabs/open-new-tab.js'
import { reopenClosedTab } from './browser/tab-reopening/tab-reopening.js'
import { selectTabForPerson } from './browser/tab-selection/person-tab-switch.js'
import { focusActivePage } from './browser/trusted-chrome-focus/trusted-chrome-focus.js'
import { TABS_IPC } from '../shared/ipc/tabs.js'

interface TabsIpcHost {
  assertTrustedSender: SenderCheck
  /** Admits only the main window's shell document, not a detached panel window. */
  assertMainShellSender: SenderCheck
  /**
   * Registers a handler that is refused while saved workspaces are still initializing or failed to start;
   * the state read is admitted and waits in `runWorkspaceRead` instead.
   */
  handleBrowserIpc: TypedIpcMain['handle']
  /** Checks the sender, then reads once saved workspaces are initialized, dropping the read if its sender navigates away. */
  runWorkspaceRead<T>(event: IpcMainInvokeEvent, assertSender: SenderCheck, read: () => T): Promise<T>
  tabs(): Browser
  mcpServer(): Pick<McpHttpServer, 'setTabAgentPaused'> | null
  takeOvers(): Pick<TakeOverOffers, 'paused'>
}

/** Where the shell says a link was dropped: on a tab, before or after one, or on a workspace's New tab button. */
function droppedLinkTarget(value: unknown): DroppedLinkTarget {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError('Invalid dropped link target')
  const { tabId, placement, workspaceId } = value as Record<string, unknown>
  if (tabId !== undefined) {
    if (typeof tabId !== 'string' || (placement !== 'onto' && placement !== 'before' && placement !== 'after') || workspaceId !== undefined) {
      throw new TypeError('Invalid dropped link target')
    }
    return { tabId, placement }
  }
  if (placement !== undefined || (workspaceId !== undefined && typeof workspaceId !== 'string')) throw new TypeError('Invalid dropped link target')
  return workspaceId === undefined ? {} : { workspaceId }
}

/** The most tabs one request can name: far more than a person selects, and few enough to check at once. */
const MAX_SELECTED_TABS = 10_000

/** The ids of the tabs selected in the strip or rail, as a request names them. */
function selectedTabIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SELECTED_TABS || value.some((tabId) => typeof tabId !== 'string')) {
    throw new TypeError('Invalid selected tabs')
  }
  return [...value as string[]]
}

/** The shell's options for a new tab, each of the type newTab reads; newTab checks the address, workspace and font size itself. */
function newTabOptions(value: unknown): NewTabOptions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError('Invalid new tab options')
  const { url, active, mcpGroupId, besideTabId, focus, zoomIsolated, defaultFontSize, loadsInTurn } = value as Record<string, unknown>
  if (
    (url !== undefined && typeof url !== 'string')
    || (mcpGroupId !== undefined && typeof mcpGroupId !== 'string')
    || (besideTabId !== undefined && typeof besideTabId !== 'string')
    || (defaultFontSize !== undefined && typeof defaultFontSize !== 'number')
    || (active !== undefined && typeof active !== 'boolean')
    || (focus !== undefined && typeof focus !== 'boolean')
    || (zoomIsolated !== undefined && typeof zoomIsolated !== 'boolean')
    || (loadsInTurn !== undefined && typeof loadsInTurn !== 'boolean')
  ) {
    throw new TypeError('Invalid new tab options')
  }
  return value as NewTabOptions
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerTabsIpc(host: TabsIpcHost): void {
  host.handleBrowserIpc(TABS_IPC.getState, host.assertTrustedSender, async (event) => {
    return host.runWorkspaceRead(event, host.assertTrustedSender, () => browserState(host.tabs()))
  })
  host.handleBrowserIpc(TABS_IPC.openHome, host.assertTrustedSender, () => { return openHome(host.tabs()) })
  host.handleBrowserIpc(TABS_IPC.openHomeTabs, host.assertTrustedSender, () => { return openHomeTabs(host.tabs()) })
  host.handleBrowserIpc(TABS_IPC.newTab, host.assertTrustedSender, (_event, options) => { return newTab(host.tabs(), newTabOptions(options)) })
  host.handleBrowserIpc(TABS_IPC.reopenClosedTab, host.assertTrustedSender, (_event, closedTabId: unknown) => {
    if (closedTabId !== undefined && typeof closedTabId !== 'string') throw new TypeError('Invalid closed tab ID')
    return reopenClosedTab(host.tabs(), closedTabId)
  })
  host.handleBrowserIpc(TABS_IPC.selectTab, host.assertTrustedSender, (_event, tabId: unknown) => {
    if (typeof tabId !== 'string') throw new TypeError('Invalid tab ID')
    return selectTabForPerson(host.tabs(), tabId)
  })
  host.handleBrowserIpc(TABS_IPC.closeTab, host.assertTrustedSender, (_event, tabId: unknown) => {
    if (typeof tabId !== 'string') throw new TypeError('Invalid tab ID')
    return closeTabsForPerson(host.tabs(), [tabId])
  })
  host.handleBrowserIpc(TABS_IPC.closeTabs, host.assertTrustedSender, (_event, tabIds: unknown) => {
    return closeTabsForPerson(host.tabs(), selectedTabIds(tabIds))
  })
  host.handleBrowserIpc(TABS_IPC.openSplitView, host.assertTrustedSender, (_event, tabId: unknown) => {
    if (typeof tabId !== 'string') throw new TypeError('Invalid split-view tab ID')
    return openSplitViewAndWait(host.tabs(), tabId)
  })
  host.handleBrowserIpc(TABS_IPC.updateSplitView, host.assertTrustedSender, (_event, updates: unknown) => {
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) throw new TypeError('Invalid split-view update')
    const candidate = updates as Record<string, unknown>
    if (candidate.orientation !== undefined && candidate.orientation !== 'vertical' && candidate.orientation !== 'horizontal') {
      throw new TypeError('Invalid split-view orientation')
    }
    if (candidate.ratio !== undefined && (typeof candidate.ratio !== 'number' || !Number.isFinite(candidate.ratio))) {
      throw new TypeError('Invalid split-view ratio')
    }
    if (candidate.swap !== undefined && typeof candidate.swap !== 'boolean') throw new TypeError('Invalid split-view swap flag')
    return updateSplitView(host.tabs(), {
      ...(candidate.orientation === 'vertical' || candidate.orientation === 'horizontal' ? { orientation: candidate.orientation } : {}),
      ...(typeof candidate.ratio === 'number' ? { ratio: candidate.ratio } : {}),
      ...(candidate.swap === true ? { swap: true } : {})
    })
  })
  host.handleBrowserIpc(TABS_IPC.closeSplitView, host.assertTrustedSender, () => {
    return closeSplitView(host.tabs())
  })
  host.handleBrowserIpc(TABS_IPC.setTabLabel, host.assertMainShellSender, (_event, tabId: unknown, label: unknown) => {
    if (typeof tabId !== 'string' || typeof label !== 'string') throw new TypeError('Invalid tab label')
    return saveTabLabel(host.tabs(), tabId, label)
  })
  host.handleBrowserIpc(TABS_IPC.setTabPinned, host.assertTrustedSender, (_event, tabId: unknown, pinned: unknown) => {
    if (typeof tabId !== 'string' || typeof pinned !== 'boolean') throw new TypeError('Invalid pinned tab state')
    return setTabPinned(host.tabs(), tabId, pinned)
  })
  host.handleBrowserIpc(TABS_IPC.setTabSleeping, host.assertTrustedSender, (_event, tabId: unknown, sleeping: unknown) => {
    if (typeof tabId !== 'string' || typeof sleeping !== 'boolean') throw new TypeError('Invalid tab sleeping state')
    return setTabSleeping(host.tabs(), tabId, sleeping)
  })
  host.handleBrowserIpc(TABS_IPC.setTabAgentPaused, host.assertTrustedSender, (_event, tabId: unknown, paused: unknown, options: unknown) => {
    if (typeof tabId !== 'string' || typeof paused !== 'boolean') throw new TypeError('Invalid tab agent pause state')
    const pauseOptions = tabAgentPauseOptions(options)
    if (!host.mcpServer()) throw new LocalizedError('appErrors.agentPause.serviceUnavailable')
    const state = host.mcpServer()!.setTabAgentPaused(tabId, paused, pauseOptions)
    if (paused) host.takeOvers().paused(tabId)
    return state
  })
  host.handleBrowserIpc(TABS_IPC.setTabPageLifecycle, host.assertTrustedSender, (_event, tabId: unknown, state: unknown) => {
    if (typeof tabId !== 'string' || (state !== 'active' && state !== 'frozen')) throw new TypeError('Invalid tab page lifecycle state')
    return setTabPageLifecycle(host.tabs(), tabId, state)
  })
  host.handleBrowserIpc(TABS_IPC.sleepInactiveTabs, host.assertTrustedSender, () => {
    return sleepInactiveTabs(host.tabs())
  })
  host.handleBrowserIpc(TABS_IPC.reorderTab, host.assertTrustedSender, (_event, tabId: unknown, targetTabId: unknown, placement: unknown) => {
    if (
      typeof tabId !== 'string'
      || typeof targetTabId !== 'string'
      || (placement !== 'before' && placement !== 'after')
    ) throw new TypeError('Invalid tab reorder request')
    return reorderTab(host.tabs(), tabId, targetTabId, placement)
  })
  host.handleBrowserIpc(TABS_IPC.reorderTabs, host.assertTrustedSender, (_event, tabIds: unknown, targetTabId: unknown, placement: unknown) => {
    if (typeof targetTabId !== 'string' || (placement !== 'before' && placement !== 'after')) throw new TypeError('Invalid tab reorder request')
    return reorderTabs(host.tabs(), selectedTabIds(tabIds), targetTabId, placement)
  })
  host.handleBrowserIpc(TABS_IPC.dropLink, host.assertTrustedSender, (_event, text: unknown, target: unknown) => {
    if (typeof text !== 'string') throw new TypeError('Invalid dropped link')
    return openDroppedLink(host.tabs(), text, droppedLinkTarget(target))
  })
  host.handleBrowserIpc(TABS_IPC.focusActivePage, host.assertTrustedSender, (event) => {
    focusActivePage(host.tabs(), event.sender)
  })
  host.handleBrowserIpc(TABS_IPC.showTabContextMenu, host.assertTrustedSender, (_event, tabId: unknown, selected: unknown) => {
    if (typeof tabId !== 'string') throw new TypeError('Invalid tab ID')
    showTabContextMenu(host.tabs(), tabId, undefined, selected === undefined ? undefined : selectedTabIds(selected))
  })
  host.handleBrowserIpc(TABS_IPC.setTabMuted, host.assertTrustedSender, (_event, tabId: unknown, muted: unknown) => {
    if (typeof tabId !== 'string' || typeof muted !== 'boolean') throw new TypeError('Invalid tab audio state')
    return setTabMuted(host.tabs(), tabId, muted)
  })
  host.handleBrowserIpc(TABS_IPC.setAllTabsMuted, host.assertTrustedSender, (_event, muted: unknown) => {
    if (typeof muted !== 'boolean') throw new TypeError('Invalid global tab audio state')
    return setAllTabsMuted(host.tabs(), muted)
  })
  host.handleBrowserIpc(TABS_IPC.setTabHumanInteractionLocked, host.assertTrustedSender, (_event, tabId: unknown, locked: unknown) => {
    if (typeof tabId !== 'string' || typeof locked !== 'boolean') throw new TypeError('Invalid tab interaction lock')
    return setTabHumanInteractionLocked(host.tabs(), tabId, locked)
  })
  host.handleBrowserIpc(TABS_IPC.setAllHumanInteractionLocked, host.assertTrustedSender, (_event, locked: unknown) => {
    if (typeof locked !== 'boolean') throw new TypeError('Invalid global interaction lock')
    return setAllHumanInteractionLocked(host.tabs(), locked)
  })
}
