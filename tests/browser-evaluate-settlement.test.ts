import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, it, vi } from 'vitest'
import { McpHttpServer } from '../src/main/mcp/server.js'

// The focus guard, the debugger lease and the debugger's evaluation, as the page answers them.
const page = vi.hoisted(() => ({ focused: true, contextAnswers: true, scriptAnswers: false }))
vi.mock('../src/main/browser/agent-input-scope/focus-isolation.js', () => ({
  withBackgroundAgentFocusGuard: async <T>(_browser: unknown, operation: () => Promise<T>): Promise<T> => operation()
}))
vi.mock('../src/main/browser/debugger-lease/debugger-lease.js', () => ({
  withDebugger: async <T>(_browser: unknown, _page: unknown, operation: () => Promise<T>): Promise<T> => operation()
}))
vi.mock('../src/main/browser/debugger-evaluation/debugger-evaluation.js', () => ({
  mainWorldContextId: async () => page.contextAnswers ? 1 : new Promise<number>(() => {}),
  evaluateWithAttachedDebugger: async () => page.scriptAnswers ? 2 : new Promise(() => {})
}))
// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/debug-report/debug-report.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/debug-report/debug-report.js')>(),
  auditEvidenceAvailability: (browser: { auditEvidenceAvailability: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.auditEvidenceAvailability(...args)
}))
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

// The shared call wrappers publish a stopped evaluation's own result, record
// its audit and activity by whether the script was sent, and free the
// workspace for the next call.
it('settles a stopped evaluation through the workspace wrappers', async () => {
  const workspaceId = '01912345-6789-7abc-8def-0123456789ab'
  const tabId = '01912345-6790-7abc-8def-0123456789ab'
  const workspace = { id: workspaceId, name: 'Evaluation QA', agentAccess: true, contextClass: 'standard' }
  const webContents = {
    id: 3,
    isDestroyed: () => false,
    isDevToolsOpened: () => false,
    executeJavaScript: () => new Promise(() => {}),
    debugger: { sendCommand: vi.fn(async () => ({})) }
  }
  const manager = {
    // The evaluation itself runs on these, as the browser's own.
    tabs: new Map([[tabId, { id: tabId, navigationGeneration: 1, webContents }]]),
    activeTabId: tabId,
    window: { isFocused: () => page.focused },
    devToolsOpening: new Set<number>(),
    suspendWorkspaceContinuity: vi.fn(() => false),
    requireWorkspaceContinuityDispatch: vi.fn(),
    beginWorkspaceContinuityAction: vi.fn(() => vi.fn()),
    createMcpTabGroup: vi.fn(async () => workspace),
    listWorkspaceForkSources: vi.fn(() => []),
    listMcpTabGroups: vi.fn(() => [workspace]),
    listSavedTabGroups: vi.fn(() => []),
    isWorkspaceAgentAccessible: vi.fn(() => true),
    mcpWorkspaceResumeKey: vi.fn(() => `hrw1_${'R'.repeat(43)}`),
    requireMcpTabGroup: vi.fn(() => workspace),
    requireTabInMcpGroup: vi.fn(() => tabId),
    tabBelongsToMcpGroup: vi.fn(() => true),
    wakeTab: vi.fn(async () => undefined),
    auditEvidenceAvailability: vi.fn(() => ({ diagnostic: false, network: false, domChanges: false, storageChanges: false, storageSupported: true, reproduction: false })),
    getMcpGroupState: vi.fn(() => ({
      activeTabId: tabId,
      tabs: [{ id: tabId, url: 'https://example.test/', navigationGeneration: 1, observationGeneration: 1, humanInteractionGeneration: 0 }],
      mcpTabGroups: [workspace]
    }))
  }
  const audits: unknown[] = []
  const auditReceipts = {
    isRecording: vi.fn(() => true),
    execute: vi.fn(async (_workspaceId: string, action: { operation: () => Promise<CallToolResult>; classifyErrorResult: () => unknown }) => {
      const result = await action.operation()
      audits.push(result.isError ? action.classifyErrorResult() ?? 'failed' : 'succeeded')
      return result
    })
  }
  const server = new McpHttpServer(manager as never, {
    host: '127.0.0.1', port: 0, version: 'test', toolSet: 'complete', auditReceipts: auditReceipts as never,
    showWindowInactive: () => undefined, getUserAttention: () => null, requestUserAttention: vi.fn(),
    bookmarks: {} as never, history: {} as never, siteData: {} as never
  })
  const client = new Client({ name: 'evaluate-settlement-test', version: '1' })
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(await server.start())))
    const call = async (args: Record<string, unknown>) => await client.callTool({ name: 'browser_evaluate', arguments: { workspaceId, ...args } }) as CallToolResult
    expect((await client.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Evaluation QA' } })).isError).not.toBe(true)

    const running = await call({ script: 'new Promise(() => {})', timeoutMs: 30 })
    expect(running).toMatchObject({ isError: true, structuredContent: { status: 'OUTCOME_UNKNOWN', reason: 'SCRIPT_TIMEOUT', dispatch: 'dispatched', effects: 'possible', retrySafe: false, timeoutMs: 30 } })

    page.focused = false
    page.contextAnswers = false
    const unsent = await call({ script: '1', timeoutMs: 30 })
    expect(unsent).toMatchObject({ isError: true, structuredContent: { status: 'NOT_DISPATCHED', reason: 'SCRIPT_TIMEOUT', dispatch: 'not-dispatched', effects: 'none', retrySafe: true } })

    page.contextAnswers = true
    page.scriptAnswers = true
    const next = await call({ script: '1 + 1' })
    expect(next.isError, JSON.stringify(next)).not.toBe(true)
    expect(next.content).toEqual([{ type: 'text', text: '2' }])

    expect(audits).toEqual(['outcome-unknown', 'failed', 'succeeded'])
    expect(server.getDashboardState().recentActivity.map(activity => activity.result)).toEqual(expect.arrayContaining([
      expect.objectContaining({ outcome: 'outcome-unknown', dispatch: 'dispatched', effects: 'possible' }),
      expect.objectContaining({ outcome: 'failed', dispatch: 'not-dispatched', effects: 'none' })
    ]))
  } finally {
    await client.close().catch(() => undefined)
    await server.stop()
  }
})
