import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BrowserState } from '../src/shared/types.js'
import type { Browser } from '../src/main/browser/browser.js'
import { getMcpGroupState, mcpGroupTabState } from '../src/main/browser/workspace-scope/workspace-scope.js'
import { McpHttpServer } from '../src/main/mcp/server.js'
import { mcpWorkspaceState } from '../src/main/mcp/tool-results.js'

// The whole browser's state, as the browser would publish it.
const published = vi.hoisted(() => ({ state: undefined as unknown }))
vi.mock('../src/main/browser/browser-state/browser-state.js', () => ({ browserState: () => published.state, buildBrowserState: () => published.state }))
// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  beginWorkspaceContinuityAction: (browser: { beginWorkspaceContinuityAction: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.beginWorkspaceContinuityAction(...args),
  requireWorkspaceContinuityDispatch: (browser: { requireWorkspaceContinuityDispatch: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityDispatch(...args),
  suspendWorkspaceContinuity: (browser: { suspendWorkspaceContinuity: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.suspendWorkspaceContinuity(...args)
}))
vi.mock('../src/main/browser/workspace-scope/workspace-scope.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/main/browser/workspace-scope/workspace-scope.js')>()
  return {
    ...original,
    requireTabInMcpGroup: (browser: { requireTabInMcpGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireTabInMcpGroup(...args),
    tabBelongsToMcpGroup: (browser: { tabBelongsToMcpGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.tabBelongsToMcpGroup(...args),
    // The first tests read the real workspace state; the tool test gives the workspace's own state below.
    getMcpGroupState: vi.fn(original.getMcpGroupState),
    mcpGroupTabState: vi.fn(original.mcpGroupTabState)
  }
})
vi.mock('../src/main/browser/mcp-tab-groups/create-mcp-tab-group.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/mcp-tab-groups/create-mcp-tab-group.js')>(),
  createMcpTabGroup: (browser: { createMcpTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.createMcpTabGroup(...args)
}))
vi.mock('../src/main/browser/mcp-tab-groups/mcp-tab-groups.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/mcp-tab-groups/mcp-tab-groups.js')>(),
  listMcpTabGroups: (browser: { listMcpTabGroups: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.listMcpTabGroups(...args),
  requireMcpTabGroup: (browser: { requireMcpTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireMcpTabGroup(...args)
}))
// A fake browser that stubs no pause answers has no paused or taken-over tab.
vi.mock('../src/main/browser/agent-pause/agent-pause.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/agent-pause/agent-pause.js')>(),
  isTabAgentPaused: (browser: { isTabAgentPaused?: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.isTabAgentPaused?.(...args) ?? false,
  hasPausedAgentTab: (browser: { hasPausedAgentTab?: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.hasPausedAgentTab?.(...args) ?? false,
  isTabTakenOver: (browser: { isTabTakenOver?: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.isTabTakenOver?.(...args) ?? false
}))
vi.mock('../src/main/browser/page-navigation/page-navigation.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-navigation/page-navigation.js')>(),
  navigate: (browser: { navigate: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.navigate(...args),
  navigatePage: (browser: { navigate: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.navigate(...args)
}))

// Original failure: with Follow agents on, the browser state carries `agentFollow`, the tab in view and the
// name of the agent being followed. The workspace-scoped state that browser_status and every state-returning
// tool give an agent copied it unfiltered, so an agent in one workspace read another workspace's tab id and
// the other agent's name.
describe('workspace-scoped browser state', () => {
  const workspace = (id: string, name: string, activeTabId: string) => ({
    id, name, description: '', color: 'blue' as const, createdAt: '2026-10-20T00:00:00.000Z', lastUsedAt: '2026-10-20T00:00:00.000Z',
    activeTabId, contextClass: 'standard' as const, storageId: id, origins: [], navigationAudit: [],
    navigationPolicy: { mode: 'unrestricted' as const, rules: [] }
  })
  const workspaces = new Map([
    ['ws-mine', workspace('ws-mine', 'Mine', 'tab-mine')],
    ['ws-other', workspace('ws-other', 'Other client', 'tab-other')]
  ])
  const tabs = new Map([
    ['tab-mine', { id: 'tab-mine', mcpGroupId: 'ws-mine', discoveryTitle: { value: '' } }],
    ['tab-other', { id: 'tab-other', mcpGroupId: 'ws-other', discoveryTitle: { value: '' } }]
  ])
  const tabState = (id: string, mcpGroupId: string) => ({ id, mcpGroupId, url: `https://${id}.example/`, title: id }) as unknown as BrowserState['tabs'][number]
  const browser = (agentFollow: BrowserState['agentFollow'], more: Partial<BrowserState> = {}): Browser => {
    published.state = {
      tabs: [tabState('tab-mine', 'ws-mine'), tabState('tab-other', 'ws-other')],
      closedTabs: [], activeTabId: 'tab-other', allHumanInteractionLocked: false,
      mcpUrl: 'http://127.0.0.1:47812/mcp', profilePath: '/profile', mcpTabGroups: [], savedTabGroups: [],
      ...(agentFollow ? { agentFollow } : {}),
      ...more
    }
    return {
      tabs,
      mcpTabGroups: workspaces,
      requireMcpTabGroup: (id: string) => {
        const found = workspaces.get(id)
        if (!found) throw new Error('unknown workspace')
        return { ...found, tabCount: 1, storageOriginCount: 0 }
      }
    } as never
  }

  it('leaves out the followed agent and tab of another workspace', () => {
    const state = getMcpGroupState(browser({ tabId: 'tab-other', agentName: 'Other Agent' }), 'ws-mine')
    expect(state.tabs.map(tab => tab.id)).toEqual(['tab-mine'])
    expect(state.agentFollow).toBeUndefined()
    const published = JSON.stringify(mcpWorkspaceState(state))
    expect(published).not.toContain('tab-other')
    expect(published).not.toContain('Other Agent')
  })

  it('keeps following that shows a tab of the workspace itself', () => {
    const state = getMcpGroupState(browser({ tabId: 'tab-mine', agentName: 'Claude Code' }), 'ws-mine')
    expect(state.agentFollow).toEqual({ tabId: 'tab-mine', agentName: 'Claude Code' })
  })

  it('keeps only the split views put aside whose two tabs are the workspace\'s own', () => {
    const own = { firstTabId: 'tab-mine', secondTabId: 'tab-mine-beside', orientation: 'vertical' as const, ratio: 0.5 }
    const state = getMcpGroupState(browser(undefined, {
      tabs: [tabState('tab-mine', 'ws-mine'), tabState('tab-mine-beside', 'ws-mine'), tabState('tab-mine-paired', 'ws-mine'), tabState('tab-other', 'ws-other')],
      restingSplitViews: [own, { firstTabId: 'tab-mine-paired', secondTabId: 'tab-other', orientation: 'vertical', ratio: 0.5 }]
    }), 'ws-mine')
    expect(state.restingSplitViews).toEqual([own])
    expect(JSON.stringify(mcpWorkspaceState(state))).not.toContain('tab-other')
  })
})

// Tools such as browser_close_tab return the manager's global state, which the call path rescopes to the workspace.
// The rescoping kept every global field it did not replace, so another workspace's Follow and split view survived
// in the result even once the workspace's own state left them out. browser_navigate returns only its own tab.
describe('browser state returned by a workspace tool', () => {
  const workspaceId = '01912345-6789-7abc-8def-0123456789c1'
  const tabId = '01912345-6790-7abc-8def-0123456789d1'
  const otherTab = '01912345-6790-7abc-8def-0123456789d2'
  const otherSplitTab = '01912345-6790-7abc-8def-0123456789d3'
  const otherPairedTabs = ['01912345-6790-7abc-8def-0123456789d4', '01912345-6790-7abc-8def-0123456789d5'] as const
  let client: Client | undefined
  let server: McpHttpServer | undefined

  afterEach(async () => {
    await client?.close()
    await server?.stop()
    client = undefined
    server = undefined
    vi.mocked(getMcpGroupState).mockReset()
    vi.mocked(mcpGroupTabState).mockReset()
  })

  it('leaves out another workspace\'s Follow and split views from a state result, and a navigation names only its tab', async () => {
    const workspace = { id: workspaceId, name: 'Mine', agentAccess: true, contextClass: 'standard' as const, navigationPolicy: { mode: 'unrestricted', rules: [] } }
    const tab = (id: string, mcpGroupId: string) => ({ id, mcpGroupId, url: 'https://shop.example/', title: id, loading: false, sleeping: false })
    const tabs = [
      tab(tabId, workspaceId), tab(otherTab, 'other-workspace'), tab(otherSplitTab, 'other-workspace'),
      ...otherPairedTabs.map((id) => tab(id, 'other-workspace'))
    ]
    const global = () => ({
      tabs, closedTabs: [], activeTabId: otherTab, allHumanInteractionLocked: false, mcpUrl: '', profilePath: '/profile',
      mcpTabGroups: [workspace], savedTabGroups: [],
      agentFollow: { tabId: otherTab, agentName: 'Other Agent' },
      splitView: { firstTabId: otherTab, secondTabId: otherSplitTab, ratio: 0.5 },
      restingSplitViews: [{ firstTabId: otherPairedTabs[0], secondTabId: otherPairedTabs[1], ratio: 0.5 }]
    })
    const manager = {
      suspendWorkspaceContinuity: vi.fn(() => false), requireWorkspaceContinuityDispatch: vi.fn(),
      beginWorkspaceContinuityAction: vi.fn(() => vi.fn()),
      createMcpTabGroup: vi.fn(async () => workspace), listWorkspaceForkSources: vi.fn(() => []),
      listMcpTabGroups: vi.fn(() => [workspace]), listSavedTabGroups: vi.fn(() => []),
      isWorkspaceAgentAccessible: vi.fn(() => true), isOpenAgentWorkspace: vi.fn(() => true), mcpWorkspaceResumeKey: vi.fn(() => `hrw1_${'R'.repeat(43)}`),
      requireMcpTabGroup: vi.fn(() => workspace),
      requireTabInMcpGroup: vi.fn((_workspaceId: string, requested?: string) => requested ?? tabId),
      tabBelongsToMcpGroup: vi.fn((id: string, requested: string) => id === workspaceId && requested === tabId),
      wakeTab: vi.fn(async () => global()),
      getState: vi.fn(global),
      navigate: vi.fn(async () => global()),
      closeTab: vi.fn(async () => global())
    }
    // The workspace's own state, as getMcpGroupState builds it: only its tab, no foreign Follow or split view.
    vi.mocked(getMcpGroupState).mockImplementation(() => {
      const { agentFollow: _agentFollow, splitView: _splitView, restingSplitViews: _restingSplitViews, ...rest } = global()
      return { ...rest, tabs: [tabs[0]!], activeTabId: tabId } as never
    })
    vi.mocked(mcpGroupTabState).mockImplementation((_browser, _workspaceId, id) => tabs.find((entry) => entry.id === id && entry.mcpGroupId === workspaceId) as never)
    server = new McpHttpServer(manager as never, {
      host: '127.0.0.1', port: 0, version: 'test', toolSet: 'complete',
      showWindowInactive: () => undefined, getUserAttention: () => null, requestUserAttention: vi.fn(),
      bookmarks: {} as never, history: {} as never, siteData: {} as never
    })
    client = new Client({ name: 'follow-scope', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(await server.start())))
    const created = await client.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Mine' } }) as CallToolResult
    expect(created.isError).not.toBe(true)

    const navigation = await client.callTool({ name: 'browser_navigate', arguments: { workspaceId, tabId, url: 'https://shop.example/cart', read: 'none' } }) as CallToolResult
    const navigated = navigation.content.map(item => item.type === 'text' ? item.text : '').join('\n')
    expect(navigation.isError, navigated).not.toBe(true)
    expect(manager.navigate).toHaveBeenCalled()
    expect(JSON.parse(navigated)).toEqual({ tabId, url: 'https://shop.example/', title: tabId, loading: false, canGoBack: undefined, canGoForward: undefined })

    const result = await client.callTool({ name: 'browser_close_tab', arguments: { workspaceId, tabId } }) as CallToolResult
    const text = result.content.map(item => item.type === 'text' ? item.text : '').join('\n')
    expect(result.isError, text).not.toBe(true)
    expect(manager.closeTab).toHaveBeenCalled()
    expect(text).toContain(tabId)
    for (const shown of [text, navigated]) {
      expect(shown).not.toContain(otherTab)
      expect(shown).not.toContain(otherSplitTab)
      for (const id of otherPairedTabs) expect(shown).not.toContain(id)
      expect(shown).not.toContain('Other Agent')
    }
  })
})
