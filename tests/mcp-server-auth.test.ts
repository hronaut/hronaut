import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  McpCapabilityProfileStore,
  mcpCapabilityArgumentValueDigest
} from '../src/main/mcp/capability-profile-store.js'
import { McpActionTracker } from '../src/main/mcp/action-tracker.js'
import { mcpCapabilityProfileInputFromPreset } from '../src/main/mcp/capability-presets.js'
import {
  assertMcpToolRegistrationContract,
  MCP_FAILED_AUTH_LIMIT,
  McpHttpServer
} from '../src/main/mcp/server.js'

// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  beginWorkspaceContinuityAction: (browser: { beginWorkspaceContinuityAction: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.beginWorkspaceContinuityAction(...args),
  requireWorkspaceContinuityDispatch: (browser: { requireWorkspaceContinuityDispatch: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityDispatch(...args)
}))
vi.mock('../src/main/browser/workspace-scope/workspace-scope.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-scope/workspace-scope.js')>(),
  getMcpDiscoveryTabs: (browser: { getMcpDiscoveryTabs: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.getMcpDiscoveryTabs(...args),
  requireTabInMcpGroup: (browser: { requireTabInMcpGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireTabInMcpGroup(...args),
  getMcpGroupState: (browser: { getMcpGroupState: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.getMcpGroupState(...args),
  mcpGroupTabState: (browser: { getMcpGroupState: (id: string) => { tabs: { id: string }[] } }, groupId: string, tabId: string) =>
    browser.getMcpGroupState(groupId).tabs.find((tab) => tab.id === tabId),
  tabBelongsToMcpGroup: (browser: { tabBelongsToMcpGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.tabBelongsToMcpGroup(...args)
}))
vi.mock('../src/main/browser/video-recording/video-recording.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/video-recording/video-recording.js')>(),
  inspectVideo: (browser: { inspectVideo: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.inspectVideo(...args)
}))
vi.mock('../src/main/browser/agent-page-actions/form-input-and-scroll.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/agent-page-actions/form-input-and-scroll.js')>(),
  select: (browser: { select: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.select(...args)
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
vi.mock('../src/main/browser/pwa-inspection/browser-pwa-lifecycle.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/pwa-inspection/browser-pwa-lifecycle.js')>(),
  pwaLifecycle: (browser: { pwaLifecycle: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.pwaLifecycle(...args)
}))
// The bookmarks and history tools open a page through newAgentTab, a function; it reaches the fake's stub, so a refused page is seen not to open.
vi.mock('../src/main/browser/new-tabs/open-new-tab.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/new-tabs/open-new-tab.js')>(),
  newAgentTab: (browser: { newAgentTab: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.newAgentTab(...args)
}))

const TOKEN = 'abcdefghijklmnopqrstuvwxyz_ABCDEFG-1234567890'
const WORKSPACE_ID = '01912345-6789-7abc-8def-0123456789ab'
const OTHER_WORKSPACE_ID = '01912345-678a-7abc-8def-0123456789ab'

describe('MCP HTTP authentication', () => {
  const healthStatus = async (token: string | undefined, authorization?: string): Promise<number> => {
    const server = new McpHttpServer({} as never, {
      host: '127.0.0.1', port: 0, version: 'test', token,
      bookmarks: {} as never, history: {} as never, siteData: {} as never,
      showWindowInactive: () => undefined, getUserAttentions: () => [], requestUserAttention: vi.fn()
    })
    try {
      const endpoint = await server.start()
      return (await fetch(endpoint.replace('/mcp', '/healthz'), authorization ? { headers: { authorization } } : {})).status
    } finally {
      await server.stop()
    }
  }

  it('requires the configured bearer token', async () => {
    for (const refused of [undefined, 'Bearer wrong', `bearer ${TOKEN}extra`, `Bearer\t${TOKEN}`, TOKEN]) {
      expect(await healthStatus(TOKEN, refused), refused).toBe(401)
    }
    for (const accepted of [`Bearer ${TOKEN}`, `bearer ${TOKEN}`, `BEARER  ${TOKEN}`]) {
      expect(await healthStatus(TOKEN, accepted), accepted).toBe(200)
    }
  })

  it('allows requests when authentication is explicitly disabled', async () => {
    expect(await healthStatus(undefined)).toBe(200)
  })
})

describe('MCP HTTP authentication middleware order', () => {
  let server: McpHttpServer | undefined
  let client: Client | undefined

  afterEach(async () => {
    await client?.close().catch(() => undefined)
    await server?.stop()
    client = undefined
    server = undefined
  })

  it('bounds authenticated JSON-RPC batches and keeps the session usable after rejection', async () => {
    server = new McpHttpServer({} as never, {
      host: '127.0.0.1', port: 0, version: 'test', token: TOKEN,
      bookmarks: {} as never, history: {} as never, siteData: {} as never,
      showWindowInactive: () => undefined, getUserAttentions: () => [],
      requestUserAttention: async request => ({ ...request, id: 'request', requestedAt: new Date().toISOString() })
    })
    const endpoint = await server.start()
    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: `Bearer ${TOKEN}` } }
    })
    client = new Client({ name: 'batch-boundary-test', version: '1.0.0' })
    await client.connect(transport)
    const postBatch = (count: number) => fetch(endpoint, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-session-id': transport.sessionId!
      },
      body: JSON.stringify(Array.from({ length: count }, (_, id) => ({ jsonrpc: '2.0', id, method: 'ping' })))
    })
    const rejected = await postBatch(101)
    expect(rejected.status).toBe(400)
    await expect(rejected.json()).resolves.toMatchObject({ error: { code: -32600, message: 'Invalid Request: Batch must not exceed 100 messages' } })
    const accepted = await postBatch(100)
    expect(accepted.status).toBe(200)
    await expect(accepted.json()).resolves.toHaveLength(100)
    await expect(client.ping()).resolves.toEqual({})
  })

  it('allows network listeners with optional authentication and changes it at runtime', async () => {
    server = new McpHttpServer({} as never, {
      host: '0.0.0.0', port: 0, version: 'test',
      bookmarks: {} as never, history: {} as never, siteData: {} as never,
      showWindowInactive: () => undefined, getUserAttentions: () => [],
      requestUserAttention: async request => ({ ...request, id: 'request', requestedAt: new Date().toISOString() })
    })
    const endpoint = await server.start()
    expect(endpoint).toContain('127.0.0.1')
    expect((await fetch(endpoint.replace('/mcp', '/healthz'))).status).toBe(200)
    server.setAuthenticationToken(TOKEN)
    expect((await fetch(endpoint.replace('/mcp', '/healthz'))).status).toBe(401)
    expect((await fetch(endpoint.replace('/mcp', '/healthz'), {
      headers: { authorization: `Bearer ${TOKEN}` }
    })).status).toBe(200)
    expect((await fetch(endpoint, {
      headers: { authorization: `Bearer ${TOKEN}`, origin: 'http://untrusted.example' }
    })).status).toBe(403)
    server.setAuthenticationToken(undefined)
    expect((await fetch(endpoint.replace('/mcp', '/healthz'))).status).toBe(200)
  })

  it.each([
    ['malformed', '{not json'],
    ['oversized', JSON.stringify({ value: 'x'.repeat(2 * 1024 * 1024) })]
  ])('rejects an unauthorized %s body before parsing it', async (_kind, body) => {
    server = new McpHttpServer({} as never, {
      host: '127.0.0.1',
      port: 0,
      version: 'test',
      token: TOKEN,
      showWindowInactive: () => undefined,
      getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never,
      history: {} as never,
      siteData: {} as never
    })
    const endpoint = await server.start()

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body
    })

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({ error: 'Unauthorized' })
  })

  it('rate-limits failed authentication without throttling a valid local client', async () => {
    server = new McpHttpServer({} as never, {
      host: '127.0.0.1',
      port: 0,
      version: 'test',
      token: TOKEN,
      showWindowInactive: () => undefined,
      getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never,
      history: {} as never,
      siteData: {} as never
    })
    const endpoint = await server.start()
    const unauthorizedStatuses = await Promise.all(Array.from(
      { length: MCP_FAILED_AUTH_LIMIT },
      () => fetch(endpoint).then((response) => response.status)
    ))

    expect(new Set(unauthorizedStatuses)).toEqual(new Set([401]))
    const limited = await fetch(endpoint)
    expect(limited.status).toBe(429)
    await expect(limited.json()).resolves.toEqual({ error: 'Too many unauthorized requests' })

    for (const forwardedFor of ['192.0.2.10', '::ffff:198.51.100.20', '203.0.113.1, 10.0.0.1']) {
      const spoofed = await fetch(endpoint, { headers: { 'x-forwarded-for': forwardedFor } })
      expect(spoofed.status).toBe(429)
      await expect(spoofed.json()).resolves.toEqual({ error: 'Too many unauthorized requests' })
    }

    const authorized = await fetch(endpoint.replace('/mcp', '/healthz'), {
      headers: { authorization: `Bearer ${TOKEN}`, 'x-forwarded-for': '192.0.2.10' }
    })
    expect(authorized.status).toBe(200)
    await expect(authorized.json()).resolves.toMatchObject({ ok: true, name: 'hronaut' })
  })

  it.each([
    ['token rotates', `${TOKEN}-rotated`],
    ['authentication is disabled', undefined]
  ])('requires a fresh transport session when the full-access %s', async (_change, nextToken) => {
    const manager = {
      listMcpTabGroups: () => [],
      listSavedTabGroups: () => [],
      listWorkspaceForkSources: () => []
    }
    const actionTracker = new McpActionTracker()
    server = new McpHttpServer(manager as never, {
      host: '127.0.0.1', port: 0, version: 'test', token: TOKEN,
      actionTracker,
      showWindowInactive: () => undefined,
      getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never,
      history: {} as never,
      siteData: {} as never
    })
    const endpoint = await server.start()
    const headers = new Headers({ authorization: `Bearer ${TOKEN}` })
    client = new Client({ name: 'rotated-full-access-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } }))
    await expect(client.listTools()).resolves.toHaveProperty('tools')

    const initialControlRevision = actionTracker.controlRevision
    server.setAuthenticationToken(nextToken)
    expect(actionTracker.controlRevision).toBe(initialControlRevision + 1)
    if (nextToken) headers.set('authorization', `Bearer ${nextToken}`)
    else headers.delete('authorization')

    await expect(client.listTools()).rejects.toThrow()
  })

  it('preserves a full-access transport when the configured token is unchanged', async () => {
    const manager = {
      listMcpTabGroups: () => [],
      listSavedTabGroups: () => [],
      listWorkspaceForkSources: () => []
    }
    const actionTracker = new McpActionTracker()
    server = new McpHttpServer(manager as never, {
      host: '127.0.0.1', port: 0, version: 'test', token: TOKEN,
      actionTracker,
      showWindowInactive: () => undefined,
      getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never,
      history: {} as never,
      siteData: {} as never
    })
    const endpoint = await server.start()
    client = new Client({ name: 'unchanged-full-access-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: `Bearer ${TOKEN}` } }
    }))
    const initialControlRevision = actionTracker.controlRevision

    server.setAuthenticationToken(TOKEN)

    expect(actionTracker.controlRevision).toBe(initialControlRevision)
    await expect(client.listTools()).resolves.toHaveProperty('tools')
  })

  it('keeps initialization and tools/list separate from active-client visibility', async () => {
    const manager = {
      listMcpTabGroups: () => [],
      listSavedTabGroups: () => [],
      listWorkspaceForkSources: () => []
    }
    server = new McpHttpServer(manager as never, {
      host: '127.0.0.1', port: 0, version: 'test', token: TOKEN,
      showWindowInactive: () => undefined,
      getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never,
      history: {} as never,
      siteData: {} as never
    })
    const endpoint = await server.start()
    client = new Client({ name: 'private-client-name', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: `Bearer ${TOKEN}` } }
    }))
    await client.listTools()

    const activity = server.getDashboardState().clients[0]
    expect(activity).toMatchObject({ name: 'private-client-name' })
    expect(activity?.initializedAt).toBeTruthy()
    expect(activity?.toolsListedAt).toBeTruthy()
    expect(server.getDashboardState().readiness.checks).toMatchObject({
      initialization: { state: 'client_initialized' },
      advertisedTools: { state: 'tools_advertised' },
      clientVisibility: { state: 'client_visibility_unknown' },
      probe: { state: 'unknown' }
    })

    const response = await fetch(endpoint.replace('/mcp', '/healthz'), {
      headers: { authorization: `Bearer ${TOKEN}` }
    })
    const healthText = await response.text()
    expect(JSON.parse(healthText)).toMatchObject({
      ok: true,
      readiness: { checks: { clientVisibility: { state: 'client_visibility_unknown' } } }
    })
    expect(healthText).not.toContain('private-client-name')
    expect(healthText).not.toContain(TOKEN)
  })
})

describe('MCP tool registration contract', () => {
  it('accepts one registration for every catalog entry', () => {
    expect(() => assertMcpToolRegistrationContract(
      [{ name: 'browser_status' }, { name: 'browser_tabs' }],
      ['browser_status', 'browser_tabs']
    )).not.toThrow()
  })

  it('reports duplicate, missing, and unadvertised registrations together', () => {
    expect(() => assertMcpToolRegistrationContract(
      [{ name: 'browser_status' }, { name: 'browser_tabs' }, { name: 'browser_tabs' }],
      ['browser_status', 'browser_status', 'browser_unknown']
    )).toThrow(
      'duplicate catalog tools: browser_tabs; duplicate registrations: browser_status; missing registration: browser_tabs; unadvertised registration: browser_unknown'
    )
  })
})

describe('MCP capability profile authentication', () => {
  let server: McpHttpServer | undefined
  let client: Client | undefined
  let directory: string | undefined

  afterEach(async () => {
    await client?.close().catch(() => undefined)
    await server?.stop()
    if (directory) await rm(directory, { recursive: true, force: true })
    client = undefined
    server = undefined
    directory = undefined
  })

  async function connectProfile(
    input: Parameters<McpCapabilityProfileStore['create']>[0],
    now: (() => Date) | undefined = () => new Date(),
    overrides: {
      manager?: Record<string, unknown>
      bookmarks?: Record<string, unknown>
      history?: Record<string, unknown>
      humanWaiting?: Record<string, unknown>
      auditReceipts?: Record<string, unknown>
      onTabActivity?: (...args: unknown[]) => void
    } = {}
  ) {
    directory = await mkdtemp(join(tmpdir(), 'hronaut-capability-server-'))
    const profiles = new McpCapabilityProfileStore(join(directory, 'profiles.json'), now ?? (() => new Date()))
    await profiles.load()
    const created = await profiles.create(input)
    const showWindowInactive = () => undefined
    const manager = overrides.manager ?? {
      listMcpTabGroups: () => [],
      listSavedTabGroups: () => [],
      listWorkspaceForkSources: () => []
    }
    server = new McpHttpServer(manager as never, {
      host: '127.0.0.1', port: 0, version: 'test', token: TOKEN, capabilityProfiles: profiles,
      showWindowInactive, getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: (overrides.bookmarks ?? {}) as never,
      history: (overrides.history ?? {}) as never,
      siteData: {} as never,
      humanWaiting: overrides.humanWaiting as never,
      auditReceipts: overrides.auditReceipts as never,
      ...(overrides.onTabActivity ? { onTabActivity: overrides.onTabActivity } : {})
    })
    const endpoint = await server.start()
    client = new Client({ name: 'restricted-client', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: `Bearer ${created.credential}` } }
    }))
    return { created, profiles, showWindowInactive }
  }

  it.each(['browser_status', 'browser_tabs'] as const)('omits retained condition details from restricted %s projections', async name => {
    const tabId = '01912345-6790-7abc-8def-0123456789ab'
    const workspace = { id: WORKSPACE_ID, name: 'Condition privacy', contextClass: 'standard' }
    const tab = { id: tabId, title: 'Fixture', url: 'https://allowed.example/', mcpGroupId: WORKSPACE_ID,
      networkConditionState: { application: 'unknown', retainedRules: [{ id: 'private-rule-id-canary', urlPattern: 'https://private-path-canary.test/token-canary', response: { headerNames: ['private-header-canary'] } }] } }
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      beginWorkspaceContinuityAction: () => () => undefined,
      getMcpGroupState: () => ({ activeTabId: tabId, tabs: [tab], closedTabs: [tab], mcpTabGroups: [workspace], savedTabGroups: [] })
    }
    await connectProfile({ name: 'State reader', allowedTools: ['browser_workspaces', name], operationClasses: ['read', 'browser-state'] }, undefined, { manager })
    expect((await client!.listTools()).tools.map(tool => tool.name)).not.toContain('browser_network_routes')
    expect((await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Condition privacy' } })).isError).not.toBe(true)
    const result = await client!.callTool({ name, arguments: { workspaceId: WORKSPACE_ID } })
    expect(result.isError, JSON.stringify(result)).not.toBe(true)
    const serialized = JSON.stringify(result)
    for (const privateValue of ['private-rule-id-canary', 'private-path-canary', 'token-canary', 'private-header-canary', 'retainedRules']) expect(serialized).not.toContain(privateValue)
    const content = (result.content as Array<{ type: string; text?: string }>).find(item => item.type === 'text')!
    const value = JSON.parse(content.text!)
    const tabs = name === 'browser_tabs' ? value : [...value.tabs, ...value.closedTabs]
    for (const projected of tabs) expect(projected.networkConditionState).toEqual({ application: 'unknown', retainedRuleCount: 1 })
    expect(manager.getMcpGroupState().tabs[0]!.networkConditionState.retainedRules).toHaveLength(1)
  })

  it.each(['revoke', 'origin'] as const)('withholds compact tab discovery after capability %s during audit settlement', async change => {
    const tabId = '01912345-6790-7abc-8def-0123456789ab'
    const workspace = { id: WORKSPACE_ID, name: 'Discovery', contextClass: 'standard' }
    let origin = 'https://allowed.example'
    let revoke = async (): Promise<void> => undefined
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      beginWorkspaceContinuityAction: () => () => undefined,
      getMcpDiscoveryTabs: () => [{ id: tabId, title: 'Private discovery canary', url: origin + '/' }],
      getMcpGroupState: () => ({ activeTabId: tabId, tabs: [{ id: tabId, title: 'Private discovery canary', url: origin + '/' }] })
    }
    const auditReceipts = { execute: async (_id: string, request: { toolName: string; operation(): Promise<unknown> }) => {
      const result = await request.operation()
      if (request.toolName === 'browser_tabs') {
        if (change === 'revoke') await revoke()
        else origin = 'https://outside.example'
      }
      return result
    } }
    const profile = await connectProfile({ name: 'Tab reader', allowedTools: ['browser_workspaces', 'browser_tabs'], operationClasses: ['read', 'browser-state'], origins: [origin] }, undefined, { manager, auditReceipts })
    revoke = () => profile.profiles.revoke(profile.created.profile.id).then(() => undefined)
    expect((await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Discovery' } })).isError).not.toBe(true)
    const result = await client!.callTool({ name: 'browser_tabs', arguments: { workspaceId: WORKSPACE_ID, search: {} } })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('Private discovery canary')
  })

  for (const boundary of ['human-decision', 'audit-receipt'] as const) {
    it.each(['clear', 'edit', 'close', 'origin', 'revoke'] as const)(`discards video pixels after %s during final ${boundary}`, async change => {
      const tabId = '01912345-6790-7abc-8def-0123456789ab'
      const workspace = { id: WORKSPACE_ID, name: 'Synthetic video', contextClass: 'standard' }
      const source = Object.freeze({ workspaceId: WORKSPACE_ID, tabId, origin: 'https://allowed.example' })
      let dispatched = false, present = true, revision = 1, open = true
      let origin: string = source.origin
      let revoke = async (): Promise<void> => undefined
      const discard = vi.fn()
      const invalidate = async () => {
        await new Promise<void>(resolve => setImmediate(resolve))
        if (change === 'clear') present = false
        if (change === 'edit') revision += 1
        if (change === 'close') open = false
        if (change === 'origin') origin = 'https://other.example'
        if (change === 'revoke') await revoke()
      }
      const manager = {
        listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
        createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
        isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
        requireWorkspaceContinuityDispatch: () => undefined, beginWorkspaceContinuityAction: vi.fn(() => () => undefined),
        requireTabInMcpGroup: () => tabId, tabBelongsToMcpGroup: () => open,
        getMcpGroupState: () => ({ activeTabId: tabId, tabs: open ? [{ id: tabId, url: origin + '/' }] : [] }),
        inspectVideo: async (_input: unknown, authorize: (binding: typeof source) => void) => {
          const assertCurrent = () => { if (!present || revision !== 1 || !open || origin !== source.origin) throw Error('Video invalidated'); authorize(source) }
          assertCurrent(); dispatched = true
          return { report: { status: 'sheet' }, image: Buffer.from('synthetic-pixels'), assertCurrent, discard }
        }
      }
      const humanWaiting = { requireDispatch: async () => { if (dispatched && boundary === 'human-decision') await invalidate() } }
      const auditReceipts = { execute: async (_id: string, request: { operation(): Promise<unknown> }) => { const result = await request.operation(); if (dispatched && boundary === 'audit-receipt') await invalidate(); return result } }
      const profile = await connectProfile({ name: 'Video reader', allowedTools: ['browser_workspaces', 'browser_video'], operationClasses: ['read', 'browser-state'], origins: [source.origin] }, undefined, { manager, humanWaiting, ...(boundary === 'audit-receipt' ? { auditReceipts } : {}) })
      revoke = async () => { await profile.profiles.revoke(profile.created.profile.id) }
      expect((await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Synthetic' } })).isError).not.toBe(true)
      const result = await client!.callTool({ name: 'browser_video', arguments: { workspaceId: WORKSPACE_ID, tabId, action: 'inspect', recordingId: crypto.randomUUID(), expectedRevision: 1, startMs: 0, endMs: 100, maxFrames: 1 } })
      expect(dispatched).toBe(true)
      expect(manager.beginWorkspaceContinuityAction).toHaveBeenCalledWith(WORKSPACE_ID, true)
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).not.toContain(Buffer.from('synthetic-pixels').toString('base64'))
      expect((result.content as { type: string }[]).some(item => item.type === 'image')).toBe(false)
      expect(discard).toHaveBeenCalledOnce()
    })
  }

  it.each(['get', 'stop', 'clear'] as const)('binds lifecycle %s to stored origin through MCP', async action => {
    const tabId = '01912345-6790-7abc-8def-0123456789ab'
    const workspace = { id: WORKSPACE_ID, name: 'Synthetic capture', contextClass: 'standard' }
    let capturedOrigin = 'https://private.example'
    const effect = vi.fn()
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      requireWorkspaceContinuityDispatch: () => undefined, beginWorkspaceContinuityAction: vi.fn((_workspaceId: string, _readOnly: boolean) => () => undefined),
      requireTabInMcpGroup: () => tabId, tabBelongsToMcpGroup: () => true,
      getMcpGroupState: () => ({ activeTabId: tabId, tabs: [{ id: tabId, url: 'https://allowed.example/' }] }),
      pwaLifecycle: async (_options: unknown, validate: (origin: string) => void) => {
        validate(capturedOrigin)
        effect()
        return { origin: capturedOrigin, events: ['synthetic-evidence'] }
      }
    }
    await connectProfile({ name: 'Capture reader', allowedTools: ['browser_workspaces', 'browser_pwa_lifecycle'],
      operationClasses: ['read', 'browser-state'], origins: ['https://allowed.example'] }, undefined, { manager })
    expect((await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Synthetic' } })).isError).not.toBe(true)
    const args = { workspaceId: WORKSPACE_ID, tabId, action }
    const denied = await client!.callTool({ name: 'browser_pwa_lifecycle', arguments: args })
    expect(denied.isError).toBe(true)
    expect(effect).not.toHaveBeenCalled()
    expect(JSON.stringify(denied)).not.toContain('private.example')
    capturedOrigin = 'https://allowed.example'
    const allowed = await client!.callTool({ name: 'browser_pwa_lifecycle', arguments: args })
    expect(allowed.isError).not.toBe(true)
    expect(effect).toHaveBeenCalledOnce()
    expect(JSON.stringify(allowed)).toContain('synthetic-evidence')
    // Reading the recorded lifecycle is a read for the workspace's continuity; stopping or clearing the recording is not.
    expect(manager.beginWorkspaceContinuityAction).toHaveBeenLastCalledWith(WORKSPACE_ID, action === 'get')
  })

  // An agent that called browser_zoom to see a tab's zoom reset the person's zoom for the site, and a read of the zoom
  // counted as a change in the workspace's activity, audit and continuity, holding up the agent that held its lease.
  it.each([{}, { action: 'get' }])('reads the zoom as a read for browser_zoom %j, and keeps a read-only agent from changing it', async extra => {
    const tabId = '01912345-6790-7abc-8def-0123456789ab'
    const workspace = { id: WORKSPACE_ID, name: 'Synthetic zoom', contextClass: 'standard' }
    const page = { isDestroyed: () => false, getZoomFactor: () => 1.5, setZoomFactor: vi.fn() }
    const beginWorkspaceContinuityAction = vi.fn((_workspaceId: string, _readOnly: boolean) => () => undefined)
    const onTabActivity = vi.fn()
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      requireWorkspaceContinuityDispatch: () => undefined, beginWorkspaceContinuityAction,
      requireTabInMcpGroup: () => tabId, tabBelongsToMcpGroup: () => true, wakeTab: async () => undefined,
      getMcpGroupState: () => ({ activeTabId: tabId, tabs: [{ id: tabId, url: 'https://allowed.example/' }] }),
      tabs: new Map([[tabId, { id: tabId, url: 'https://allowed.example/', webContents: page, zoomIsolated: true }]]), activeTabId: tabId,
      // What resuming the workspace touches, as a read-only agent picks up a workspace it was handed.
      pwaLifecycleRecorder: { interruptWorkspace: () => undefined }, downloadController: { advanceWorkspaceObservationGeneration: () => undefined },
    }
    await connectProfile(mcpCapabilityProfileInputFromPreset({ name: 'Zoom reader', preset: 'read-only' }), undefined, { manager, onTabActivity })
    const resumed = await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'resume', workspaceId: WORKSPACE_ID, resumeKey: manager.mcpWorkspaceResumeKey() } })
    expect(resumed.isError, JSON.stringify(resumed)).not.toBe(true)
    beginWorkspaceContinuityAction.mockClear()
    const read = await client!.callTool({ name: 'browser_zoom', arguments: { workspaceId: WORKSPACE_ID, tabId, ...extra } })
    expect(read.isError, JSON.stringify(read)).not.toBe(true)
    expect(JSON.parse((read.content as Array<{ text: string }>)[0]!.text)).toEqual({ tabId, zoomPercent: 150, zoomIsolated: true })
    expect(beginWorkspaceContinuityAction).toHaveBeenCalledExactlyOnceWith(WORKSPACE_ID, true)
    const finished = onTabActivity.mock.calls.map(([activity]) => activity as { phase: string; result?: { effects: string } })
      .find(activity => activity.phase === 'finished')
    expect(finished?.result?.effects).toBe('none')

    for (const change of [{ action: 'reset' }, { action: 'set', percent: 125 }]) {
      const refused = await client!.callTool({ name: 'browser_zoom', arguments: { workspaceId: WORKSPACE_ID, tabId, ...change } })
      expect(refused.isError).toBe(true)
    }
    expect(page.setZoomFactor).not.toHaveBeenCalled()
  })

  it.each(['human-decision', 'audit-receipt'] as const)('discards lifecycle evidence after expiry during final %s await', async boundary => {
    let now = new Date('2026-09-11T12:00:00.000Z')
    let dispatched = false
    const expire = () => { now = new Date('2026-09-11T12:02:00.000Z') }
    const tabId = '01912345-6790-7abc-8def-0123456789ab'
    const workspace = { id: WORKSPACE_ID, name: 'Synthetic capture', contextClass: 'standard' }
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      requireWorkspaceContinuityDispatch: () => undefined, beginWorkspaceContinuityAction: () => () => undefined,
      requireTabInMcpGroup: () => tabId, tabBelongsToMcpGroup: () => true,
      getMcpGroupState: () => ({ activeTabId: tabId, tabs: [{ id: tabId, url: 'https://allowed.example/' }] }),
      pwaLifecycle: async (_options: unknown, validate: (origin: string) => void) => {
        validate('https://allowed.example')
        dispatched = true
        return { events: ['synthetic-retained-evidence'] }
      }
    }
    const humanWaiting = { requireDispatch: async () => { if (dispatched && boundary === 'human-decision') expire() } }
    const auditReceipts = { execute: async (_workspaceId: string, request: { operation(): Promise<unknown> }) => {
      const result = await request.operation()
      if (dispatched && boundary === 'audit-receipt') expire()
      return result
    } }
    const onTabActivity = vi.fn()
    await connectProfile({ name: 'Expiring capture reader', allowedTools: ['browser_workspaces', 'browser_pwa_lifecycle'],
      operationClasses: ['read', 'browser-state'], origins: ['https://allowed.example'], expiresAt: '2026-09-11T12:01:00.000Z'
    }, () => now, { manager, humanWaiting, onTabActivity, ...(boundary === 'audit-receipt' ? { auditReceipts } : {}) })
    expect((await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Synthetic' } })).isError).not.toBe(true)
    const result = await client!.callTool({ name: 'browser_pwa_lifecycle', arguments: { workspaceId: WORKSPACE_ID, tabId, action: 'get' } })
    expect(dispatched).toBe(true)
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain('synthetic-retained-evidence')
    // The withheld call's activity ends as failed instead of staying shown as running.
    expect(onTabActivity.mock.calls.map(([activity]) => (activity as { phase: string }).phase)).toEqual(['started', 'failed'])
  })

  it.each([false, true])('classifies semantic selection after outer capability expiry with submitted=%s', async submitted => {
    let now = new Date('2026-09-11T12:00:00.000Z')
    const tabId = '01912345-6790-7abc-8def-0123456789ab'
    const workspace = { id: WORKSPACE_ID, name: 'Selection', contextClass: 'standard' }
    const dispose = vi.fn()
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      createMcpTabGroup: async () => workspace, mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`,
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      requireWorkspaceContinuityDispatch: () => undefined, beginWorkspaceContinuityAction: () => () => undefined,
      requireTabInMcpGroup: () => tabId, tabBelongsToMcpGroup: () => true,
      getMcpGroupState: () => ({ activeTabId: tabId, tabs: [{ id: tabId, url: 'https://allowed.example/' }] }),
      wakeTab: vi.fn(),
      select: vi.fn(async (_input: unknown, validate: (context: () => void) => void, retain: (authority: { validate: () => void; dispose: () => void }) => void, mark: () => void) => {
        retain({ validate: () => validate(() => undefined), dispose })
        validate(() => undefined)
        if (!submitted) return { ok: false, status: 'REJECTED', effects: 'none', retrySafe: false }
        mark()
        return { ok: true, status: 'SELECTED', semantic: true, selectedCount: 1 }
      })
    }
    const auditReceipts = { execute: async (_id: string, request: { toolName: string; operation(): Promise<unknown> }) => {
      const result = await request.operation()
      if (request.toolName === 'browser_select') now = new Date('2026-09-11T12:02:00.000Z')
      return result
    } }
    await connectProfile({ name: 'Expiring selection', allowedTools: ['browser_workspaces', 'browser_select'],
      operationClasses: ['read', 'browser-state', 'interact'], origins: ['https://allowed.example'], expiresAt: '2026-09-11T12:01:00.000Z'
    }, () => now, { manager, auditReceipts })
    expect((await client!.callTool({ name: 'browser_workspaces', arguments: { action: 'create', name: 'Selection' } })).isError).not.toBe(true)
    const result = await client!.callTool({ name: 'browser_select', arguments: { workspaceId: WORKSPACE_ID, tabId, selector: '#choices', values: ['private-canary'] } })
    expect(manager.select, JSON.stringify(result)).toHaveBeenCalledOnce()
    expect(dispose).toHaveBeenCalledOnce()
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toMatchObject({ status: submitted ? 'OUTCOME_UNKNOWN' : 'NOT_DISPATCHED', effects: submitted ? 'possible' : 'none', retrySafe: false, permission: 'denied', policyDecision: { reasonCode: 'PROFILE_EXPIRED' } })
    expect(JSON.stringify(result)).not.toContain('private-canary')
    expect(server!.getDashboardState().recentActivity.find(item => item.toolName === 'browser_select')?.result).toMatchObject({ dispatch: submitted ? 'dispatched' : 'not-dispatched', effects: submitted ? 'possible' : 'none' })
  })

  it('filters the catalog and denies a tool call independently of annotations', async () => {
    await connectProfile({
      name: 'Status only', allowedTools: ['browser_status'], operationClasses: ['read']
    })

    expect((await client!.listTools()).tools.map(tool => tool.name)).toEqual(['browser_status'])
    await expect(client!.callTool({ name: 'browser_show', arguments: {} })).resolves.toMatchObject({
      isError: true,
      content: [{ type: 'text', text: expect.stringMatching(/not found|disabled/i) }]
    })
  })

  it('enforces action restrictions after schema defaults are applied', async () => {
    await connectProfile({
      name: 'Workspace reader', allowedTools: ['browser_workspaces'],
      allowedActions: { browser_workspaces: ['list'] }, operationClasses: ['read']
    })

    await expect(client!.callTool({ name: 'browser_workspaces', arguments: {} })).resolves.toMatchObject({
      content: [{ type: 'text', text: '[]' }]
    })
    await expect(client!.callTool({
      name: 'browser_workspaces', arguments: { action: 'create', name: 'Denied workspace' }
    })).resolves.toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'MCP capability denied this operation: ACTION_NOT_ALLOWED at action.' }],
      structuredContent: {
        status: 'POLICY_REJECTED', reason: 'ACTION_NOT_ALLOWED',
        dispatch: 'not-dispatched', effects: 'none', postcondition: 'not-established',
        reconciliationRequired: false,
        policyDecision: {
          decision: 'denied', reasonCode: 'ACTION_NOT_ALLOWED', firstDenyingRule: 'action',
          phase: 'admission', route: 'direct', lineageDepth: 1,
          request: {
            tool: 'browser_workspaces', action: 'create', operationClass: 'browser-state',
            workspace: 'missing', origins: 'none', arguments: 'supplied'
          },
          permission: 'denied', dispatch: 'not-established', postcondition: 'not-established'
        }
      }
    })
  })

  it('enforces exact argument constraints after schema defaults without exposing values or hashes', async () => {
    const digest = mcpCapabilityArgumentValueDigest('list')
    await connectProfile({
      name: 'Exact workspace listing',
      allowedTools: ['browser_workspaces'],
      allowedActions: { browser_workspaces: ['list', 'list-fork-sources'] },
      operationClasses: ['read'],
      argumentValueDigests: { 'browser_workspaces.action': [digest] }
    })

    await expect(client!.callTool({ name: 'browser_workspaces', arguments: {} })).resolves.toMatchObject({
      content: [{ type: 'text', text: '[]' }]
    })
    const denied = await client!.callTool({
      name: 'browser_workspaces', arguments: { action: 'list-fork-sources' }
    })
    expect(denied).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'MCP capability denied this operation: ARGUMENT_NOT_ALLOWED at argument.' }],
      structuredContent: {
        status: 'POLICY_REJECTED', reason: 'ARGUMENT_NOT_ALLOWED',
        policyDecision: {
          firstDenyingRule: 'argument',
          request: { arguments: 'supplied' }
        }
      }
    })
    expect(JSON.stringify(denied)).not.toContain(digest)
  })

  it('invalidates an active transport after profile revocation', async () => {
    const { created, profiles } = await connectProfile({
      name: 'Revocable status', allowedTools: ['browser_status'], operationClasses: ['read']
    })
    await client!.listTools()

    await profiles.revoke(created.profile.id)

    await expect(client!.listTools()).rejects.toThrow()
  })

  it('rejects workspace and origin mismatches through a real client', async () => {
    await connectProfile({
      name: 'Scoped navigator', allowedTools: ['browser_new_tab'], operationClasses: ['navigate'],
      workspaceIds: [WORKSPACE_ID], origins: ['https://allowed.example']
    })

    for (const arguments_ of [
      { workspaceId: OTHER_WORKSPACE_ID, url: 'https://allowed.example/page' },
      { workspaceId: WORKSPACE_ID, url: 'https://denied.example/page' }
    ]) {
      const result = await client!.callTool({ name: 'browser_new_tab', arguments: arguments_ })
      expect(result).toMatchObject({
        isError: true,
        content: [{ type: 'text', text: expect.stringMatching(/^MCP capability denied this operation: [A-Z_]+ at (?:workspace|origin)\.$/) }]
      })
      expect(JSON.stringify(result)).not.toContain('denied.example')
      expect(JSON.stringify(result)).not.toContain(WORKSPACE_ID)
      expect(JSON.stringify(result)).not.toContain(OTHER_WORKSPACE_ID)
    }
  })

  it('invalidates an active transport when its profile expires', async () => {
    let current = new Date('2026-09-11T12:00:00.000Z')
    await connectProfile({
      name: 'Expiring status', allowedTools: ['browser_status'], operationClasses: ['read'],
      expiresAt: '2026-09-11T12:01:00.000Z'
    }, () => current)
    await client!.listTools()

    current = new Date('2026-09-11T12:01:00.000Z')

    await expect(client!.listTools()).rejects.toThrow()
  })

  it('filters global bookmarks and history and rejects indirect out-of-scope destinations', async () => {
    const workspace = { id: WORKSPACE_ID, name: 'Scoped', tabs: [] }
    const manager = {
      listMcpTabGroups: () => [workspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => workspace,
      requireWorkspaceContinuityDispatch: () => undefined,
      beginWorkspaceContinuityAction: () => () => undefined,
      getMcpGroupState: () => ({ tabs: [] }),
      createMcpTabGroup: vi.fn(async () => workspace),
      newAgentTab: vi.fn(async ({ url }: { url: string }) => ({ url })),
      mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`
    }
    const bookmarks = {
      list: () => [
        { id: 'allowed-bookmark', title: 'Allowed', url: 'https://allowed.example/page' },
        { id: 'private-bookmark', title: 'Private', url: 'https://private.example/account' }
      ]
    }
    const clearHistory = vi.fn(async () => [])
    const history = {
      list: () => [
        { id: 'allowed-history', title: 'Allowed', url: 'https://allowed.example/page' },
        { id: 'private-history', title: 'Private', url: 'https://private.example/account' }
      ],
      clear: clearHistory
    }
    await connectProfile({
      name: 'Origin reader',
      allowedTools: ['browser_workspaces', 'browser_bookmarks', 'browser_visit_history'],
      operationClasses: ['read', 'browser-state'], origins: ['https://allowed.example']
    }, undefined, { manager, bookmarks, history })
    await expect(client!.callTool({
      name: 'browser_workspaces', arguments: { action: 'create', name: 'Scoped' }
    })).resolves.not.toMatchObject({ isError: true })

    const bookmarkList = await client!.callTool({
      name: 'browser_bookmarks', arguments: { workspaceId: WORKSPACE_ID, action: 'list' }
    })
    expect(bookmarkList).not.toMatchObject({ isError: true })
    expect(bookmarkList).toMatchObject({ content: [{
      type: 'text',
      text: JSON.stringify([{ id: 'allowed-bookmark', title: 'Allowed', url: 'https://allowed.example/page' }], null, 2)
    }] })
    const historyList = await client!.callTool({
      name: 'browser_visit_history', arguments: { workspaceId: WORKSPACE_ID, action: 'list' }
    })
    expect(historyList).not.toMatchObject({ isError: true })
    expect(historyList).toMatchObject({ content: [{
      type: 'text',
      text: JSON.stringify([{ id: 'allowed-history', title: 'Allowed', url: 'https://allowed.example/page' }], null, 2)
    }] })

    for (const [name, id] of [
      ['browser_bookmarks', 'private-bookmark'], ['browser_visit_history', 'private-history']
    ] as const) {
      await expect(client!.callTool({ name, arguments: { workspaceId: WORKSPACE_ID, action: 'open', id } }))
        .resolves.toMatchObject({ isError: true })
    }
    expect(manager.newAgentTab).not.toHaveBeenCalled()
    await expect(client!.callTool({
      name: 'browser_visit_history', arguments: { workspaceId: WORKSPACE_ID, action: 'clear' }
    })).resolves.toMatchObject({ isError: true })
    expect(clearHistory).not.toHaveBeenCalled()
  })

  it('intersects workspace storage transfers with the profile origin scope', async () => {
    const defaultWorkspace = { id: OTHER_WORKSPACE_ID, name: 'Default', tabs: [] }
    const createdWorkspace = { id: WORKSPACE_ID, name: 'Fork', tabs: [] }
    const createMcpTabGroup = vi.fn(async () => createdWorkspace)
    const transferWorkspaceStorage = vi.fn(async () => ({ copied: true }))
    const manager = {
      listMcpTabGroups: () => [defaultWorkspace, createdWorkspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      isWorkspaceAgentAccessible: () => true, requireMcpTabGroup: () => createdWorkspace,
      requireWorkspaceContinuityDispatch: () => undefined,
      beginWorkspaceContinuityAction: () => () => undefined,
      createMcpTabGroup, transferWorkspaceStorage,
      mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`
    }
    await connectProfile({
      name: 'Scoped fork', allowedTools: ['browser_workspaces'], operationClasses: ['browser-state'],
      origins: ['https://allowed.example']
    }, undefined, { manager })

    await expect(client!.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'create', name: 'Fork', storage: 'fork-workspace', sourceWorkspaceId: OTHER_WORKSPACE_ID }
    })).resolves.not.toMatchObject({ isError: true })
    expect(createMcpTabGroup).toHaveBeenCalledWith(
      'Fork', undefined, 'fork-workspace', { origins: ['https://allowed.example'] }, true, undefined, OTHER_WORKSPACE_ID, undefined, 'standard'
    )
    createMcpTabGroup.mockClear()
    await expect(client!.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'create', name: 'Denied', storage: 'fork-workspace', sourceWorkspaceId: OTHER_WORKSPACE_ID, origins: ['https://private.example'] }
    })).resolves.toMatchObject({ isError: true })
    expect(createMcpTabGroup).not.toHaveBeenCalled()
  })

  it('rechecks revocation after an awaited gate immediately before a workspace mutation', async () => {
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const gateEntered = vi.fn()
    const defaultWorkspace = { id: OTHER_WORKSPACE_ID, name: 'Default', tabs: [] }
    const createMcpTabGroup = vi.fn(async () => ({ id: WORKSPACE_ID, tabs: [] }))
    const manager = {
      listMcpTabGroups: () => [defaultWorkspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      isWorkspaceAgentAccessible: () => true, requireWorkspaceContinuityDispatch: () => undefined,
      beginWorkspaceContinuityAction: () => () => undefined,
      createMcpTabGroup,
      mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`
    }
    const humanWaiting = {
      requireDispatch: vi.fn(async () => { gateEntered(); await gate })
    }
    const { created, profiles } = await connectProfile({
      name: 'Revocable fork', allowedTools: ['browser_workspaces'], operationClasses: ['browser-state']
    }, undefined, { manager, humanWaiting })

    const call = client!.callTool({
      name: 'browser_workspaces', arguments: { action: 'create', name: 'Fork', storage: 'fork-workspace', sourceWorkspaceId: OTHER_WORKSPACE_ID }
    })
    await vi.waitFor(() => expect(gateEntered).toHaveBeenCalled())
    await profiles.revoke(created.profile.id)
    release()

    await expect(call).resolves.toMatchObject({ isError: true })
    expect(createMcpTabGroup).not.toHaveBeenCalled()
  })

  it('rechecks expiry after an awaited gate immediately before a workspace mutation', async () => {
    let current = new Date('2026-09-11T12:00:00.000Z')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const gateEntered = vi.fn()
    const defaultWorkspace = { id: OTHER_WORKSPACE_ID, name: 'Default', tabs: [] }
    const createMcpTabGroup = vi.fn(async () => ({ id: WORKSPACE_ID, tabs: [] }))
    const manager = {
      listMcpTabGroups: () => [defaultWorkspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      isWorkspaceAgentAccessible: () => true, requireWorkspaceContinuityDispatch: () => undefined,
      beginWorkspaceContinuityAction: () => () => undefined,
      createMcpTabGroup,
      mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`
    }
    const humanWaiting = {
      requireDispatch: vi.fn(async () => { gateEntered(); await gate })
    }
    await connectProfile({
      name: 'Expiring fork', allowedTools: ['browser_workspaces'], operationClasses: ['browser-state'],
      expiresAt: '2026-09-11T12:01:00.000Z'
    }, () => current, { manager, humanWaiting })

    const call = client!.callTool({
      name: 'browser_workspaces', arguments: { action: 'create', name: 'Fork', storage: 'fork-workspace', sourceWorkspaceId: OTHER_WORKSPACE_ID }
    })
    await vi.waitFor(() => expect(gateEntered).toHaveBeenCalled())
    current = new Date('2026-09-11T12:01:00.000Z')
    release()

    await expect(call).resolves.toMatchObject({ isError: true })
    expect(createMcpTabGroup).not.toHaveBeenCalled()
  })

  it('reports an unknown outcome when revocation races an in-flight workspace mutation', async () => {
    let release!: () => void
    const mutation = new Promise<void>(resolve => { release = resolve })
    const mutationEntered = vi.fn()
    const defaultWorkspace = { id: OTHER_WORKSPACE_ID, name: 'Default', tabs: [] }
    const createdWorkspace = { id: WORKSPACE_ID, name: 'Fork', tabs: [] }
    const manager = {
      listMcpTabGroups: () => [defaultWorkspace], listSavedTabGroups: () => [], listWorkspaceForkSources: () => [],
      isWorkspaceAgentAccessible: () => true, requireWorkspaceContinuityDispatch: () => undefined,
      beginWorkspaceContinuityAction: () => () => undefined,
      createMcpTabGroup: vi.fn(async () => { mutationEntered(); await mutation; return createdWorkspace }),
      mcpWorkspaceResumeKey: () => `hrw1_${'a'.repeat(43)}`
    }
    const { created, profiles } = await connectProfile({
      name: 'Revocable mutation', allowedTools: ['browser_workspaces'], operationClasses: ['browser-state']
    }, undefined, { manager })

    const call = client!.callTool({
      name: 'browser_workspaces', arguments: { action: 'create', name: 'Fork', storage: 'fork-workspace', sourceWorkspaceId: OTHER_WORKSPACE_ID }
    })
    await vi.waitFor(() => expect(mutationEntered).toHaveBeenCalled())
    await profiles.revoke(created.profile.id)
    release()

    await expect(call).resolves.toMatchObject({
      isError: true,
      structuredContent: {
        status: 'OUTCOME_UNKNOWN', effects: 'possible', retrySafe: false,
        permission: 'denied', dispatch: 'dispatched', postcondition: 'unknown',
        reconciliationRequired: true,
        policyDecision: {
          decision: 'denied', reasonCode: 'GRANT_REVISION_CHANGED', firstDenyingRule: 'grant',
          phase: 'active-dispatch'
        }
      }
    })
  })

  it('consumes a one-use profile only when a tool dispatches', async () => {
    const { profiles, created } = await connectProfile({
      name: 'List once', allowedTools: ['browser_workspaces'],
      allowedActions: { browser_workspaces: ['list'] }, operationClasses: ['read'], maxUses: 1
    })
    await client!.listTools()
    expect(profiles.list()[0]?.useCount).toBe(0)

    await expect(client!.callTool({ name: 'browser_workspaces', arguments: {} })).resolves.toMatchObject({
      content: [{ type: 'text', text: '[]' }]
    })
    expect(profiles.list()[0]?.useCount).toBe(1)
    expect(profiles.authenticate(created.credential)).toBeNull()
    await expect(client!.callTool({ name: 'browser_workspaces', arguments: {} })).rejects.toThrow()
  })
})
