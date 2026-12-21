import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, it, vi } from 'vitest'
import { networkRouteRefusal, normalizeNetworkRouteInput } from '../src/main/browser/network-route-input.js'
import { McpCapabilityAuthorizationError } from '../src/main/mcp/capability-profile-store.js'
import { McpHttpServer } from '../src/main/mcp/server.js'

// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  beginWorkspaceContinuityAction: (browser: { beginWorkspaceContinuityAction: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.beginWorkspaceContinuityAction(...args),
  requireWorkspaceContinuityDispatch: (browser: { requireWorkspaceContinuityDispatch: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityDispatch(...args),
  suspendWorkspaceContinuity: (browser: { suspendWorkspaceContinuity: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.suspendWorkspaceContinuity(...args)
}))
vi.mock('../src/main/browser/network-conditions/held-responses.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/network-conditions/held-responses.js')>(),
  heldResponseSummaries: (browser: { heldNetworkResponses: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.heldNetworkResponses(...args)
}))
vi.mock('../src/main/browser/network-conditions/network-conditions.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/network-conditions/network-conditions.js')>(),
  networkConditionPublication: (browser: { networkConditionPublication: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.networkConditionPublication(...args),
  addNetworkRoute: (browser: { addNetworkRoute: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.addNetworkRoute(...args),
  networkConditionState: (browser: { networkConditionState: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.networkConditionState(...args),
  removeNetworkRoute: (browser: { removeNetworkRoute: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.removeNetworkRoute(...args)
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

const CHANGE_REQUEST = 'No configuration command was submitted. Change the request as message says before sending it again.'
const INSPECT_AUTHORITY = 'No configuration command was submitted. Inspect current authority and application health before proceeding.'

type Failure = 'scheme' | 'header-value' | 'missing-route-id' | 'release-missing-route-id' | 'long-route-id'
  | 'raw' | 'submitted' | 'late-review' | 'late-policy' | 'authority-after-refusal' | 'unconfirmed'

const calls: Record<Failure, Record<string, unknown>> = {
  scheme: { action: 'add', urlPattern: 'api.example.test/*', abort: 'Failed' },
  'header-value': { action: 'add', urlPattern: 'https://example.test/*', response: { headers: { 'x-token': 'tok\r\nSECRET-VALUE' } } },
  'missing-route-id': { action: 'remove' },
  'release-missing-route-id': { action: 'release' },
  'long-route-id': { action: 'remove', routeId: 'R'.repeat(5_000) },
  raw: { action: 'add', urlPattern: 'https://example.test/*', abort: 'Failed' },
  submitted: { action: 'add', urlPattern: 'https://example.test/*', abort: 'Failed' },
  'late-review': { action: 'add', urlPattern: 'api.example.test/*', abort: 'Failed' },
  'late-policy': { action: 'add', urlPattern: 'api.example.test/*', abort: 'Failed' },
  'authority-after-refusal': { action: 'remove' },
  unconfirmed: { action: 'remove' }
}

// browser_network_routes answered every refused change with "No configuration command was submitted. Inspect current
// authority and application health before proceeding.", so an agent never learned that its pattern had no scheme or
// that it left out routeId.
it.each(Object.keys(calls) as Failure[])('says what to change only in a request condition refused before anything was sent (%s)', async failure => {
  const workspaceId = '01912345-6789-7abc-8def-0123456789ab'
  const tabId = '01912345-6790-7abc-8def-0123456789ab'
  const reviewId = '01912345-6791-7abc-8def-0123456789ab'
  const reviewRevision = '01912345-6792-7abc-8def-0123456789ab'
  const workspace = { id: workspaceId, name: 'Route refusal', agentAccess: true, contextClass: 'standard' }
  let moved = false
  const manager = {
    suspendWorkspaceContinuity: vi.fn(() => false), requireWorkspaceContinuityDispatch: vi.fn(),
    beginWorkspaceContinuityAction: vi.fn(() => vi.fn()), isOpenAgentWorkspace: vi.fn(() => true),
    createMcpTabGroup: vi.fn(async () => workspace), listWorkspaceForkSources: vi.fn(() => []),
    listMcpTabGroups: vi.fn(() => [workspace]), listSavedTabGroups: vi.fn(() => []),
    isWorkspaceAgentAccessible: vi.fn(() => true), mcpWorkspaceResumeKey: vi.fn(() => `hrw1_${'R'.repeat(43)}`),
    requireMcpTabGroup: vi.fn(() => workspace),
    requireTabInMcpGroup: vi.fn(() => { if (moved) throw new Error('Tab moved to another workspace'); return tabId }),
    tabBelongsToMcpGroup: vi.fn(() => !moved), wakeTab: vi.fn(),
    addNetworkRoute: vi.fn(async (_tabId: string, input: unknown, validate: () => void, mark: () => void) => {
      validate()
      if (failure === 'raw') throw new Error('private-native-details')
      if (failure === 'submitted') {
        mark()
        throw networkRouteRefusal(new Error('private-after-submit'))
      }
      return [normalizeNetworkRouteInput(input)]
    }),
    removeNetworkRoute: vi.fn(async (_tabId: string, routeId: string, validate: () => void) => {
      validate()
      throw networkRouteRefusal(new Error(`Network route not found: ${routeId}`))
    }),
    networkConditionState: vi.fn(() => {
      // The tab leaves the workspace once the tool has looked at the refusal.
      if (failure === 'authority-after-refusal') moved = true
      return { application: failure === 'unconfirmed' ? 'unknown' : 'confirmed', retainedRules: [] }
    }),
    heldNetworkResponses: vi.fn(() => []),
    networkConditionPublication: vi.fn(() => () => undefined),
    getMcpGroupState: vi.fn(() => ({
      activeTabId: tabId,
      tabs: [{ id: tabId, url: 'https://example.test/', navigationGeneration: 1, observationGeneration: 1, humanInteractionGeneration: 0 }],
      mcpTabGroups: [workspace]
    }))
  }
  const waiting = {
    requireDispatch: vi.fn(async () => undefined),
    beginReviewedDispatch: vi.fn(async () => ({ id: reviewId, revision: reviewRevision })),
    finishReviewedDispatch: vi.fn(async () => { if (failure === 'late-review') throw new Error('Controlled review persistence failure') })
  }
  const auditReceipts = {
    isRecording: vi.fn(() => true),
    execute: vi.fn(async (_workspace: string, action: { operation: () => Promise<CallToolResult> }) => {
      const result = await action.operation()
      if (failure === 'late-policy') throw new McpCapabilityAuthorizationError({ decision: 'denied', reasonCode: 'PROFILE_REVOKED', firstDenyingRule: 'profile-active' } as never)
      return result
    })
  }
  const server = new McpHttpServer(manager as never, {
    host: '127.0.0.1', port: 0, version: 'test', toolSet: 'complete', humanWaiting: waiting as never, auditReceipts: auditReceipts as never,
    showWindowInactive: () => undefined, getUserAttention: () => null, requestUserAttention: vi.fn(),
    bookmarks: {} as never, history: {} as never, siteData: {} as never
  })
  const client = new Client({ name: 'route-refusal', version: '1' })
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(await server.start())))
    const call = async (name: string, args: Record<string, unknown>) => await client.callTool({ name, arguments: args }) as CallToolResult
    expect((await call('browser_workspaces', { action: 'create', name: 'Route refusal' })).isError).not.toBe(true)
    const result = await call('browser_network_routes', { workspaceId, tabId, reviewId, reviewRevision, ...calls[failure] })
    const outcome = result.structuredContent ?? {}
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('private-')
    expect(JSON.stringify(result)).not.toContain('SECRET-VALUE')
    if (failure === 'submitted') {
      expect(outcome).toMatchObject({ status: 'OUTCOME_UNKNOWN', effects: 'possible', retrySafe: false })
      expect(outcome.message).toBeUndefined()
      return
    }
    expect(outcome).toMatchObject({ status: 'NOT_DISPATCHED', effects: 'none', retrySafe: false })
    const refusals: Partial<Record<Failure, string>> = {
      scheme: 'Network route URL pattern must include a scheme, for example https://api.example.com/*',
      'header-value': 'Invalid character in header content ["x-token"]',
      'missing-route-id': 'routeId is required when removing a network route',
      'release-missing-route-id': 'routeId is required to release a held request',
      'long-route-id': `Network route not found: ${'R'.repeat(474)}…`
    }
    const refusal = refusals[failure]
    if (refusal !== undefined) {
      expect(outcome).toMatchObject({ message: refusal, nextAction: CHANGE_REQUEST })
      expect(refusal.length).toBeLessThanOrEqual(500)
      return
    }
    expect(outcome.message).toBeUndefined()
    if (failure === 'unconfirmed') expect(outcome.nextAction).toContain('Explicitly clear conditions to recover')
    else expect(outcome.nextAction).toBe(INSPECT_AUTHORITY)
    if (failure === 'late-policy') expect(outcome).toMatchObject({ permission: 'denied', policyDecision: { reasonCode: 'PROFILE_REVOKED' } })
    if (failure === 'late-review') expect(outcome).toMatchObject({ reviewFinalization: 'failed' })
  } finally {
    await client.close()
    await server.stop()
  }
})
