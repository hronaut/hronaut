import { describe, expect, it, vi } from 'vitest'
const viewBounds = vi.hoisted(() => [] as Array<{ x: number; y: number; width: number; height: number }>)
vi.mock('electron', () => {
  let nextWebContentsId = 100
  class WebContentsView {
    webContents = {
      id: nextWebContentsId++,
      session: {},
      isDestroyed: () => false,
      setAudioMuted: () => undefined,
      isLoading: () => false,
      getURL: () => '',
      loadURL: () => Promise.resolve(),
      navigationHistory: { restore: () => Promise.resolve() }
    }
    setBackgroundColor(): void {}
    setBounds(bounds: { x: number; y: number; width: number; height: number }): void { viewBounds.push(bounds) }
  }
  return { session: {}, WebContentsView, nativeImage: {}, shell: {}, app: { getPath: () => '/tmp' }, powerMonitor: { on: () => undefined } }
})
// The prototype-built browser below stubs getState, changed, focusTabOrTrustedChrome, assertWorkspaceNavigationAllowed,
// workspaceNavigationAllowed, assertTabLabelAdmission and saveTabLabel, which opening or selecting an agent's tab or
// window publishes, focuses, checks the workspace's sites and saves its label through.
vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  publishChange: (browser: { changed: (persist?: boolean) => void }, persist?: boolean) => browser.changed(persist),
  browserState: (browser: { getState: () => unknown }) => browser.getState()
}))
vi.mock('../src/main/browser/trusted-chrome-focus/trusted-chrome-focus.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/trusted-chrome-focus/trusted-chrome-focus.js')>(),
  focusTabOrTrustedChrome: (browser: { focusTabOrTrustedChrome: (tab: unknown) => void }, tab: unknown) => browser.focusTabOrTrustedChrome(tab)
}))
vi.mock('../src/main/browser/workspace-navigation/workspace-navigation.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-navigation/workspace-navigation.js')>(),
  assertWorkspaceNavigationAllowed: (browser: { assertWorkspaceNavigationAllowed: (...args: unknown[]) => void }, ...args: unknown[]) => (
    browser.assertWorkspaceNavigationAllowed(...args)
  ),
  workspaceNavigationAllowed: (browser: { workspaceNavigationAllowed: (...args: unknown[]) => boolean }, ...args: unknown[]) => (
    browser.workspaceNavigationAllowed(...args)
  )
}))
vi.mock('../src/main/browser/tab-labels/tab-labels.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/tab-labels/tab-labels.js')>(),
  assertTabLabelAdmission: (browser: { assertTabLabelAdmission: () => void }) => browser.assertTabLabelAdmission(),
  saveTabLabel: (browser: { saveTabLabel: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.saveTabLabel(...args)
}))
import type { WebContents } from 'electron'
// The prototype-built browser below stubs roundPageCorners, with which a new tab's page gets the page card's corners.
vi.mock('../src/main/browser/window-layout/window-layout.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/window-layout/window-layout.js')>(),
  roundPageCorners: (browser: { roundPageCorners: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.roundPageCorners(...args)
}))
// It also stubs the workspace's observation generation, the session hooks and the page events, which createTab runs
// through these.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  workspaceObservationGeneration: (browser: { workspaceObservationGeneration: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.workspaceObservationGeneration(...args)
}))
vi.mock('../src/main/browser/session-hooks/session-hooks.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/session-hooks/session-hooks.js')>(),
  installSessionHooks: (browser: { installSessionHooks: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.installSessionHooks(...args)
}))
// Every tab closes with a page that closes itself; these fake pages emit no events.
vi.mock('../src/main/browser/tab-events/page-close-events.js', () => ({ attachPageCloseEvents: () => undefined }))
vi.mock('../src/main/browser/tab-events/leave-site-question.js', () => ({ attachLeaveSiteQuestion: () => undefined }))
vi.mock('../src/main/browser/tab-events/attach-tab-events.js', () => ({
  attachTabEvents: (browser: { attachTabEvents: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.attachTabEvents(...args)
}))
import { Browser } from '../src/main/browser/browser.js'
import { contentAreaOf } from '../src/main/browser/window-layout/content-area.js'
import { McpActivityFollowController } from '../src/main/browser/mcp-activity-follow-controller.js'
import { attachWindowOpenHandler } from '../src/main/browser/tab-events/window-open-handler.js'
import { selectTabPassively } from '../src/main/browser/agent-follow/passive-selection.js'
import { handleMcpTabActivity } from '../src/main/browser/agent-follow/agent-follow.js'
import { newLabeledAgentTab } from '../src/main/browser/new-tabs/new-tabs.js'
import { newAgentTab } from '../src/main/browser/new-tabs/open-new-tab.js'
import { selectAgentTabAndWait } from '../src/main/browser/tab-selection/tab-selection.js'
import { pageFullscreenShown } from '../src/main/browser/page-fullscreen/page-fullscreen.js'
import { agentFollowOf } from '../src/main/browser/agent-follow/published-agent-follow.js'
import { followSuspensionOf } from '../src/main/browser/trusted-chrome-occlusion/trusted-chrome-occlusion.js'

/** The manager's private state these cases set up and read. */
interface ManagerInternals {
  activeTabId: string | null
  tabs: Map<string, { sleeping: boolean; webContents: { isDestroyed(): boolean } }>
  mcpTabGroups: Map<string, { activeTabId: string | null }>
  agentInputWebContents: Map<number, number>
  window: { isFocused(): boolean }
  tabSelectionGeneration: number
  browserContentOccluded: boolean
  mcpActivityFollower: McpActivityFollowController
  statePublication: { beforeTabActivity: ReturnType<typeof vi.fn> }
  focusTabOrTrustedChrome: ReturnType<typeof vi.fn>
  createTab: ReturnType<typeof vi.fn>
  wakeTab: (tabId: string) => Promise<unknown>
  assertTabLabelAdmission: () => void
  saveTabLabel: (tabId: string, value: string, validateAuthority?: () => void, onCommitted?: () => void) => Promise<{ state: unknown; status: 'saved' }>
}

function workspace(id: string, activeTabId: string | null = null) {
  return {
    id, name: id, description: '', color: 'blue', createdAt: '', lastUsedAt: '', activeTabId,
    storageId: `storage-${id}`, origins: [], navigationPolicy: { mode: 'open', rules: [] }, navigationAudit: [],
    contextClass: 'standard', deletionProtected: false
  }
}

/** The person watches a video in their workspace while an agent works in its own, with Follow agents on. */
function fixture(options: { pageFullscreen?: boolean; followAgentActivitySuspended?: boolean; browserContentOccluded?: boolean } = {}) {
  const video = {
    id: 'video', url: 'https://video.test/watch', mcpGroupId: 'Mine', sleeping: false, pinned: false, lastActiveAt: 0,
    pageFullscreen: options.pageFullscreen ?? false, view: { id: 'video-view' }, webContents: { id: 1, isDestroyed: () => false }
  }
  const agentTab = {
    id: 'agent-tab', url: 'https://agent.test/', mcpGroupId: 'Agent', sleeping: false, pinned: false, lastActiveAt: 0,
    view: { id: 'agent-view' }, webContents: { id: 2, isDestroyed: vi.fn(() => false) }
  }
  const agentOther = {
    id: 'agent-other', url: 'https://agent.test/other', mcpGroupId: 'Agent', sleeping: false, pinned: false, lastActiveAt: 0,
    view: { id: 'agent-other-view' }, webContents: { id: 3, isDestroyed: () => false }
  }
  const manager = Object.assign(Object.create(Browser.prototype), {
    destroyed: false,
    initialized: true,
    restoringLayout: false,
    options: { partition: 'persist:hronaut', followAgentActivity: true, getLocale: () => 'en-US' },
    window: {
      isDestroyed: () => false,
      isFocused: () => true,
      isVisible: () => true,
      isMinimized: () => false,
      getNormalBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      on: vi.fn(),
      getContentBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      webContents: { isDestroyed: () => false, getZoomFactor: () => 1 },
      contentView: { children: [video.view], addChildView: vi.fn(), removeChildView: vi.fn() }
    },
    tabs: new Map<string, unknown>([[video.id, video], [agentTab.id, agentTab], [agentOther.id, agentOther]]),
    mcpTabGroups: new Map([['Mine', workspace('Mine', video.id)], ['Agent', workspace('Agent', agentTab.id)]]),
    workspaceOperations: new Map(),
    webContentsToTab: new Map(),
    openedTabObservations: new Map(),
    agentInputWebContents: new Map(),
    mcpActivitiesByTab: new Map(),
    activeTabId: video.id,
    splitView: null, restingSplitViews: [],
    tabSelectionGeneration: 0,
    toolbarHeight: 60,
    allTabsMuted: false,
    browserContentOccluded: options.browserContentOccluded ?? false,
    assertWorkspaceNavigationAllowed: vi.fn(),
    workspaceNavigationAllowed: () => true,
    workspaceObservationGeneration: () => 0,
    roundPageCorners: vi.fn(),
    installSessionHooks: vi.fn(),
    attachTabEvents: vi.fn(),
    layout: vi.fn(),
    focusTabOrTrustedChrome: vi.fn(),
    wakeTab: vi.fn(async () => ({})),
    changed: vi.fn(),
    statePublication: { beforeTabActivity: vi.fn() },
    getState: () => ({ activeTabId: internals.activeTabId })
  }) as Browser
  followSuspensionOf(manager).suspended = options.followAgentActivitySuspended ?? false
  contentAreaOf(manager).insets = { top: 0, right: 10, bottom: 10, left: 280 }
  const internals = manager as unknown as ManagerInternals
  return { manager, internals, agentTab }
}

/** Follow agents as the manager's constructor wires it, for the cases that drive an agent's call through it. */
function followAgents(internals: ManagerInternals): McpActivityFollowController {
  internals.mcpActivityFollower = new McpActivityFollowController({
    isEnabled: () => agentFollowOf(internals as never).enabled,
    isOccluded: () => internals.browserContentOccluded || followSuspensionOf(internals as never).suspended || pageFullscreenShown(internals as never),
    getSelectionGeneration: () => internals.tabSelectionGeneration,
    tabExists: (tabId) => internals.tabs.get(tabId)?.webContents.isDestroyed() === false,
    canSelectWithoutWake: (tabId) => internals.tabs.get(tabId)?.sleeping === false,
    wakeTab: (tabId) => internals.wakeTab(tabId),
    selectTabPassively: (tabId) => selectTabPassively(internals as never, tabId),
    onError: (error) => { throw error }
  })
  return internals.mcpActivityFollower
}

/** The id of the one tab opened since the snapshot of tab ids. */
function openedSince(internals: ManagerInternals, before: ReadonlySet<string>): string | undefined {
  return [...internals.tabs.keys()].find((id) => !before.has(id))
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((accept) => { resolve = accept })
  return { promise, resolve }
}

describe('a tab an agent opens or selects while Follow agents is on', () => {
  it('never takes the view itself, whatever Follow waits for, and becomes its workspace\'s active tab', async () => {
    // The agent's new or selected tab used to be shown at once, past every Follow safeguard. Opening and selecting
    // read none of them now: Follow shows the tab through the agent's call on it, which is where its waits apply.
    for (const options of [{}, { pageFullscreen: true }, { followAgentActivitySuspended: true }, { browserContentOccluded: true }]) {
      const { manager, internals } = fixture(options)
      const before = new Set(internals.tabs.keys())
      await newAgentTab(manager, { url: 'https://agent.test/new', mcpGroupId: 'Agent', focus: false })
      expect(internals.activeTabId).toBe('video')
      expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe(openedSince(internals, before))
      await selectAgentTabAndWait(manager, 'agent-tab')
      expect(internals.activeTabId).toBe('video')
      expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe('agent-tab')
      expect(internals.focusTabOrTrustedChrome).not.toHaveBeenCalled()
    }
  })

  it('opens a labeled tab without taking the view either', async () => {
    const { manager, internals } = fixture()
    internals.assertTabLabelAdmission = vi.fn()
    internals.saveTabLabel = vi.fn(async (_tabId: string, _value: string, _validate?: () => void, onCommitted?: () => void) => {
      onCommitted?.()
      return { state: {}, status: 'saved' as const }
    })
    const saved = await newLabeledAgentTab(manager, { url: 'https://agent.test/labeled', mcpGroupId: 'Agent', focus: false }, 'Checkout', () => undefined, () => undefined, () => undefined)
    expect(saved.labelPersistence).toBe('saved')
    expect(internals.activeTabId).toBe('video')
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe(saved.createdTabId)
  })

  it('still shows the agent\'s new tab through Follow agents with the agent\'s call on it when nothing waits', async () => {
    const { manager, internals } = fixture()
    const follower = followAgents(internals)
    // Passive selection keeps a focused window's keyboard focus in trusted chrome, which needs a real page.
    internals.window.isFocused = () => false
    const before = new Set(internals.tabs.keys())
    await newAgentTab(manager, { url: 'https://agent.test/new', mcpGroupId: 'Agent', focus: false })
    const opened = openedSince(internals, before)!
    expect(internals.activeTabId).toBe('video')
    handleMcpTabActivity(manager, { activityId: 'new-tab', tabId: opened, toolName: 'browser_new_tab', phase: 'started', occurredAt: Date.now() }, { id: 'agent', name: 'Agent' })
    expect(internals.activeTabId).toBe(opened)
    expect(internals.focusTabOrTrustedChrome).not.toHaveBeenCalled()
    // The shell gets a state that lists the new tab before it hears of the agent's call on it.
    expect(internals.statePublication.beforeTabActivity).toHaveBeenCalledWith(opened)
    follower.dispose()
  })

  it('names the agent\'s new tab as soon as it exists', async () => {
    const { manager, internals } = fixture()
    const before = new Set(internals.tabs.keys())
    const created: string[] = []
    const opening = newAgentTab(manager, { url: 'https://agent.test/named', mcpGroupId: 'Agent', focus: false }, (tabId) => { created.push(tabId) })
    expect(created).toEqual([openedSince(internals, before)])
    await opening
  })

  it('marks the agent\'s tab active in its workspace once it wakes', async () => {
    const { manager, internals } = fixture()
    const wake = deferred()
    internals.wakeTab = vi.fn(() => wake.promise)
    const selecting = selectAgentTabAndWait(manager, 'agent-other')
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe('agent-tab')
    wake.resolve()
    await selecting
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe('agent-other')
    expect(internals.activeTabId).toBe('video')
  })

  it('keeps the tab the person picks in that workspace while the agent\'s tab wakes', async () => {
    const { manager, internals } = fixture()
    const wake = deferred()
    internals.wakeTab = vi.fn(() => wake.promise)
    const selecting = selectAgentTabAndWait(manager, 'agent-tab')
    manager.selectTab('agent-other')
    wake.resolve()
    await selecting
    // The agent's selection used to land after the wake and replace the person's pick.
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe('agent-other')
    expect(internals.activeTabId).toBe('agent-other')
  })

  it('still makes the agent\'s tab active in its workspace when the person picks a tab in another workspace meanwhile', async () => {
    const { manager, internals } = fixture()
    internals.mcpTabGroups.get('Agent')!.activeTabId = null
    const wake = deferred()
    internals.wakeTab = vi.fn(() => wake.promise)
    const selecting = selectAgentTabAndWait(manager, 'agent-tab')
    manager.selectTab('video')
    wake.resolve()
    await selecting
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe('agent-tab')
    expect(internals.activeTabId).toBe('video')
  })

  it('reports a tab whose renderer ended while it woke', async () => {
    const { manager, internals, agentTab } = fixture()
    internals.mcpTabGroups.get('Agent')!.activeTabId = null
    const wake = deferred()
    internals.wakeTab = vi.fn(() => wake.promise)
    const selecting = selectAgentTabAndWait(manager, 'agent-tab')
    agentTab.webContents.isDestroyed.mockReturnValue(true)
    wake.resolve()
    await expect(selecting).rejects.toThrow('This tab renderer is no longer available')
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBeNull()
  })

  it('leaves the page the person watches in full screen in view when the agent selects one of its tabs', async () => {
    const { manager, internals } = fixture({ pageFullscreen: true })
    internals.mcpTabGroups.get('Agent')!.activeTabId = null
    await selectAgentTabAndWait(manager, 'agent-tab')
    expect(internals.activeTabId).toBe('video')
    expect(internals.focusTabOrTrustedChrome).not.toHaveBeenCalled()
    expect(internals.mcpTabGroups.get('Agent')?.activeTabId).toBe('agent-tab')
  })

  it('opens the window an agent\'s click asks for without showing it, unlike one the person opens', () => {
    const { manager, internals, agentTab } = fixture({ pageFullscreen: true })
    internals.createTab = vi.fn(async () => ({ id: 'popup' }))
    type Response = { createWindow(options: { webContents: WebContents }): WebContents }
    let openWindow!: (details: { url: string; disposition: string; referrer: { url: string; policy: string } }) => Response
    const webContents = { id: agentTab.webContents.id, setWindowOpenHandler: (handler: typeof openWindow) => { openWindow = handler } }
    attachWindowOpenHandler(internals as never, agentTab as never, webContents as unknown as WebContents)
    const details = { url: 'https://agent.test/child', disposition: 'foreground-tab', referrer: { url: '', policy: 'default' } }
    const guest = { isDestroyed: () => false } as unknown as WebContents

    internals.agentInputWebContents.set(agentTab.webContents.id, 1)
    openWindow(details).createWindow({ webContents: guest })
    expect(internals.createTab).toHaveBeenLastCalledWith(expect.objectContaining({ active: true, selectVisible: false }))
    internals.agentInputWebContents.clear()
    // The person opens one from the page they see; a page in a workspace they do not see no longer takes the view.
    internals.activeTabId = agentTab.id
    openWindow(details).createWindow({ webContents: guest })
    expect(internals.createTab).toHaveBeenLastCalledWith(expect.objectContaining({ active: true, selectVisible: true }))
    // While an agent's call runs on that page, a window the page opens is the agent's, even after the person's click
    // just before the call began.
    const follower = followAgents(internals)
    Object.assign(agentTab, { agentCallStartedAt: Number.NEGATIVE_INFINITY, lastHumanInteractionAt: performance.now() })
    handleMcpTabActivity(manager, { activityId: 'evaluate', tabId: agentTab.id, toolName: 'browser_evaluate', phase: 'started', occurredAt: Date.now() }, { id: 'agent', name: 'Agent' })
    openWindow(details).createWindow({ webContents: guest })
    expect(internals.createTab).toHaveBeenLastCalledWith(expect.objectContaining({ active: true, selectVisible: false }))
    follower.dispose()
  })
})

describe('a tab opened behind a page in full screen', () => {
  it('gets the page card\'s size, not the whole window the page in full screen fills', async () => {
    // A background tab used to be sized for the whole window, so its page and captures had a size it never shows at.
    const { manager } = fixture({ pageFullscreen: true })
    await newAgentTab(manager, { url: 'https://agent.test/background', mcpGroupId: 'Agent', active: false, focus: false })
    expect(viewBounds.at(-1)).toEqual({ x: 280, y: 60, width: 1150, height: 830 })
  })
})
