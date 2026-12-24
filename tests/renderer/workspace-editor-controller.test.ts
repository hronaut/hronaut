import { nextTick, ref, type Ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { sites } from './workspace-sites.js'
import type { BrowserWorkspaceSite } from '../../src/shared/types.js'
import { useWorkspaceEditorController } from '../../src/renderer/src/features/workspaces/useWorkspaceEditorController.js'
import { MAX_ARCHIVED_WORKSPACES } from '../../src/shared/undo.js'
import type {
  BrowserState,
  BrowserTabGroupState,
  BrowserTabGroupUpdate,
  BrowserWorkspaceCreateOptions,
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationPolicy,
  BrowserWorkspaceStorageTransferOptions,
  BrowserWorkspaceStorageTransferResult
} from '../../src/shared/types.js'

function deferred<Value>() {
  let resolve!: (value: Value) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function workspace(id: string, name: string, isDefault = false): BrowserTabGroupState {
  return {
    id,
    name,
    description: isDefault ? 'Everyday signed-in browsing' : 'Investigate agent checkout flow',
    color: isDefault ? 'blue' : 'purple',
    createdAt: '2026-08-22T00:00:00.000Z',
    lastUsedAt: '2026-08-22T00:00:00.000Z',
    tabCount: 0,
    activeTabId: null,
    storageOriginCount: isDefault ? 2 : 1,
    navigationPolicy: isDefault
      ? { mode: 'unrestricted', rules: [] }
      : { mode: 'restricted', rules: ['https://agent.example'] }
  }
}

function browserState(locked = false): BrowserState {
  return {
    revision: 1,
    tabs: [],
    closedTabs: [],
    activeTabId: null,
    allHumanInteractionLocked: locked,
    mcpUrl: 'http://127.0.0.1:47812/mcp',
    profilePath: '/profile',
    mcpTabGroups: [workspace('default', 'Default', true), workspace('agent', 'Agent workspace')],
    savedTabGroups: []
  }
}

function createController(initialState = browserState()) {
  const state: Ref<BrowserState> = ref(initialState)
  const open = ref(false)
  const canPresent = ref(true)
  const confirm = vi.fn(async () => true)
  const browser = {
    getState: vi.fn(async () => state.value),
    createWorkspace: vi.fn(async (_options: BrowserWorkspaceCreateOptions) => state.value),
    updateTabGroup: vi.fn(async (_id: string, _updates: BrowserTabGroupUpdate) => state.value),
    updateWorkspaceNavigationPolicy: vi.fn(async (_id: string, _policy: BrowserWorkspaceNavigationPolicy) => state.value),
    listWorkspaceNavigationAudit: vi.fn(async (_id: string): Promise<BrowserWorkspaceNavigationAuditEntry[]> => [{
      id: '01912345-6789-7abc-8def-0123456789ab',
      timestamp: '2026-08-22T00:00:00.000Z',
      targetOrigin: 'https://blocked.example',
      reason: 'no-match',
      source: 'page'
    }]),
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async (id: string) => id === 'default'
      ? sites('https://default.example', 'https://shared.example')
      : sites('https://agent.example')),
    reload: vi.fn(async (_id: string) => state.value),
    transferWorkspaceStorage: vi.fn(async (options: BrowserWorkspaceStorageTransferOptions): Promise<BrowserWorkspaceStorageTransferResult> => ({
      sourceWorkspaceId: options.sourceWorkspaceId,
      targetWorkspaceId: options.targetWorkspaceId,
      mode: options.mode,
      cookieCount: 2,
     
      localStorageItemCount: 3,
      databaseCount: 0,
      sites: options.sites ?? ['https://default.example'],
      incompleteSites: []
    })),
    closeWorkspace: vi.fn(async (_id: string, _options?: { undoable?: boolean }) => state.value)
  }
  const syncState = vi.fn(async (next: Promise<BrowserState> | BrowserState) => {
    state.value = await Promise.resolve(next)
  })
  const controller = useWorkspaceEditorController({
    state,
    open,
    browser,
    syncState,
    translate: (key, parameters) => parameters ? `${key}:${JSON.stringify(parameters)}` : key,
    formatNumber: (value) => String(value),
    confirm,
    canPresent: () => canPresent.value
  })
  return { state, open, canPresent, confirm, browser, syncState, controller }
}

describe('workspace editor controller', () => {
  it('forks any active workspace with independent direct agent access and selected data', async () => {
    const { controller, browser } = createController()
    await controller.openNew()
    controller.storageMode.value = 'fork-workspace'
    controller.sourceWorkspaceId.value = 'agent'
    await vi.waitFor(() => expect(controller.siteOptions.value).toEqual(sites('https://agent.example')))
    controller.agentAccess.value = false
    await controller.create()
    expect(browser.createWorkspace).toHaveBeenCalledWith(expect.objectContaining({
      storage: 'fork-workspace',
      sourceWorkspaceId: 'agent', agentAccess: false
    }))
    expect(browser.createWorkspace.mock.calls[0][0]).not.toHaveProperty('tabs')
  })

  it('keeps direct agent access editable and defaults workspaces to allowed', async () => {
    const { controller, browser, state } = createController()
    await controller.openExisting('agent')
    expect(controller.agentAccess.value).toBe(true)
    controller.agentAccess.value = false
    await controller.commit()
    expect(browser.updateTabGroup).toHaveBeenCalledWith('agent', expect.objectContaining({ agentAccess: false }))
    state.value.mcpTabGroups[1].agentAccess = false
    await controller.openExisting('agent')
    expect(controller.agentAccess.value).toBe(false)
    await controller.openNew()
    expect(controller.agentAccess.value).toBe(true)
  })

  it('loads and saves durable workspace context', async () => {
    const { controller, browser } = createController()
    await controller.openExisting('agent')
    expect(controller.description.value).toBe('Investigate agent checkout flow')
    controller.description.value = 'Reproduce checkout failures and keep the test account signed in'
    await controller.commit()
    expect(browser.updateTabGroup).toHaveBeenCalledWith('agent', expect.objectContaining({
      description: 'Reproduce checkout failures and keep the test account signed in'
    }))
  })

  it('blocks transfers while source inventory is loading and rejects a same or missing destination', async () => {
    const { controller, browser, state } = createController()
    await controller.openExisting('agent')
    const pending = deferred<BrowserWorkspaceSite[]>()
    browser.listWorkspaceSites.mockReturnValueOnce(pending.promise)
    controller.sourceWorkspaceId.value = 'agent'
    controller.targetWorkspaceId.value = 'default'
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()
    pending.resolve(sites('https://agent.example'))
    await vi.waitFor(() => expect(controller.storageState.value).toBe('idle'))
    controller.targetWorkspaceId.value = 'agent'
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()
    controller.targetWorkspaceId.value = 'default'
    state.value.mcpTabGroups = state.value.mcpTabGroups.filter(group => group.id !== 'default')
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()
  })

  it('requires confirmation before moving data and preserves incomplete cleanup feedback', async () => {
    const { controller, browser, confirm, state } = createController()
    state.value.savedTabGroups = [{ id: 'archived', name: 'Archived workspace', description: '', color: 'purple', savedAt: '',
      storageOriginCount: 1, navigationPolicy: { mode: 'unrestricted', rules: [] }, tabs: [] },
    { id: 'archived-target', name: 'Archived destination', description: '', color: 'blue', savedAt: '',
      storageOriginCount: 0, navigationPolicy: { mode: 'unrestricted', rules: [] }, tabs: [] }]
    await controller.openExisting('agent')
    controller.sourceWorkspaceId.value = 'archived'
    controller.targetWorkspaceId.value = 'archived-target'
    await vi.waitFor(() => expect(controller.storageState.value).toBe('idle'))
    controller.transferMode.value = 'move'
    confirm.mockResolvedValueOnce(false)
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()
    browser.transferWorkspaceStorage.mockResolvedValueOnce({ sourceWorkspaceId: 'default', targetWorkspaceId: 'agent', mode: 'copy',
      cookieCount: 2, localStorageItemCount: 3, databaseCount: 0, sites: ['https://default.example'], incompleteSites: [], cleanupStatus: 'incomplete' })
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).toHaveBeenCalledWith({ sourceWorkspaceId: 'archived', targetWorkspaceId: 'archived-target', mode: 'move' })
    expect(controller.storageState.value).toBe('warning')
    expect(controller.storageMessage.value).toContain('workspaceEditor.moveIncomplete')
    expect(controller.storageMessage.value).not.toContain('workspaceEditor.movedWebsites')
    expect(browser.listWorkspaceSites).toHaveBeenCalledTimes(3)
  })

  it('warns when copying omits partitioned cookies', async () => {
    const { controller, browser } = createController()
    await controller.openExisting('agent')
    browser.transferWorkspaceStorage.mockResolvedValueOnce({
      sourceWorkspaceId: 'default',
      targetWorkspaceId: 'agent',
      mode: 'copy',
      cookieCount: 1,
     
      localStorageItemCount: 0,
      databaseCount: 0, sites: ['https://default.example'], incompleteSites: [],
      omittedPartitionedCookieCount: 1
    })

    await controller.transferStorage()

    expect(controller.storageState.value).toBe('warning')
    expect(controller.storageMessage.value).toContain('workspaceEditor.partitionedCookiesOmitted')
    expect(controller.storageMessage.value).toContain('"count":"1"')
    expect(controller.storageMessage.value).not.toContain('workspaceEditor.copiedWebsites')
  })

  it('blocks moves from active sources but permits copying the same data', async () => {
    const { controller, browser } = createController()
    await controller.openExisting('agent')
    controller.transferMode.value = 'move'
    await controller.transferStorage()
    expect(controller.transferDisabled.value).toBe(true)
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()
    controller.transferMode.value = 'copy'
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).toHaveBeenCalledOnce()
  })

  it('opens standalone transfer controls with only archived workspaces and never creates a dummy workspace', async () => {
    const { controller, browser, state, open } = createController()
    state.value.mcpTabGroups = []
    state.value.savedTabGroups = ['source', 'target'].map(id => ({ id, name: id, description: '', color: 'purple', savedAt: '',
      storageOriginCount: 1, navigationPolicy: { mode: 'unrestricted', rules: [] }, tabs: [] }))
    await controller.openTransfer('target')
    expect(open.value).toBe(true)
    expect(controller.mode.value).toBe('transfer')
    expect(controller.workspaceId.value).toBeNull()
    controller.transferMode.value = 'move'
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).toHaveBeenCalledWith({ sourceWorkspaceId: 'target', targetWorkspaceId: 'source', mode: 'move' })
    expect(browser.createWorkspace).not.toHaveBeenCalled()
    expect(browser.updateTabGroup).not.toHaveBeenCalled()
  })

  it('shows a standalone transfer initialization error without allowing stale data operations', async () => {
    const { controller, browser, open } = createController()
    await controller.openExisting('agent')
    void controller.close()
    browser.getState.mockRejectedValueOnce(new Error('Workspace state unavailable'))
    await controller.openTransfer()
    expect(open.value).toBe(true)
    expect(controller.mode.value).toBe('transfer')
    expect(controller.error.value).toBe('Workspace state unavailable')
    expect(controller.transferDisabled.value).toBe(true)
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()
  })

  it('allows renaming and closing a a workspace named Default workspace', async () => {
    const { controller, browser } = createController()
    await controller.openExisting('default')
    controller.name.value = 'Personal browsing'
    await controller.commit()
    expect(browser.updateTabGroup).toHaveBeenCalledWith('default', expect.objectContaining({ name: 'Personal browsing' }))
    await controller.openExisting('default')
    await controller.closeWorkspace()
    expect(browser.closeWorkspace).toHaveBeenCalledWith('default', { undoable: true })
  })

  it('uses the latest source inventory when an earlier source load finishes late', async () => {
    const { controller, browser } = createController()
    const pending = deferred<BrowserWorkspaceSite[]>()
    browser.listWorkspaceSites.mockReturnValueOnce(pending.promise)
    const opening = controller.openNew()
    controller.storageMode.value = 'fork-workspace'
    controller.sourceWorkspaceId.value = 'agent'
    await vi.waitFor(() => expect(controller.siteOptions.value).toEqual(sites('https://agent.example')))
    pending.resolve(sites('https://stale.example'))
    await opening
    expect(controller.siteOptions.value).toEqual(sites('https://agent.example'))
    expect(controller.selectedSites.value).toEqual(['https://agent.example'])
  })

  it('suggests a fresh editable name once per new dialog and preserves edits through async loading', async () => {
    const { state, browser, controller } = createController()
    const pendingOrigins = deferred<BrowserWorkspaceSite[]>()
    browser.listWorkspaceSites.mockReturnValueOnce(pendingOrigins.promise)
    const opening = controller.openNew()
    const suggestion = controller.name.value
    expect(suggestion).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
    controller.name.value = 'My release checks'
    state.value = { ...state.value, mcpTabGroups: [...state.value.mcpTabGroups, workspace('new', 'Other task')] }
    pendingOrigins.resolve([])
    await opening
    await nextTick()
    expect(controller.name.value).toBe('My release checks')
    await controller.create()
    expect(browser.createWorkspace).toHaveBeenCalledWith(expect.objectContaining({ name: 'My release checks' }))
    await controller.openNew()
    expect(controller.name.value).not.toBe(suggestion)
    expect(controller.name.value).not.toBe('My release checks')
    await controller.openExisting('agent')
    expect(controller.name.value).toBe('Agent workspace')
    controller.dispose()
  })

  it('avoids visible open and archived names when suggesting a new workspace', async () => {
    const { state, controller } = createController()
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    try {
      state.value.mcpTabGroups.push(workspace('same', ' curious otter '))
      state.value.savedTabGroups.push({
        id: 'archive', name: 'CURIOUS OTTER 2', description: '', color: 'purple', tabs: [],
        savedAt: '2026-09-05T00:00:00Z', storageOriginCount: 0,
        navigationPolicy: { mode: 'unrestricted', rules: [] }
      })
      await controller.openNew()
      expect(controller.name.value).toBe('Curious Otter 3')
      void controller.close()
      await controller.openNew()
      expect(controller.name.value).toBe('Curious Otter 4')
    } finally {
      random.mockRestore()
      controller.dispose()
    }
  })

  it.each(['create', 'close', 'dispose', 'competing-modal'] as const)('discards a failed workspace lookup superseded by %s', async (action) => {
    const { open, canPresent, browser, controller } = createController()
    const pending = deferred<BrowserState>()
    browser.getState.mockReturnValueOnce(pending.promise)
    const opening = controller.openExisting('agent')
    if (action === 'create') await controller.openNew()
    else if (action === 'close') void controller.close()
    else if (action === 'dispose') controller.dispose()
    else canPresent.value = false
    pending.reject(new Error('Obsolete workspace lookup failed'))
    await expect(opening).resolves.toBeUndefined()
    expect(open.value).toBe(action === 'create')
    expect(controller.workspaceId.value).toBeNull()
    expect(controller.error.value).toBe('')
    if (action === 'create') expect(controller.mode.value).toBe('create')
    controller.dispose()
  })

  it('discards an obsolete workspace state synchronization failure', async () => {
    const { syncState, controller } = createController()
    const pending = deferred<void>()
    syncState.mockImplementationOnce(() => pending.promise)
    const opening = controller.openExisting('agent')
    await nextTick()
    expect(syncState).toHaveBeenCalledOnce()
    await controller.openNew()
    pending.reject(new Error('Obsolete state synchronization failed'))
    await expect(opening).resolves.toBeUndefined()
    expect(controller.mode.value).toBe('create')
    expect(controller.error.value).toBe('')
    controller.dispose()
  })

  it('propagates a current workspace lookup failure for shell feedback', async () => {
    const { open, browser, controller } = createController()
    const cause = new Error('Current workspace lookup failed')
    browser.getState.mockRejectedValueOnce(cause)
    await expect(controller.openExisting('agent')).rejects.toBe(cause)
    expect(open.value).toBe(false)
    controller.dispose()
  })

  it('keeps the latest workspace when editor state requests resolve out of order', async () => {
    const { state, open, browser, controller } = createController()
    state.value = {
      ...state.value,
      mcpTabGroups: [...state.value.mcpTabGroups, workspace('other', 'Other workspace')]
    }
    const older = deferred<BrowserState>()
    browser.getState
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce(state.value)

    const openingOlder = controller.openExisting('agent')
    await controller.openExisting('other')
    older.resolve(state.value)
    await openingOlder

    expect(open.value).toBe(true)
    expect(controller.workspaceId.value).toBe('other')
    expect(controller.name.value).toBe('Other workspace')
    controller.dispose()
  })

  it('does not reopen an editor that closes while its state request is pending', async () => {
    const { state, open, browser, controller } = createController()
    const pending = deferred<BrowserState>()
    browser.getState.mockReturnValueOnce(pending.promise)

    const opening = controller.openExisting('agent')
    void controller.close()
    pending.resolve(state.value)
    await opening

    expect(open.value).toBe(false)
    expect(controller.workspaceId.value).toBeNull()
    controller.dispose()
  })

  it('does not open over a newer competing modal while its state request is pending', async () => {
    const { state, open, canPresent, browser, controller } = createController()
    const pending = deferred<BrowserState>()
    browser.getState.mockReturnValueOnce(pending.promise)

    const opening = controller.openExisting('agent')
    canPresent.value = false
    pending.resolve(state.value)
    await opening

    expect(open.value).toBe(false)
    expect(controller.workspaceId.value).toBeNull()
    controller.dispose()
  })

  it('hides the previous editor while a different workspace request is pending', async () => {
    const { state, open, browser, controller } = createController()
    await controller.openExisting('agent')
    const pending = deferred<BrowserState>()
    browser.getState.mockReturnValueOnce(pending.promise)

    const openingDefault = controller.openExisting('default')

    expect(open.value).toBe(false)
    expect(controller.workspaceId.value).toBeNull()
    pending.resolve(state.value)
    await openingDefault
    expect(open.value).toBe(true)
    expect(controller.workspaceId.value).toBe('default')
    controller.dispose()
  })

  it('does not close a newer editor when an older save finishes', async () => {
    const { state, open, browser, controller } = createController()
    await controller.openExisting('agent')
    controller.name.value = 'Renamed'
    const pending = deferred<BrowserState>()
    browser.updateTabGroup.mockReturnValueOnce(pending.promise)

    const saving = controller.commit()
    await controller.openNew()
    pending.resolve(state.value)
    await saving

    expect(open.value).toBe(true)
    expect(controller.mode.value).toBe('create')
    expect(controller.workspaceId.value).toBeNull()
    expect(controller.name.value).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+(?: \d+)?$/)
    controller.dispose()
  })

  it('does not fork all Default data while the origin inventory is unresolved', async () => {
    const { browser, controller } = createController()
    const pendingOrigins = deferred<BrowserWorkspaceSite[]>()
    browser.listWorkspaceSites.mockReturnValueOnce(pendingOrigins.promise)

    const opening = controller.openNew()
    controller.storageMode.value = 'fork-workspace'
    await controller.create()

    expect(controller.storageState.value).toBe('loading')
    expect(controller.saveDisabled.value).toBe(true)
    expect(browser.createWorkspace).not.toHaveBeenCalled()
    pendingOrigins.resolve(sites('https://default.example'))
    await opening
    expect(controller.saveDisabled.value).toBe(false)
    controller.dispose()
  })

  it('creates a Default-forked workspace with only explicitly selected origins', async () => {
    const { open, browser, syncState, controller } = createController()
    await controller.openNew()
    controller.name.value = 'Focused fork'
    controller.storageMode.value = 'fork-workspace'
    controller.selectedSites.value = ['https://shared.example']

    await controller.create()

    expect(browser.createWorkspace).toHaveBeenCalledWith({
      hiddenFromSidebar: false,
      deletionProtected: false,
      name: 'Focused fork',
      description: '',
      color: 'purple',
      storage: 'fork-workspace',
      sourceWorkspaceId: 'default',
      agentAccess: true,
      sites: ['https://shared.example'],
      navigationPolicy: { mode: 'unrestricted', rules: [] }
    })
    expect(syncState).toHaveBeenCalledOnce()
    expect(open.value).toBe(false)
    controller.dispose()
  })

  it('reloads the inventory when the source workspace changes and saves through syncState', async () => {
    const { browser, syncState, controller } = createController()
    await controller.openExisting('agent')
    expect(browser.listWorkspaceSites).toHaveBeenCalledTimes(1)
    expect(browser.listWorkspaceSites).toHaveBeenLastCalledWith('default')

    controller.targetWorkspaceId.value = 'default'
    controller.sourceWorkspaceId.value = 'agent'
    await vi.waitFor(() => expect(browser.listWorkspaceSites).toHaveBeenLastCalledWith('agent'))
    await vi.waitFor(() => expect(controller.siteOptions.value).toEqual(sites('https://agent.example')))
    await controller.transferStorage()

    expect(browser.transferWorkspaceStorage).toHaveBeenCalledWith({
      sourceWorkspaceId: 'agent',
      targetWorkspaceId: 'default',
      mode: 'copy'
    })
    expect(controller.storageState.value).toBe('saved')
    expect(controller.storageMessage.value).toContain('copiedWebsites:{"count":"1"}')
    expect(syncState).toHaveBeenCalledTimes(2)
    controller.dispose()
  })

  it('keeps a completed storage transfer successful when the follow-up state refresh fails', async () => {
    const { browser, controller } = createController()
    await controller.openExisting('agent')
    browser.getState.mockRejectedValueOnce(new Error('Could not refresh workspace state'))

    await controller.transferStorage()

    expect(browser.transferWorkspaceStorage).toHaveBeenCalledOnce()
    expect(controller.storageState.value).toBe('saved')
    expect(controller.storageMessage.value).toContain('workspaceEditor.copiedWebsites')
    controller.dispose()
  })

  it('does not start a duplicate transfer while the successful copy is refreshing state', async () => {
    const { state, browser, controller } = createController()
    await controller.openExisting('agent')
    const pendingRefresh = deferred<BrowserState>()
    browser.getState.mockReturnValueOnce(pendingRefresh.promise)

    const transferring = controller.transferStorage()
    await vi.waitFor(() => expect(browser.getState).toHaveBeenCalledTimes(2))
    await controller.transferStorage()

    expect(browser.transferWorkspaceStorage).toHaveBeenCalledOnce()
    pendingRefresh.resolve(state.value)
    await transferring
    expect(controller.storageState.value).toBe('saved')
    controller.dispose()
  })

  it('keeps the editor visible while an authoritative storage transfer is in flight', async () => {
    const { open, browser, controller } = createController()
    await controller.openExisting('agent')
    const pending = deferred<Awaited<ReturnType<typeof browser.transferWorkspaceStorage>>>()
    browser.transferWorkspaceStorage.mockReturnValueOnce(pending.promise)

    const transferring = controller.transferStorage()
    void controller.close()

    expect(controller.storageState.value).toBe('saving')
    expect(open.value).toBe(true)
    expect(controller.workspaceId.value).toBe('agent')

    pending.resolve({
      sourceWorkspaceId: 'default', targetWorkspaceId: 'agent', mode: 'copy', cookieCount: 1,
      localStorageItemCount: 1, databaseCount: 0, sites: ['https://default.example'], incompleteSites: []
    })
    await transferring
    expect(controller.storageState.value).toBe('saved')
    expect(open.value).toBe(true)
    controller.dispose()
  })

  it('does not save or dismiss while an authoritative storage transfer is in flight', async () => {
    const { open, browser, controller } = createController()
    await controller.openExisting('agent')
    const pending = deferred<Awaited<ReturnType<typeof browser.transferWorkspaceStorage>>>()
    browser.transferWorkspaceStorage.mockReturnValueOnce(pending.promise)

    const transferring = controller.transferStorage()
    await controller.commit()

    expect(controller.saveDisabled.value).toBe(true)
    expect(browser.updateTabGroup).not.toHaveBeenCalled()
    expect(open.value).toBe(true)

    pending.resolve({
      sourceWorkspaceId: 'default', targetWorkspaceId: 'agent', mode: 'copy', cookieCount: 1,
      localStorageItemCount: 1, databaseCount: 0, sites: ['https://default.example'], incompleteSites: []
    })
    await transferring
    controller.dispose()
  })

  it.each([
    ['protected', (context: ReturnType<typeof createController>) => {
      context.state.value = { ...context.state.value, mcpTabGroups: context.state.value.mcpTabGroups.map(group => group.id === 'agent' ? { ...group, deletionProtected: true } : group) }
    }],
    ['closed in the editor', (context: ReturnType<typeof createController>) => { void context.controller.close() }]
  ])('closes nothing after a yes when the workspace was %s while the question waited', async (_case, change) => {
    // With the archive full, closing asks first and closes for good.
    const full = browserState()
    full.savedTabGroups = Array.from({ length: MAX_ARCHIVED_WORKSPACES }, (_, index) => ({
      ...workspace(`archived-${index}`, `Archived ${index}`), savedAt: '2026-08-22T00:00:00.000Z', tabs: []
    }))
    const context = createController(full)
    const { confirm, browser, controller } = context
    let answer!: (value: boolean) => void
    confirm.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve }))
    await controller.openExisting('agent')

    const closing = controller.closeWorkspace()
    expect(confirm).toHaveBeenCalledOnce()
    change(context)
    await new Promise(resolve => { setTimeout(resolve) })
    answer(true)
    await closing
    expect(browser.closeWorkspace).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('closes with Undo instead of a confirmation while global human interaction is locked', async () => {
    const { confirm, browser, controller } = createController(browserState(true))
    await controller.openExisting('agent')
    await controller.closeWorkspace()

    // Home's Clear never required unlocking; the editor now matches it.
    expect(confirm).not.toHaveBeenCalled()
    expect(browser.closeWorkspace).toHaveBeenCalledWith('agent', { undoable: true })
    expect(controller.error.value).toBe('')
    controller.dispose()
  })

  it('creates a restricted workspace from one rule per line', async () => {
    const { browser, controller } = createController()
    await controller.openNew()
    controller.name.value = 'Production QA'
    controller.navigationMode.value = 'restricted'
    controller.addWebsites('https://app.example *.trusted.example\n\nhttps://app.example')

    await controller.create()

    expect(browser.createWorkspace).toHaveBeenCalledWith(expect.objectContaining({
      navigationPolicy: {
        mode: 'restricted',
        rules: ['https://app.example', '*.trusted.example']
      }
    }))
    controller.dispose()
  })

  it('loads a workspace policy and its origin-only denied-navigation audit', async () => {
    const { browser, controller } = createController()

    await controller.openExisting('agent')

    expect(controller.navigationMode.value).toBe('restricted')
    expect(controller.websites.value).toEqual(['https://agent.example'])
    expect(browser.listWorkspaceNavigationAudit).toHaveBeenCalledWith('agent')
    expect(controller.navigationAudit.value).toEqual([
      expect.objectContaining({ targetOrigin: 'https://blocked.example', reason: 'no-match' })
    ])
    controller.dispose()
  })

  it('persists a changed site-access policy through the trusted shell API', async () => {
    const { browser, controller } = createController()
    await controller.openExisting('agent')
    controller.addWebsites('http://localhost:*')

    await controller.commit()

    expect(browser.updateWorkspaceNavigationPolicy).toHaveBeenCalledWith('agent', {
      mode: 'restricted',
      rules: ['https://agent.example', 'http://localhost:*']
    })
    controller.dispose()
  })

  it('does not submit a restricted policy without any site rules', async () => {
    const { browser, controller } = createController()
    await controller.openNew()
    controller.navigationMode.value = 'restricted'
    controller.addWebsites(' \n ')

    await controller.create()

    expect(controller.saveDisabled.value).toBe(true)
    expect(browser.createWorkspace).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('saves only what changed, and keeps showing the open workspace', async () => {
    const { open, browser, controller } = createController()
    await controller.openExisting('agent')
    await controller.commit()
    expect(browser.updateTabGroup).not.toHaveBeenCalled()
    controller.color.value = 'green'
    await controller.commit()
    expect(browser.updateTabGroup.mock.calls).toEqual([['agent', { color: 'green' }]])
    expect(browser.updateWorkspaceNavigationPolicy).not.toHaveBeenCalled()
    expect(controller.changesSaved.value).toBe(true)
    expect(open.value).toBe(true)
    controller.dispose()
  })

  it('saves quick changes in order, one at a time', async () => {
    const { state, browser, controller } = createController()
    await controller.openExisting('agent')
    const first = deferred<BrowserState>()
    browser.updateTabGroup.mockReturnValueOnce(first.promise)
    controller.agentAccess.value = false
    const saving = controller.commit()
    await nextTick()
    controller.agentAccess.value = true
    const again = controller.commit()
    await nextTick()
    expect(browser.updateTabGroup).toHaveBeenCalledOnce()
    first.resolve(state.value)
    await Promise.all([saving, again])
    expect(browser.updateTabGroup.mock.calls).toEqual([['agent', { agentAccess: false }], ['agent', { agentAccess: true }]])
    expect(controller.agentAccess.value).toBe(true)
    controller.dispose()
  })

  it('takes a refused switch back, and keeps refused text to correct', async () => {
    const { open, browser, controller } = createController()
    await controller.openExisting('agent')
    browser.updateTabGroup.mockRejectedValueOnce(new Error('Archive is busy'))
    controller.agentAccess.value = false
    expect(await controller.commit()).toBe(false)
    expect(controller.agentAccess.value).toBe(true)
    expect(controller.error.value).toBe('Archive is busy')

    browser.updateTabGroup.mockRejectedValueOnce(new Error('A workspace named "Default" already exists.'))
    controller.name.value = 'Default'
    // Closing saves the name still being typed. Refused, the editor stays once to say so.
    expect(await controller.close()).toBe(false)
    expect(open.value).toBe(true)
    expect(controller.name.value).toBe('Default')
    expect(controller.error.value).toBe('A workspace named "Default" already exists.')
    // The refused name is not sent again with another change, nor does it hold the editor open.
    browser.updateTabGroup.mockClear()
    controller.color.value = 'green'
    await controller.commit()
    expect(browser.updateTabGroup.mock.calls).toEqual([['agent', { color: 'green' }]])
    expect(await controller.close()).toBe(true)
    expect(open.value).toBe(false)
    controller.dispose()
  })

  it('goes back to the kept name when it is left empty', async () => {
    const { browser, controller } = createController()
    await controller.openExisting('agent')
    controller.name.value = '  '
    await controller.commit()
    expect(controller.name.value).toBe('Agent workspace')
    expect(browser.updateTabGroup).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('starts a list of websites with those its tabs show, and saves none without a website', async () => {
    const { state, browser, controller } = createController()
    await controller.openExisting('default')
    controller.limitWebsites()
    await controller.commit()
    expect(controller.websitesMissing.value).toBe(true)
    expect(browser.updateWorkspaceNavigationPolicy).not.toHaveBeenCalled()

    controller.navigationMode.value = 'unrestricted'
    state.value.tabs = ['https://shop.example/cart?id=1', 'https://shop.example/', 'about:blank'].map((url, index) => ({ id: String(index), url, mcpGroupId: 'default' })) as BrowserState['tabs']
    controller.limitWebsites()
    await controller.commit()
    expect(browser.updateWorkspaceNavigationPolicy).toHaveBeenCalledExactlyOnceWith('default', { mode: 'restricted', rules: ['https://shop.example'] })
    controller.dispose()
  })

  it('goes back to the kept list when main refuses a website', async () => {
    const { browser, controller } = createController()
    await controller.openExisting('agent')
    browser.updateWorkspaceNavigationPolicy.mockRejectedValueOnce(new Error('Only HTTP and HTTPS websites can be listed.'))
    controller.addWebsites('ftp://files.example')
    expect(await controller.commit()).toBe(false)
    expect(controller.websites.value).toEqual(['https://agent.example'])
    expect(controller.error.value).toBe('Only HTTP and HTTPS websites can be listed.')
    controller.dispose()
  })

  it('shows main-process failures without Electron\'s IPC wrapper', async () => {
    const wrapped = (channel: string, message: string) => new Error(`Error invoking remote method '${channel}': Error: ${message}`)
    const { controller, browser, state } = createController()
    state.value.savedTabGroups = [{ id: 'archived', name: 'Archived workspace', description: '', color: 'purple', savedAt: '',
      storageOriginCount: 1, navigationPolicy: { mode: 'unrestricted', rules: [] }, tabs: [] },
    { id: 'archived-target', name: 'Archived destination', description: '', color: 'blue', savedAt: '',
      storageOriginCount: 0, navigationPolicy: { mode: 'unrestricted', rules: [] }, tabs: [] }]
    await controller.openExisting('agent')
    browser.listWorkspaceSites.mockRejectedValueOnce(wrapped('browser:list-workspace-sites', 'Workspace storage is unavailable.'))
    controller.sourceWorkspaceId.value = 'archived'
    await vi.waitFor(() => expect(controller.storageState.value).toBe('error'))
    expect(controller.storageMessage.value).toBe('Workspace storage is unavailable.')

    controller.sourceWorkspaceId.value = 'default'
    controller.targetWorkspaceId.value = 'archived-target'
    await vi.waitFor(() => expect(controller.storageState.value).toBe('idle'))
    browser.transferWorkspaceStorage.mockRejectedValueOnce(wrapped('browser:transfer-workspace-storage', 'The destination workspace is no longer available.'))
    await controller.transferStorage()
    expect(controller.storageMessage.value).toBe('The destination workspace is no longer available.')

    void controller.close()
    browser.getState.mockRejectedValueOnce(wrapped('browser:get-state', 'Workspace state unavailable'))
    await controller.openTransfer()
    expect(controller.error.value).toBe('Workspace state unavailable')
  })

  it('copies nothing while no website is chosen', async () => {
    const { controller, browser } = createController()
    await controller.openTransfer('default')
    expect(controller.transferDisabled.value).toBe(false)
    controller.selectedSites.value = []
    expect(controller.transferDisabled.value).toBe(true)
    await controller.transferStorage()
    expect(browser.transferWorkspaceStorage).not.toHaveBeenCalled()

    await controller.openNew()
    controller.storageMode.value = 'fork-workspace'
    controller.selectedSites.value = []
    expect(controller.saveDisabled.value).toBe(true)
    controller.storageMode.value = 'scratch'
    expect(controller.saveDisabled.value).toBe(false)
  })

  it('offers to reload the destination tabs that show a copied website, once', async () => {
    const tab = (id: string, url: string, more = {}): BrowserState['tabs'][number] => (
      { id, url, mcpGroupId: 'agent', sleeping: false, ...more } as BrowserState['tabs'][number]
    )
    const { controller, browser, state } = createController({ ...browserState(), tabs: [
      tab('host', 'https://app.shop.example/cart'), tab('local', 'http://localhost:3000/a'), tab('port', 'http://localhost:4000/a'),
      tab('lookalike', 'https://notshop.example/'), tab('asleep', 'https://shop.example/', { sleeping: true }),
      tab('elsewhere', 'https://shop.example/', { mcpGroupId: 'default' }), tab('blank', 'about:blank')
    ] })
    browser.transferWorkspaceStorage.mockResolvedValueOnce({
      sourceWorkspaceId: 'default', targetWorkspaceId: 'agent', mode: 'copy', cookieCount: 1, localStorageItemCount: 0,
      databaseCount: 0, sites: ['shop.example', 'http://localhost:3000'], incompleteSites: []
    })
    await controller.openExisting('agent')
    expect(controller.reloadableTabs.value).toEqual([])
    await controller.transferStorage()
    expect(controller.reloadableTabs.value.map(({ id }) => id)).toEqual(['host', 'local'])
    await controller.reloadTabs()
    expect(browser.reload.mock.calls).toEqual([['host'], ['local']])
    expect(controller.reloadableTabs.value).toEqual([])
    expect(state.value.tabs).toHaveLength(7)
  })

  it('names the websites whose data did not copy, and says when there was nothing to copy', async () => {
    const { controller, browser } = createController()
    const result = { sourceWorkspaceId: 'default', targetWorkspaceId: 'agent', mode: 'copy' as const, cookieCount: 0, localStorageItemCount: 0, databaseCount: 0 }
    await controller.openExisting('agent')
    browser.transferWorkspaceStorage.mockResolvedValueOnce({ ...result, sites: ['shop.example'], incompleteSites: ['shop.example', 'mail.example'] })
    await controller.transferStorage()
    expect(controller.storageState.value).toBe('warning')
    expect(controller.storageMessage.value).toBe('workspaceEditor.dataSkipped:{"sites":"shop.example, mail.example"}')
    browser.transferWorkspaceStorage.mockResolvedValueOnce({ ...result, sites: [], incompleteSites: [] })
    await controller.transferStorage()
    expect(controller.storageState.value).toBe('idle')
    expect(controller.storageMessage.value).toBe('workspaceEditor.copiedNothing')
  })
})
