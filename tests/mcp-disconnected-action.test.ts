import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { expect, it, vi } from 'vitest'
import { McpHttpServer } from '../src/main/mcp/server.js'
import { fillCredentialWhileMcpPaused } from '../src/main/credentials/credential-fill-pause.js'
import { McpActionTracker } from '../src/main/mcp/action-tracker.js'

// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  beginWorkspaceContinuityAction: (browser: { beginWorkspaceContinuityAction: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.beginWorkspaceContinuityAction(...args),
  requireWorkspaceContinuityDispatch: (browser: { requireWorkspaceContinuityDispatch: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityDispatch(...args),
  suspendWorkspaceContinuity: (browser: { suspendWorkspaceContinuity: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.suspendWorkspaceContinuity(...args)
}))
vi.mock('../src/main/browser/workspace-scope/workspace-scope.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-scope/workspace-scope.js')>(),
  requireTabInMcpGroup: (browser: { requireTabInMcpGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireTabInMcpGroup(...args),
  getMcpGroupState: (browser: { getMcpGroupState: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.getMcpGroupState(...args),
  mcpGroupTabState: (browser: { getMcpGroupState: (id: string) => { tabs: { id: string }[] } }, groupId: string, tabId: string) =>
    browser.getMcpGroupState(groupId).tabs.find((tab) => tab.id === tabId),
  tabBelongsToMcpGroup: (browser: { tabBelongsToMcpGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.tabBelongsToMcpGroup(...args)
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
vi.mock('../src/main/browser/tab-selection/tab-selection.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/tab-selection/tab-selection.js')>(),
  selectAgentTabAndWait: (browser: { selectAgentTabAndWait: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.selectAgentTabAndWait(...args)
}))

it.each([
  { replaceEndpoint: false, rejectAction: false },
  { replaceEndpoint: true, rejectAction: false },
  { replaceEndpoint: false, rejectAction: true },
  { replaceEndpoint: true, rejectAction: true }
])('keeps credential filling blocked until a disconnected command settles ($replaceEndpoint, $rejectAction)', async ({ replaceEndpoint, rejectAction }) => {
  const workspaceId = '01912345-6789-7abc-8def-0123456789ab'
  const tabId = '01912345-678a-7abc-8def-0123456789ab'
  const resumeKey = `hrw1_${'A'.repeat(43)}`
  let settle!: () => void
  const pending = new Promise<void>(resolve => { settle = resolve })
  let entered!: () => void
  const started = new Promise<void>(resolve => { entered = resolve })
  let operationFinished = false
  const manager = {
    suspendWorkspaceContinuity: vi.fn(),
    requireWorkspaceContinuityDispatch: vi.fn(),
    beginWorkspaceContinuityAction: vi.fn(() => vi.fn()),
    requireMcpTabGroup: () => ({ id: workspaceId, isDefault: false }),
    requireTabInMcpGroup: () => tabId,
    tabBelongsToMcpGroup: (groupId: string, id: string) => groupId === workspaceId && id === tabId,
    wakeTab: async () => undefined,
    isWorkspaceAgentAccessible: () => true,
    listMcpTabGroups: () => [{ id: workspaceId, isDefault: false }],
    listSavedTabGroups: () => [],
    mcpWorkspaceResumeKey: () => resumeKey,
    selectAgentTabAndWait: async () => {
      entered()
      await pending
      operationFinished = true
      if (rejectAction) throw new Error('Synthetic delayed selection failure')
      return { activeTabId: tabId, tabs: [{ id: tabId }] }
    },
    getMcpGroupState: () => ({ activeTabId: tabId, tabs: [{ id: tabId }] })
  }
  const actionTracker = new McpActionTracker()
  const makeServer = () => new McpHttpServer(manager as never, {
    actionTracker,
    host: '127.0.0.1', port: 0, version: 'test',
    showWindowInactive: () => undefined, getUserAttention: () => null,
    requestUserAttention: vi.fn(), bookmarks: {} as never, history: {} as never, siteData: {} as never
  })
  const server = makeServer()
  let replacement: McpHttpServer | undefined
  const client = new Client({ name: 'disconnected-command-test', version: '1' })
  let command: Promise<unknown> | undefined
  try {
    let endpoint = await server.start()
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)))
    await client.callTool({ name: 'browser_workspaces', arguments: { action: 'resume', workspaceId, resumeKey } })
    command = client.callTool({ name: 'browser_select_tab', arguments: { workspaceId, tabId } }).catch(() => undefined)
    await started
    await client.close()
    await expect.poll(() => server.getDashboardState().activeRequests).toBe(0)
    expect(operationFinished).toBe(false)
    if (replaceEndpoint) {
      await server.stop()
      replacement = makeServer()
      endpoint = await replacement.start()
    }
    const currentServer = replacement ?? server
    const fill = vi.fn(async () => true)
    const options = {
      pausePersistently: () => currentServer.setPaused(true),
      acquireTemporaryPause: () => () => undefined,
      getActiveRequestCount: () => currentServer.getActiveRequestCount(),
      fill, timeoutMs: 0
    }
    await expect(fillCredentialWhileMcpPaused(options)).rejects.toThrow('MCP command was still active')
    expect(fill).not.toHaveBeenCalled()
    const paused = await fetch(endpoint)
    expect(paused.status).toBe(503)
    expect(await paused.json()).toMatchObject({ handoff: {
      state: 'PAUSED_WITH_ACTIVE_COMMANDS', activeCommands: 1, priorActionOutcome: 'NOT_ESTABLISHED'
    } })
    settle()
    await expect.poll(() => actionTracker.activeCount).toBe(0)
    const expectedOutcome = replaceEndpoint ? 'cancelled' : 'outcome-unknown'
    const expectedReason = replaceEndpoint ? 'REQUEST_CANCELLED' : 'CONTEXT_CHANGED'
    expect(currentServer.getDashboardState().recentActivity).toMatchObject([
      {
        toolName: 'browser_select_tab', tabId,
        result: {
          outcome: expectedOutcome, reasonCode: expectedReason, dispatch: 'dispatched',
          effects: 'possible', evidenceSource: 'hronaut-observed'
        }
      }
    ])
    expect(currentServer.getDashboardState().outcomeTotals).toMatchObject({ [expectedOutcome]: 1 })
    expect(currentServer.getDashboardState().completedToolCalls).toBe(1)
    expect(await (await fetch(endpoint)).json()).toMatchObject({ handoff: {
      state: 'PAUSED', activeCommands: 0, priorActionOutcome: 'NOT_ESTABLISHED'
    } })
    await expect(fillCredentialWhileMcpPaused(options)).resolves.toBe(true)
  } finally {
    settle()
    await command
    await client.close()
    await server.stop()
    await replacement?.stop()
  }
})
