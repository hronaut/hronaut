import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { agentFollowOf } from '../src/main/browser/agent-follow/published-agent-follow.js'
import { followSuspensionOf } from '../src/main/browser/trusted-chrome-occlusion/trusted-chrome-occlusion.js'

// The person puts an agent's tab beside their own in split view to watch it, with Follow agents on, and works in
// their own pane. The agent's tab was already in view, yet each agent call on it (once the person paused for 3 s)
// made Follow switch the active pane to the agent's tab and move keyboard focus out of the person's page into the
// shell: the next keys the person typed went nowhere, and the toolbar, Ctrl/Cmd+L and Ctrl/Cmd+W acted on the
// agent's tab.

const focused: string[] = []
const electronFocus = vi.hoisted(() => ({ id: null as number | null }))

vi.mock('electron', () => {
  let nextWebContentsId = 100
  class WebContentsView {
    webContents: Record<string, unknown>
    constructor() {
      const id = nextWebContentsId++
      const events = new EventEmitter()
      this.webContents = {
        id,
        session: { partition: 'workspace' },
        isDestroyed: () => false,
        isDevToolsOpened: () => false,
        setAudioMuted() {},
        on: (name: string, listener: (...args: unknown[]) => void) => events.on(name, listener),
        once: (name: string, listener: (...args: unknown[]) => void) => events.once(name, listener),
        removeListener: (name: string, listener: (...args: unknown[]) => void) => events.removeListener(name, listener),
        off: (name: string, listener: (...args: unknown[]) => void) => events.off(name, listener),
        emit: (name: string) => events.emit(name),
        isFocused: () => electronFocus.id === id,
        isLoadingMainFrame: () => false,
        focus: () => { focused.push(String(id)); electronFocus.id = id },
        isLoading: () => false,
        getURL: () => '',
        loadURL: () => Promise.resolve(),
        navigationHistory: { restore: () => Promise.resolve() }
      }
    }
    setBackgroundColor(): void {}
    setBounds(): void {}
  }
  return {
    session: {}, webContents: { getFocusedWebContents: () => (electronFocus.id === null ? null : { id: electronFocus.id }) },
    WebContentsView, nativeImage: {}, shell: {}, app: { getPath: () => '/tmp' }, powerMonitor: { on: () => undefined }, Menu: {}
  }
})

// The prototype-built browser below stubs changed and getState; split view publishes through these.
vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  publishChange: (browser: { changed: (persist?: boolean) => void }, persist?: boolean) => browser.changed(persist),
  browserState: (browser: { getState: () => unknown }) => browser.getState()
}))

// The prototype-built browser below stubs roundPageCorners, with which a new tab's page gets the page card's corners.
vi.mock('../src/main/browser/window-layout/window-layout.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/window-layout/window-layout.js')>(),
  roundPageCorners: (browser: { roundPageCorners: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.roundPageCorners(...args)
}))

// It also stubs the workspace's navigation check and observation generation, the session hooks and the page events,
// which createTab runs through these.
vi.mock('../src/main/browser/workspace-navigation/workspace-navigation.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-navigation/workspace-navigation.js')>(),
  assertWorkspaceNavigationAllowed: (browser: { assertWorkspaceNavigationAllowed: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.assertWorkspaceNavigationAllowed(...args)
}))
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  workspaceObservationGeneration: (browser: { workspaceObservationGeneration: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.workspaceObservationGeneration(...args)
}))
vi.mock('../src/main/browser/session-hooks/session-hooks.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/session-hooks/session-hooks.js')>(),
  installSessionHooks: (browser: { installSessionHooks: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.installSessionHooks(...args)
}))
vi.mock('../src/main/browser/tab-events/attach-tab-events.js', () => ({
  attachTabEvents: (browser: { attachTabEvents: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.attachTabEvents(...args)
}))
const { Browser } = await import('../src/main/browser/browser.js')
const { McpActivityFollowController } = await import('../src/main/browser/mcp-activity-follow-controller.js')
const { selectTabPassively } = await import('../src/main/browser/agent-follow/passive-selection.js')
const { openSplitView } = await import('../src/main/browser/split-view/split-view.js')
const { pageFullscreenShown } = await import('../src/main/browser/page-fullscreen/page-fullscreen.js')

const PERSON = '01912345-6789-7abc-8def-0123456789ab'
const AGENT = '01912345-6789-7abc-8def-0123456789ac'

interface Tab { id: string; webContents: { id: number; isDestroyed(): boolean; emit(name: string): void; getURL(): string }; sleeping: boolean }
/** The manager's private state these cases set up and read. */
interface Manager {
  tabs: Map<string, Tab>
  activeTabId: string | null
  splitView: unknown
  tabSelectionGeneration: number
  window: { contentView: { addChildView: (view: { webContents: unknown }) => void } }
  browserContentOccluded: boolean
  mcpActivityFollower: InstanceType<typeof McpActivityFollowController>
  createTab(options: { url: string; mcpGroupId: string; active: boolean }): Promise<Tab>
  selectTab(tabId: string): unknown
  wakeTab(tabId: string): Promise<unknown>
}

function workspace(id: string, storageId: string) {
  return {
    id, name: id, description: '', color: 'blue' as const, createdAt: '', lastUsedAt: '', activeTabId: null, storageId,
    origins: [], navigationPolicy: { mode: 'unrestricted' as const, rules: [] }, navigationAudit: [], contextClass: 'standard' as const
  }
}

/** The real tab manager's tab creation, selection, split view and passive selection, with Electron's views faked. */
function browser(): Manager {
  const manager = Object.assign(Object.create(Browser.prototype), {
    destroyed: false, initialized: true, restoringLayout: false,
    options: { partition: 'persist:hronaut', followAgentActivity: true },
    window: {
      isDestroyed: () => false, isFocused: () => true, getContentBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      webContents: { isDestroyed: () => false, getZoomFactor: () => 1, focus: () => { focused.push('shell'); electronFocus.id = 1 } },
      contentView: { children: [], addChildView: vi.fn(), removeChildView: vi.fn() }
    },
    tabs: new Map(), closedTabs: [], detachedClosedTabs: new Set(), workspaceOperations: new Map(),
    webContentsToTab: new Map(), openedTabObservations: new Map(), activeTabId: null, splitView: null, restingSplitViews: [], splitViewGeneration: 0,
    splitDivider: { persistedRatio: (ratio: number) => ratio },
    tabSelectionGeneration: 0, toolbarHeight: 60, allTabsMuted: false,
    allHumanInteractionLocked: false, agentInputWebContents: new Map(),
    browserContentOccluded: false, mcpActivitiesByTab: new Map(),
    pageFullscreenTabs: new Set(),
    mcpTabGroups: new Map([[PERSON, workspace(PERSON, '8e3da8ea-cba4-41c2-9619-a6e04a493a44')], [AGENT, workspace(AGENT, '9e3da8ea-cba4-41c2-9619-a6e04a493a45')]]),
    assertWorkspaceNavigationAllowed: vi.fn(), workspaceNavigationAllowed: () => true, workspaceObservationGeneration: () => 0,
    roundPageCorners: vi.fn(), installSessionHooks: vi.fn(), attachTabEvents: vi.fn(), layout: vi.fn(), changed: vi.fn(),
    getState: () => ({}), text: (key: string) => key
  }) as Manager
  // Follow agents, wired as the manager's constructor wires it.
  manager.mcpActivityFollower = new McpActivityFollowController({
    isEnabled: () => agentFollowOf(manager as never).enabled,
    isOccluded: () => manager.browserContentOccluded || followSuspensionOf(manager as never).suspended || pageFullscreenShown(manager as never),
    getSelectionGeneration: () => manager.tabSelectionGeneration,
    tabExists: (tabId) => manager.tabs.get(tabId)?.webContents.isDestroyed() === false,
    canSelectWithoutWake: (tabId) => manager.tabs.get(tabId)?.sleeping === false,
    wakeTab: (tabId) => manager.wakeTab(tabId),
    selectTabPassively: (tabId) => selectTabPassively(manager as never, tabId),
    onError: (error) => { throw error }
  })
  return manager
}

/** The agent starts a call on its tab. */
function agentCall(manager: Manager, tabId: string): void {
  manager.mcpActivityFollower.accept(
    { activityId: `call-${tabId}`, tabId, phase: 'started', toolName: 'browser_click', occurredAt: Date.now() } as never,
    { id: 'agent-session', name: 'Claude' }
  )
}

describe('Follow agents with the person\'s split view', () => {
  it('leaves the person\'s active pane and keyboard focus alone when the agent works in the other pane', async () => {
    const manager = browser()
    const notes = await manager.createTab({ url: 'https://notes.example/draft', mcpGroupId: PERSON, active: false })
    const agentTab = await manager.createTab({ url: 'https://agent.example/run', mcpGroupId: AGENT, active: false })
    // The person shows the agent's tab beside their own notes and types in the notes.
    manager.selectTab(notes.id)
    openSplitView(manager as never, agentTab.id)
    const split = structuredClone(manager.splitView)
    expect(electronFocus.id).toBe(notes.webContents.id)
    focused.length = 0

    agentCall(manager, agentTab.id)

    expect({ splitView: manager.splitView, activeTabId: manager.activeTabId, focused, keyboardFocusIn: electronFocus.id })
      .toEqual({ splitView: split, activeTabId: notes.id, focused: [], keyboardFocusIn: notes.webContents.id })
  })

  it('still shows an agent\'s tab that is out of view, keeping keyboard focus out of the agent\'s page', async () => {
    const manager = browser()
    const notes = await manager.createTab({ url: 'https://notes.example/draft', mcpGroupId: PERSON, active: false })
    const reference = await manager.createTab({ url: 'https://notes.example/reference', mcpGroupId: PERSON, active: false })
    const agentTab = await manager.createTab({ url: 'https://agent.example/run', mcpGroupId: AGENT, active: false })
    manager.selectTab(notes.id)
    openSplitView(manager as never, reference.id)
    focused.length = 0

    agentCall(manager, agentTab.id)

    expect({ activeTabId: manager.activeTabId, focused, keyboardFocusIn: electronFocus.id })
      .toEqual({ activeTabId: agentTab.id, focused: ['shell'], keyboardFocusIn: 1 })
  })

  it('keeps keyboard focus out of the page paired with an agent\'s tab, which shows beside it again', async () => {
    const manager = browser()
    const notes = await manager.createTab({ url: 'https://notes.example/draft', mcpGroupId: PERSON, active: false })
    const agentTab = await manager.createTab({ url: 'https://agent.example/run', mcpGroupId: AGENT, active: false })
    const result = await manager.createTab({ url: 'https://agent.example/result', mcpGroupId: AGENT, active: false })
    // The agent's two tabs were in a split view, which the person put aside to go back to their notes.
    manager.selectTab(agentTab.id)
    openSplitView(manager as never, result.id)
    manager.selectTab(notes.id)
    focused.length = 0
    // Its page shows its document, and attaching its view gives it the keyboard a moment later, as Electron does on some
    // Linux compositors once the attachment settles.
    result.webContents.getURL = () => 'https://agent.example/result'
    manager.window.contentView.addChildView = (view) => {
      if (view.webContents !== result.webContents) return
      setImmediate(() => {
        electronFocus.id = result.webContents.id
        result.webContents.emit('focus')
      })
    }

    agentCall(manager, agentTab.id)
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setImmediate(resolve))

    expect({ splitView: manager.splitView, activeTabId: manager.activeTabId, keyboardFocusIn: electronFocus.id })
      .toEqual({ splitView: expect.objectContaining({ firstTabId: agentTab.id, secondTabId: result.id }), activeTabId: agentTab.id, keyboardFocusIn: 1 })
  })
})
