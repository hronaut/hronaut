import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, it, vi } from 'vitest'
import { McpCapabilityAuthorizationError } from '../src/main/mcp/capability-profile-store.js'
import { nativeClickProgress, NativeClickAdmissionError, type NativeClickProgress } from '../src/main/browser/native-click-admission.js'
import { McpHttpServer } from '../src/main/mcp/server.js'

// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  beginWorkspaceContinuityAction: (browser: { beginWorkspaceContinuityAction: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.beginWorkspaceContinuityAction(...args),
  requireWorkspaceContinuityDispatch: (browser: { requireWorkspaceContinuityDispatch: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityDispatch(...args),
  suspendWorkspaceContinuity: (browser: { suspendWorkspaceContinuity: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.suspendWorkspaceContinuity(...args)
}))
vi.mock('../src/main/browser/agent-page-actions/click.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/agent-page-actions/click.js')>(),
  click: (browser: { click: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.click(...args)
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

it.each(['late-review', 'late-audit', 'late-access', 'late-navigation', 'late-policy', 'before-submit', 'lost-ack', 'partial', 'right-late-environment', 'right-missing-guard', 'right-success', 'success'] as const)('retains semantic native click provenance across %s settlement failure', async failure => {
  const workspaceId = '01912345-6789-7abc-8def-0123456789ab'
  const tabId = '01912345-6790-7abc-8def-0123456789ab'
  const reviewId = '01912345-6791-7abc-8def-0123456789ab'
  const reviewRevision = '01912345-6792-7abc-8def-0123456789ab'
  const workspace = { id: workspaceId, name: 'Click settlement', agentAccess: true, contextClass: 'standard' }
  const right = failure.startsWith('right-')
  let environmentCurrent = true
  const dispose = vi.fn()
  let attempted = false
  let navigation = 1
  const manager = {
    suspendWorkspaceContinuity: vi.fn(() => false), requireWorkspaceContinuityDispatch: vi.fn(),
    beginWorkspaceContinuityAction: vi.fn(() => vi.fn()),
    createMcpTabGroup: vi.fn(async () => workspace), listWorkspaceForkSources: vi.fn(() => []),
    listMcpTabGroups: vi.fn(() => [workspace]), listSavedTabGroups: vi.fn(() => []),
    isWorkspaceAgentAccessible: vi.fn(() => true), mcpWorkspaceResumeKey: vi.fn(() => `hrw1_${'R'.repeat(43)}`),
    requireMcpTabGroup: vi.fn(() => workspace), requireTabInMcpGroup: vi.fn(() => tabId),
    tabBelongsToMcpGroup: vi.fn(() => true), wakeTab: vi.fn(async () => {}),
    click: vi.fn(async (_options: unknown, validate: (check: () => void) => void, publish: (progress: NativeClickProgress) => void, retain: (authority: { validate(): void; dispose(): void }) => void) => {
      if (right && failure !== 'right-missing-guard') retain({ validate: () => { if (!environmentCurrent) throw new Error('Right environment changed') }, dispose })
      const progress = nativeClickProgress()
      publish({ ...progress })
      validate(() => {})
      if (failure === 'before-submit') throw new NativeClickAdmissionError('CLICK_STATE_UNCONFIRMED', { ...progress })
      progress.preparationAttempted = true
      progress.moveAttempted = progress.moveAcknowledged = progress.downAttempted = 1
      progress.targetCleanup = 'confirmed'
      publish({ ...progress }); attempted = true
      if (failure === 'lost-ack') throw new NativeClickAdmissionError('CONTEXT_OR_INPUT_UNCERTAIN', { ...progress }, new Error('private-click-canary'))
      progress.downAcknowledged = progress.upAttempted = progress.upAcknowledged = 1
      if (failure === 'partial') progress.downAttempted = 2
      publish({ ...progress })
      if (failure === 'partial') throw new NativeClickAdmissionError('CONTEXT_OR_INPUT_UNCERTAIN', { ...progress }, new Error('private-click-canary'))
      return { ok: true, privateValue: 'private-click-canary' }
    }),
    getMcpGroupState: vi.fn(() => ({
      activeTabId: tabId,
      tabs: [{ id: tabId, url: 'https://example.test/', navigationGeneration: navigation, observationGeneration: 1, humanInteractionGeneration: 0, browserSessionGeneration: 1 }],
      mcpTabGroups: [workspace]
    }))
  }
  const waiting = {
    requireDispatch: vi.fn(async () => { if (attempted && failure === 'late-review') throw new Error('Controlled late review authority failure') }),
    beginReviewedDispatch: vi.fn(async () => ({ id: reviewId, revision: reviewRevision })),
    finishReviewedDispatch: vi.fn(async () => { throw new Error('Controlled review persistence failure') })
  }
  const auditReceipts = {
    isRecording: vi.fn(() => true),
    execute: vi.fn(async (_workspace: string, action: { operation: () => Promise<CallToolResult> }) => {
      const result = await action.operation()
      if (failure === 'late-audit') throw new Error('Controlled audit failure after acknowledged condition')
      if (failure === 'late-navigation') navigation++
      if (failure === 'right-late-environment') environmentCurrent = false
      if (failure === 'late-policy') throw new McpCapabilityAuthorizationError({ decision: 'denied', reasonCode: 'PROFILE_REVOKED', firstDenyingRule: 'profile-active' } as never)
      if (failure === 'late-access') manager.isWorkspaceAgentAccessible.mockReturnValue(false)
      return result
    })
  }
  const activityEvents = vi.fn()
  const server = new McpHttpServer(manager as never, {
    host: '127.0.0.1', port: 0, version: 'test', toolSet: 'complete', humanWaiting: waiting as never, auditReceipts: auditReceipts as never,
    onTabActivity: activityEvents, showWindowInactive: () => undefined, getUserAttention: () => null, requestUserAttention: vi.fn(),
    bookmarks: {} as never, history: {} as never, siteData: {} as never
  })
  const client = new Client({ name: 'click-settlement', version: '1' })
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(await server.start())))
    const call = async (name: string, args: Record<string, unknown>) => await client.callTool({ name, arguments: args }) as CallToolResult
    expect((await call('browser_workspaces', { action: 'create', name: 'Click settlement' })).isError).not.toBe(true)
    const result = await call('browser_click', { workspaceId, tabId, reviewId, reviewRevision, selector: '#target', native: true, ...(right ? { button: 'right' } : {}) })
    expect(manager.click, JSON.stringify(result)).toHaveBeenCalledOnce()
    const terminal = activityEvents.mock.calls.map(([activity]) => activity).filter(activity => activity.toolName === 'browser_click' && activity.phase !== 'started')
    expect(terminal).toHaveLength(1)
    if (right) {
      expect(manager.wakeTab).not.toHaveBeenCalled()
      expect(manager.requireTabInMcpGroup).toHaveBeenCalledWith(workspaceId, tabId, true)
      if (failure !== 'right-missing-guard') expect(dispose).toHaveBeenCalledOnce()
    }
    if (failure === 'success' || failure === 'right-success') {
      expect(result.isError).not.toBe(true)
      expect(terminal[0].result).toMatchObject({ outcome: 'succeeded', dispatch: 'dispatched', effects: 'possible' })
      return
    }
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('private-click-canary')
    if (failure === 'before-submit') {
      expect(result.structuredContent).toMatchObject({ status: 'NOT_DISPATCHED', effects: 'none', progress: { preparationAttempted: false, downAttempted: 0 }, retrySafe: false })
      expect(terminal[0].result).toMatchObject({ dispatch: 'not-dispatched', effects: 'none' })
      return
    }
    expect(terminal[0].result).toMatchObject({ outcome: 'outcome-unknown', dispatch: 'dispatched', effects: 'possible' })
    expect(result.structuredContent).toMatchObject({ status: 'OUTCOME_UNKNOWN', retrySafe: false, effects: 'possible', progress: {
      downAttempted: failure === 'partial' ? 2 : 1, downAcknowledged: failure === 'lost-ack' ? 0 : 1,
      upAcknowledged: failure === 'lost-ack' ? 0 : 1, targetCleanup: 'confirmed'
    } })
    if (failure === 'late-policy') expect(result.structuredContent).toMatchObject({ permission: 'denied', policyDecision: { reasonCode: 'PROFILE_REVOKED' } })
    if (failure === 'late-review' || failure === 'late-audit') expect(waiting.finishReviewedDispatch).toHaveBeenCalledOnce()
  } finally {
    await client.close()
    await server.stop()
  }
})

