import { RetainedBrowserWorkspaceError } from '../src/main/browser/workspace-errors.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { McpHttpServer } from '../src/main/mcp/server.js'

// The fake browser below stubs the functions its tool calls go through; these reach its stubs.
vi.mock('../src/main/browser/workspace-continuity/workspace-continuity.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-continuity/workspace-continuity.js')>(),
  beginWorkspaceContinuityAction: (browser: { beginWorkspaceContinuityAction: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.beginWorkspaceContinuityAction(...args),
  requireWorkspaceContinuityDispatch: (browser: { requireWorkspaceContinuityDispatch: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityDispatch(...args),
  requireWorkspaceContinuityReview: (browser: { requireWorkspaceContinuityReview: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireWorkspaceContinuityReview(...args),
  inspectWorkspaceContinuity: (browser: { inspectWorkspaceContinuity: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.inspectWorkspaceContinuity(...args),
  suspendWorkspaceContinuity: (browser: { suspendWorkspaceContinuity: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.suspendWorkspaceContinuity(...args)
}))
vi.mock('../src/main/browser/agent-page-actions/click.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/agent-page-actions/click.js')>(),
  click: (browser: { click: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.click(...args)
}))
vi.mock('../src/main/browser/page-snapshots/page-snapshots.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-snapshots/page-snapshots.js')>(),
  findSnapshot: (browser: { findSnapshot: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.findSnapshot(...args),
  setSnapshotBaseline: (browser: { setSnapshotBaseline: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.setSnapshotBaseline(...args),
  snapshotDelta: (browser: { snapshotDelta: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.snapshotDelta(...args),
  snapshotDetails: (browser: { snapshotDetails: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.snapshotDetails(...args)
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
  renameMcpTabGroup: (browser: { renameMcpTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.renameMcpTabGroup(...args),
  requireMcpTabGroup: (browser: { requireMcpTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.requireMcpTabGroup(...args)
}))
vi.mock('../src/main/browser/workspace-archive/workspace-archive.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-archive/workspace-archive.js')>(),
  saveAndCloseTabGroup: (browser: { saveAndCloseTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.saveAndCloseTabGroup(...args),
  deleteSavedTabGroup: (browser: { deleteSavedTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.deleteSavedTabGroup(...args),
  restoreSavedTabGroup: (browser: { restoreSavedTabGroup: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.restoreSavedTabGroup(...args)
}))
// A fake browser that stubs no pause answers has no paused or taken-over tab.
vi.mock('../src/main/browser/agent-pause/agent-pause.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/agent-pause/agent-pause.js')>(),
  isTabAgentPaused: (browser: { isTabAgentPaused?: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.isTabAgentPaused?.(...args) ?? false,
  hasPausedAgentTab: (browser: { hasPausedAgentTab?: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.hasPausedAgentTab?.(...args) ?? false,
  isTabTakenOver: (browser: { isTabTakenOver?: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.isTabTakenOver?.(...args) ?? false
}))

const ownId = '01912345-6789-7abc-8def-0123456789ab'
const targetId = '01912345-6790-7abc-8def-0123456789ab'
const sourceId = '01912345-6789-7abc-8def-0123456789ac'
const key = `hrw1_${'R'.repeat(43)}`
const parsed = (result: CallToolResult): unknown => JSON.parse(result.content.find((entry) => entry.type === 'text')!.text)
const forkOnly = <T extends { id: string }>(source: T) => ({
  ...source, forkOnly: true,
  forkWith: { action: 'create', storage: 'fork-workspace', sourceWorkspaceId: source.id }
})

describe('MCP workspace fork sources and direct access', () => {
  let server: McpHttpServer
  let client: Client
  afterEach(async () => { await client?.close(); await server?.stop() })

  async function setup(beforeAuditOperation?: () => void, assertAutomationAccess?: () => void, toolSet: 'essentials' | 'qa' = 'essentials') {
    let accessible = true
    let humanInteractionGeneration = 0
    let navigationGeneration = 1
    let observationGeneration = 1
    let url = 'https://trusted.example/account'
    const workspace = {
      id: ownId,
      name: 'Task',
      agentAccess: true,
      contextClass: 'standard' as 'standard' | 'public-observer'
    }
    const source = { id: sourceId, name: 'Private human workspace', color: 'purple', archived: true, agentAccess: false }
    const manager = {
      suspendWorkspaceContinuity: vi.fn(),
      inspectWorkspaceContinuity: vi.fn(async () => ({ status: 'BLOCKED', suspended: true })),
      requireWorkspaceContinuityReview: vi.fn(async () => true),
      requireWorkspaceContinuityDispatch: vi.fn(),
      beginWorkspaceContinuityAction: vi.fn(() => vi.fn()),
      createMcpTabGroup: vi.fn(async (
        _name: string,
        _color?: string,
        _storage?: string,
        _origins?: string[],
        _allowDuplicateName?: boolean,
        _navigationPolicy?: unknown,
        _sourceWorkspaceId?: string,
        _description?: string,
        contextClass?: 'standard' | 'public-observer'
      ) => {
        workspace.contextClass = contextClass ?? 'standard'
        return workspace
      }),
      listWorkspaceForkSources: vi.fn(() => [source]),
      listMcpTabGroups: vi.fn(() => [workspace]),
      listSavedTabGroups: vi.fn(() => [workspace]),
      captureWorkspaceObservationGuard: vi.fn(() => vi.fn()),
      isWorkspaceAgentAccessible: vi.fn((id: string) => id === ownId && accessible),
      mcpWorkspaceResumeKey: vi.fn(() => key),
      requireMcpTabGroup: vi.fn(() => workspace),
      requireTabInMcpGroup: vi.fn(() => targetId),
      tabBelongsToMcpGroup: vi.fn(() => true),
      tabs: new Map([[targetId, {}]]),
      wakeTab: vi.fn(async () => undefined),
      reactInspectionController: { run: vi.fn(async () => ({ status: 'disabled' })) },
      click: vi.fn(async () => 'Clicked'),
      closeTab: vi.fn(async () => 'Closed'),
      findSnapshot: vi.fn(async () => ({ matches: [], sourceSnapshot: { scope: { kind: 'component', outsideScopeOmitted: true } } })),
      snapshotDetails: vi.fn(async () => ({ text: 'Healthy page', returnedChars: 12, maxChars: 30000,
        truncated: false, omitted: { headings: false, controls: false, bodyText: false, characters: false } })),
      setSnapshotBaseline: vi.fn(async () => ({ text: 'Component baseline', baselineId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' })),
      snapshotDelta: vi.fn(async () => ({ status: 'unchanged', changes: [] })),
      renameMcpTabGroup: vi.fn(() => workspace),
      getMcpGroupState: vi.fn(() => ({
        activeTabId: targetId,
        tabs: [{ id: targetId, url, navigationGeneration, observationGeneration, humanInteractionGeneration }],
        mcpTabGroups: [{ id: ownId, navigationPolicy: { mode: 'unrestricted', rules: [] } }]
      })),
      deleteSavedTabGroup: vi.fn(),
      restoreSavedTabGroup: vi.fn(async () => workspace),
      transferWorkspaceStorage: vi.fn(async () => ({ copied: true })),
      saveAndCloseTabGroup: vi.fn(async () => workspace)
    }
    server = new McpHttpServer(manager as never, {
      ...(beforeAuditOperation ? { auditReceipts: {
        execute: async (_workspaceId: string, options: { operation: () => Promise<unknown> }) => {
          await Promise.resolve()
          beforeAuditOperation()
          return options.operation()
        }
      } as never } : {}),
      host: '127.0.0.1', port: 0, version: 'test', toolSet, assertAutomationAccess,
      showWindowInactive: () => undefined, getUserAttentions: () => [],
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never, history: {} as never, siteData: {} as never
    })
    client = new Client({ name: 'fork-access-test', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(await server.start())))
    const call = async (name: string, args: Record<string, unknown>) => await client.callTool({ name, arguments: args }) as CallToolResult
    return {
      manager, source, call,
      interact: () => { humanInteractionGeneration += 1 },
      disable: () => { accessible = false },
      redirect: (next = 'https://untrusted.example/replace') => {
        url = next
        navigationGeneration += 1
        observationGeneration += 1
      }
    }
  }

  it.each(['enable', 'status', 'tree', 'disable'])('does not automatically wake a tab for React inspection %s', async action => {
    const { manager, call } = await setup(undefined, undefined, 'qa')
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    const result = await call('browser_react', { workspaceId: ownId, tabId: targetId, action })
    expect(result.isError).not.toBe(true)
    expect(manager.reactInspectionController.run).toHaveBeenCalledWith(targetId, { action, subtreeId: undefined }, expect.objectContaining({ assertCurrent: expect.any(Function) }))
    expect(manager.wakeTab).not.toHaveBeenCalled()
  })

  it.each([{ archived: false, label: 'active' }, { archived: true, label: 'archived' }])('allows a disabled $label source to be discovered and forked without granting source access', async ({ archived }) => {
    const { manager, source, call } = await setup()
    source.archived = archived
    const ordinaryList = await call('browser_workspaces', { action: 'list' })
    expect(ordinaryList.isError).not.toBe(true)
    expect(parsed(ordinaryList)).toEqual([forkOnly(source)])
    expect(JSON.stringify(ordinaryList)).not.toContain(key)
    const listed = await call('browser_workspaces', { action: 'list-fork-sources' })
    expect(listed.isError).not.toBe(true)
    expect(parsed(listed)).toEqual([source])
    expect(parsed(await call('browser_saved_workspaces', { action: 'list' }))).toEqual(archived ? [forkOnly(source)] : [])
    const fork = await call('browser_workspaces', { action: 'create', name: 'Task', storage: 'fork-workspace', sourceWorkspaceId: sourceId })
    expect(fork.isError).not.toBe(true)
    expect(parsed(fork)).toMatchObject({ id: ownId, resumeKey: key })
    expect(manager.createMcpTabGroup).toHaveBeenCalledWith('Task', undefined, 'fork-workspace', undefined, true, undefined, sourceId, undefined, 'standard')
    expect((await call('browser_tabs', { workspaceId: sourceId })).isError).toBe(true)
    expect((await call('browser_workspaces', { action: 'resume', workspaceId: sourceId, resumeKey: key })).isError).toBe(true)
  })

  it('creates a clean origin-scoped public observer and blocks page mutation', async () => {
    const { manager, call } = await setup()
    const created = await call('browser_workspaces', {
      action: 'create',
      name: 'Public observer',
      storage: 'scratch',
      contextClass: 'public-observer',
      observerOrigin: 'https://public.example/path?private=value'
    })

    expect(created.isError, JSON.stringify(created.content)).not.toBe(true)
    expect(parsed(created)).toMatchObject({ contextClass: 'public-observer' })
    expect(manager.createMcpTabGroup).toHaveBeenCalledWith(
      'Public observer', undefined, 'scratch', undefined, true,
      { mode: 'restricted', rules: ['https://public.example'] }, undefined, undefined, 'public-observer'
    )
    expect((await call('browser_snapshot', { workspaceId: ownId })).isError).not.toBe(true)

    const click = await call('browser_click', { workspaceId: ownId, selector: '#publish' })
    expect(click.isError).toBe(true)
    expect(JSON.stringify(click)).toContain('read-only public observer')
    expect(manager.click).not.toHaveBeenCalled()

    const walletStatus = await call('wallet_request_status', {
      workspaceId: ownId,
      walletSessionId: crypto.randomUUID(),
      requestId: 'observer-request'
    })
    expect(walletStatus.isError).toBe(true)
    expect(JSON.stringify(walletStatus)).toContain('read-only public observer')
  })

  it('rejects credential-bearing forks and missing origins for public observers', async () => {
    const { manager, call } = await setup()
    for (const args of [
      { contextClass: 'public-observer' },
      { contextClass: 'public-observer', observerOrigin: 'https://public.example', storage: 'fork-workspace', sourceWorkspaceId: sourceId },
      { contextClass: 'standard', observerOrigin: 'https://public.example' }
    ]) {
      expect((await call('browser_workspaces', { action: 'create', name: 'Observer', ...args })).isError).toBe(true)
    }
    expect(manager.createMcpTabGroup).not.toHaveBeenCalled()
  })

  it('includes continuity only for a guarded resume', async () => {
    const { manager, call } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    const args = { action: 'resume', workspaceId: ownId, resumeKey: key }
    expect(parsed(await call('browser_workspaces', args))).not.toHaveProperty('continuity')
    expect(manager.inspectWorkspaceContinuity).not.toHaveBeenCalled()
    manager.suspendWorkspaceContinuity.mockReturnValue(true)
    expect(parsed(await call('browser_workspaces', args))).toHaveProperty('continuity', { status: 'BLOCKED', suspended: true })
  })

  it('rejects a resumed continuity report when access is revoked during its read', async () => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.suspendWorkspaceContinuity.mockReturnValue(true)
    manager.inspectWorkspaceContinuity.mockImplementation(async () => {
      await Promise.resolve()
      disable()
      return { status: 'BLOCKED', suspended: true }
    })
    const result = await call('browser_workspaces', { action: 'resume', workspaceId: ownId, resumeKey: key })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain(key)
    expect(JSON.stringify(result)).not.toContain('continuity')
    expect((await call('browser_tabs', { workspaceId: ownId })).isError).toBe(true)
  })

  it.each(['resume', 'open'])('rejects a saved workspace %s report after access is revoked during capture', async action => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    await call('browser_saved_workspaces', { action: 'save', workspaceId: ownId })
    manager.suspendWorkspaceContinuity.mockReturnValue(true)
    manager.inspectWorkspaceContinuity.mockImplementation(async () => {
      await Promise.resolve()
      disable()
      return { status: 'BLOCKED', suspended: true }
    })
    const result = await call('browser_saved_workspaces', { action, savedWorkspaceId: ownId, ...(action === 'resume' ? { resumeKey: key } : {}) })
    expect(manager.inspectWorkspaceContinuity).toHaveBeenCalledWith(ownId)
    if (action === 'open') expect(manager.restoreSavedTabGroup).toHaveBeenCalledWith(ownId, { show: false })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).not.toContain(key)
    expect(JSON.stringify(result)).not.toContain('continuity')
    expect((await call('browser_tabs', { workspaceId: ownId })).isError).toBe(true)
  })

  it('revokes existing ownership and valid resume keys when direct access is disabled', async () => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    expect((await call('browser_workspaces', { action: 'rename', workspaceId: ownId, name: 'Before' })).isError).not.toBe(true)
    disable()
    expect(parsed(await call('browser_workspaces', { action: 'list' }))).toEqual([forkOnly(manager.listWorkspaceForkSources()[0]!)])
    for (const [name, args] of [
      ['browser_tabs', { workspaceId: ownId }],
      ['browser_workspaces', { action: 'rename', workspaceId: ownId, name: 'After' }],
      ['browser_workspaces', { action: 'resume', workspaceId: ownId, resumeKey: key }]
    ] as const) expect((await call(name, args)).isError).toBe(true)
    expect(manager.renameMcpTabGroup).toHaveBeenCalledTimes(1)
    expect(manager.getMcpGroupState).not.toHaveBeenCalled()
  })

  it('revokes authorized archive listing, open, delete and resume', async () => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    await call('browser_saved_workspaces', { action: 'save', workspaceId: ownId })
    disable()
    expect(parsed(await call('browser_saved_workspaces', { action: 'list' }))).toEqual([forkOnly(manager.listWorkspaceForkSources()[0]!)])
    for (const action of ['open', 'delete', 'resume']) {
      expect((await call('browser_saved_workspaces', { action, savedWorkspaceId: ownId, resumeKey: key })).isError).toBe(true)
    }
    expect(manager.restoreSavedTabGroup).not.toHaveBeenCalled()
    expect(manager.deleteSavedTabGroup).not.toHaveBeenCalled()
  })

  it.each(['import-default', 'save-default'])('rejects removed workspace action %s without transferring data', async action => {
    const { call, manager } = await setup()
    const result = await call('browser_workspaces', { action, workspaceId: ownId })
    expect(result.isError).toBe(true)
    expect(manager.transferWorkspaceStorage).not.toHaveBeenCalled()
  })

  it('blocks dispatch after expiry during page wake, then resumes after renewal on the same session', async () => {
    let entitled = true
    const { manager, call } = await setup(undefined, () => {
      if (!entitled) throw new Error('License expired')
    })
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.wakeTab.mockImplementationOnce(async () => { entitled = false })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).toBe(true)
    expect(manager.click).not.toHaveBeenCalled()
    entitled = true
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).not.toBe(true)
    expect(manager.click).toHaveBeenCalledTimes(1)
  })

  it('retains an already-dispatched result when entitlement expires and blocks the next call', async () => {
    let entitled = true
    const { manager, call } = await setup(undefined, () => {
      if (!entitled) throw new Error('License expired')
    })
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.click.mockImplementationOnce(async () => { entitled = false; return 'Clicked' })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).not.toBe(true)
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).toBe(true)
    expect(manager.click).toHaveBeenCalledTimes(1)
  })

  it('forwards component baseline scope and preserves workspace authority', async () => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    expect((await call('browser_snapshot', { workspaceId: ownId, rootSelector: '#component' })).isError).not.toBe(true)
    expect(manager.snapshotDetails).toHaveBeenLastCalledWith(targetId, undefined, '#component')
    const baselineId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    expect((await call('browser_snapshot', { workspaceId: ownId, action: 'set-baseline', rootSelector: '#component' })).isError).not.toBe(true)
    expect(manager.setSnapshotBaseline).toHaveBeenLastCalledWith(targetId, undefined, '#component')
    expect((await call('browser_snapshot', { workspaceId: ownId, action: 'delta', baselineId, rootSelector: '#component' })).isError).not.toBe(true)
    expect(manager.snapshotDelta).toHaveBeenLastCalledWith(expect.objectContaining({ tabId: targetId, baselineId, rootSelector: '#component' }))
    for (const action of ['clear-baseline', 'assess-quality']) {
      const result = await call('browser_snapshot', { workspaceId: ownId, action, rootSelector: '#component' })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toContain('supported only for capture')
    }
    disable()
    expect((await call('browser_snapshot', { workspaceId: ownId, rootSelector: '#component' })).isError).toBe(true)
    for (const action of ['set-baseline', 'delta']) {
      expect((await call('browser_snapshot', { workspaceId: ownId, action, baselineId, rootSelector: '#component' })).isError).toBe(true)
    }
    expect(manager.snapshotDetails).toHaveBeenCalledTimes(1)
    expect(manager.setSnapshotBaseline).toHaveBeenCalledTimes(1)
    expect(manager.snapshotDelta).toHaveBeenCalledTimes(1)
  })

  it('forwards optional component scope to snapshot search and preserves workspace authority', async () => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    expect((await call('browser_find', { workspaceId: ownId, query: 'Needle', rootSelector: '#component' })).isError).not.toBe(true)
    expect(manager.findSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ tabId: targetId, query: 'Needle', rootSelector: '#component' }))
    for (const rootSelector of ['', 'x'.repeat(513)]) {
      expect((await call('browser_find', { workspaceId: ownId, query: 'Needle', rootSelector })).isError).toBe(true)
    }
    disable()
    expect((await call('browser_find', { workspaceId: ownId, query: 'Needle', rootSelector: '#component' })).isError).toBe(true)
    expect(manager.findSnapshot).toHaveBeenCalledTimes(1)
  })

  it('rechecks direct access after an asynchronous page wake', async () => {
    const { manager, call, disable } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    expect((await call('browser_snapshot', { workspaceId: ownId })).isError).not.toBe(true)
    manager.wakeTab.mockImplementationOnce(async () => { disable() })
    expect((await call('browser_snapshot', { workspaceId: ownId })).isError).toBe(true)
    expect(manager.snapshotDetails).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('does not dispatch an admitted click after pause during page wake (resumed: %s)', async (resume) => {
    const { manager, call } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.wakeTab.mockImplementationOnce(async () => {
      server.setPaused(true)
      if (resume) server.setPaused(false)
    })
    const result = await call('browser_click', { workspaceId: ownId, selector: 'button' })
    expect(result.isError).toBe(true)
    expect(manager.click).not.toHaveBeenCalled()
    server.setPaused(false)
    expect((await call('browser_workspaces', { action: 'claim-ownership', workspaceId: ownId })).isError).not.toBe(true)
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).not.toBe(true)
    expect(manager.click).toHaveBeenCalledTimes(1)
  })

  it('does not wake or dispatch after control changes during asynchronous audit admission', async () => {
    const { manager, call } = await setup(() => { server.setPaused(true); server.setPaused(false) })
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).toBe(true)
    expect(manager.wakeTab).not.toHaveBeenCalled()
    expect(manager.click).not.toHaveBeenCalled()
  })

  it.each(['audit', 'wake'])('fails closed when a cross-origin redirect replaces an admitted page during %s', async stage => {
    let redirect: () => void = () => undefined
    const fixture = await setup(stage === 'audit' ? () => redirect() : undefined)
    redirect = fixture.redirect
    await fixture.call('browser_workspaces', { action: 'create', name: 'Task' })
    if (stage === 'wake') fixture.manager.wakeTab.mockImplementationOnce(async () => { redirect() })
    const result = await fixture.call('browser_click', { workspaceId: ownId, selector: '#confirm' })
    expect(result.isError).toBe(true)
    expect(parsed(result)).toMatchObject({
      status: 'STALE_PRECONDITION', reason: 'ORIGIN_CHANGED', effects: 'none', retrySafe: true
    })
    expect(fixture.manager.click).not.toHaveBeenCalled()
  })

  it('does not copy a suspended source into a new unguarded workspace', async () => {
    const { manager, call } = await setup()
    manager.requireWorkspaceContinuityDispatch.mockImplementation(() => { throw new Error('Continuity suspended') })
    expect((await call('browser_workspaces', { action: 'create', name: 'Fork', storage: 'fork-workspace', sourceWorkspaceId: sourceId })).isError).toBe(true)
    expect(manager.createMcpTabGroup).not.toHaveBeenCalled()
  })

  it.each([false, true])('guards a retained fork after control changes during copy (copy failure: %s)', async failed => {
    const { manager, call } = await setup()
    manager.createMcpTabGroup.mockImplementationOnce(async () => {
      server.setPaused(true); server.setPaused(false)
      if (failed) throw new RetainedBrowserWorkspaceError([], ownId, 'Private fork failure detail')
      return { id: ownId, name: 'Task', agentAccess: true, contextClass: 'standard' }
    })
    const result = await call('browser_workspaces', { action: 'create', name: 'Fork', storage: 'fork-workspace', sourceWorkspaceId: sourceId })
    expect(result.isError).toBe(true)
    expect(parsed(result)).toMatchObject({ status: 'OUTCOME_UNKNOWN', workspaceId: ownId, retained: true, reviewRequired: true, resumeKey: key })
    expect(JSON.stringify(result)).not.toContain('Private fork failure detail')
    expect(manager.requireWorkspaceContinuityReview).toHaveBeenCalledWith(ownId)
    expect(manager.beginWorkspaceContinuityAction).toHaveBeenCalledWith(sourceId, false)
    expect(manager.beginWorkspaceContinuityAction.mock.results[0]?.value).toHaveBeenCalledTimes(1)
    expect(manager.createMcpTabGroup).toHaveBeenCalledTimes(1)
  })

  it('keeps bounded browser status available while continuity is suspended', async () => {
    const { manager, call } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.requireWorkspaceContinuityDispatch.mockImplementation(() => { throw new Error('Continuity suspended') })
    const state = manager.getMcpGroupState()
    manager.getMcpGroupState.mockImplementation(() => ({ ...state, closedTabs: [], mcpTabGroups: [], savedTabGroups: [] }))
    const status = await call('browser_status', { workspaceId: ownId })
    expect(status.isError, JSON.stringify(status.content)).not.toBe(true)
  })

  it.each(['before-target', 'audit', 'wake'])('blocks a suspended continuity checkpoint at %s', async stage => {
    let suspend: () => void = () => undefined
    const { manager, call } = await setup(stage === 'audit' ? () => suspend() : undefined)
    suspend = () => { manager.requireWorkspaceContinuityDispatch.mockImplementation(() => { throw new Error('Continuity suspended') }) }
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    if (stage === 'before-target') suspend()
    if (stage === 'wake') manager.wakeTab.mockImplementationOnce(async () => { suspend() })
    const result = await call('browser_click', { workspaceId: ownId, selector: 'button' })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).toContain('Continuity suspended')
    expect(manager.click).not.toHaveBeenCalled()
    if (stage === 'before-target') expect(manager.requireTabInMcpGroup).not.toHaveBeenCalled()
    if (stage !== 'wake') expect(manager.wakeTab).not.toHaveBeenCalled()
    else expect(manager.beginWorkspaceContinuityAction.mock.results[0]?.value).toHaveBeenCalledTimes(1)
  })

  it('does not wake a tab after access is revoked during audit admission', async () => {
    let revoke: () => void = () => undefined
    const { manager, call, disable } = await setup(() => revoke())
    revoke = disable
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).toBe(true)
    expect(manager.wakeTab).not.toHaveBeenCalled()
    expect(manager.click).not.toHaveBeenCalled()
  })

  it.each(['audit', 'wake'])('rejects dispatch after human input during %s', async (stage) => {
    let change: () => void = () => undefined
    const { manager, call, interact } = await setup(stage === 'audit' ? () => change() : undefined)
    change = interact
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    if (stage === 'wake') manager.wakeTab.mockImplementationOnce(async () => { interact() })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).toBe(true)
    expect(manager.click).not.toHaveBeenCalled()
    if (stage === 'audit') expect(manager.wakeTab).not.toHaveBeenCalled()
  })

  it('keeps results valid when human input changes a different tab', async () => {
    const { manager, call } = await setup()
    let otherGeneration = 0
    manager.getMcpGroupState.mockImplementation(() => ({
      activeTabId: targetId,
      tabs: [
        { id: targetId, url: 'https://trusted.example/account', navigationGeneration: 1, observationGeneration: 1, humanInteractionGeneration: 0 },
        { id: sourceId, url: 'https://other.example/', navigationGeneration: 1, observationGeneration: 1, humanInteractionGeneration: otherGeneration }
      ],
      mcpTabGroups: [{ id: ownId, navigationPolicy: { mode: 'unrestricted', rules: [] } }]
    }))
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.click.mockImplementationOnce(async () => { otherGeneration += 1; return 'Clicked' })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).not.toBe(true)
  })

  it('does not dispatch to a tab moved out of the workspace while waking', async () => {
    const { manager, call } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.wakeTab.mockImplementationOnce(async () => {
      manager.requireTabInMcpGroup.mockImplementation(() => { throw new Error('Tab is no longer in this workspace') })
      manager.tabBelongsToMcpGroup.mockReturnValue(false)
    })
    expect((await call('browser_click', { workspaceId: ownId, selector: 'button' })).isError).toBe(true)
    expect(manager.click).not.toHaveBeenCalled()
  })

  it.each([
    { write: false, change: 'pause' }, { write: true, change: 'pause' },
    { write: false, change: 'access' }, { write: true, change: 'access' },
    { write: false, change: 'membership' }, { write: true, change: 'membership' },
    { write: false, change: 'human-input' }, { write: true, change: 'human-input' }
  ])('discards a result after $change changes during the handler (write: $write)', async ({ write, change }) => {
    const { manager, call, disable, interact } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    const invalidate = () => {
      if (change === 'pause') { server.setPaused(true); server.setPaused(false) }
      else if (change === 'access') disable()
      else if (change === 'human-input') interact()
      else manager.tabBelongsToMcpGroup.mockReturnValue(false)
    }
    if (write) manager.click.mockImplementationOnce(async () => { invalidate(); return 'stale-result-canary' })
    else manager.snapshotDetails.mockImplementationOnce(async () => {
      invalidate()
      return { text: 'stale-result-canary', returnedChars: 19, maxChars: 30000,
        truncated: false, omitted: { headings: false, controls: false, bodyText: false, characters: false } }
    })
    const result = await call(write ? 'browser_click' : 'browser_snapshot', { workspaceId: ownId, ...(write ? { selector: 'button' } : {}) })
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toMatchObject({ status: write ? 'OUTCOME_UNKNOWN' : 'STALE_OBSERVATION', retrySafe: false })
    expect(JSON.stringify(result)).not.toContain('stale-result-canary')
  })

  it('allows a successful close to retire its target without inventing an unknown outcome', async () => {
    const { manager, call } = await setup()
    await call('browser_workspaces', { action: 'create', name: 'Task' })
    manager.closeTab.mockImplementationOnce(async () => { manager.tabBelongsToMcpGroup.mockReturnValue(false); return 'Closed' })
    const result = await call('browser_close_tab', { workspaceId: ownId, tabId: targetId })
    expect(result.isError).not.toBe(true)
    expect(manager.closeTab).toHaveBeenCalledWith(targetId)
  })

  it('rejects ambiguous or missing fork sources before creating anything', async () => {
    const { manager, call } = await setup()
    for (const args of [
      { storage: 'fork-workspace' }, { storage: 'scratch', sourceWorkspaceId: sourceId },
      { storage: 'fork-default', sourceWorkspaceId: sourceId }, { storage: 'scratch', origins: ['https://example.com'] }
    ]) expect((await call('browser_workspaces', { action: 'create', name: 'Task', ...args })).isError).toBe(true)
    expect(manager.createMcpTabGroup).not.toHaveBeenCalled()
  })
})
