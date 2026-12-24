import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sites } from './workspace-sites.js'
import WorkspaceEditor from '../../src/renderer/src/features/workspaces/WorkspaceEditor.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserState } from '../../src/shared/types.js'

const originalBrowser = Object.getOwnPropertyDescriptor(window, 'hronaut')
afterEach(() => {
  if (originalBrowser) Object.defineProperty(window, 'hronaut', originalBrowser)
  else Reflect.deleteProperty(window, 'hronaut')
})

describe('workspace editor outside interaction', () => {
  it.each(['create', 'edit'] as const)('preserves the %s draft after backdrop clicks and text selection ending outside', async mode => {
    const state: BrowserState = {
      revision: 1,
      tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
      mcpUrl: '', profilePath: '', savedTabGroups: [],
      mcpTabGroups: [{ id: 'draft', name: 'Existing workspace', description: 'Keep the QA account and investigate checkout', color: 'purple', createdAt: '', lastUsedAt: '',
        tabCount: 0, activeTabId: null, storageOriginCount: 0,
        navigationPolicy: { mode: 'unrestricted', rules: [] } }]
    }
    const updateTabGroup = vi.fn(async (_id: string, change: Partial<BrowserState['mcpTabGroups'][number]>) => {
      Object.assign(state.mcpTabGroups[0], change)
      return state
    })
    Object.defineProperty(window, 'hronaut', { configurable: true, value: {
      getState: vi.fn(async () => state), updateTabGroup,
      onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
      listWorkspaceNavigationAudit: vi.fn(async () => [])
    } })
    const wrapper = mount(WorkspaceEditor, {
      attachTo: document.body,
      global: { plugins: [createHronautI18n('en-US')] },
      props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
        'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
    })
    const editor = wrapper.vm as unknown as { openNew: () => Promise<void>; openExisting: (id: string) => Promise<void> }
    try {
      if (mode === 'create') await editor.openNew()
      else await editor.openExisting('draft')
      await nextTick()
      const input = wrapper.get<HTMLInputElement>('#tab-group-name')
      const description = wrapper.get<HTMLTextAreaElement>('#workspace-description')
      expect(description.element.value).toBe(mode === 'edit' ? 'Keep the QA account and investigate checkout' : '')
      await input.setValue('My unfinished launch checks')
      await description.setValue('Do not lose this investigation context')
      const overlay = wrapper.get('.tab-group-editor-overlay')
      await overlay.trigger('click')
      expect(wrapper.find('[role=dialog]').exists()).toBe(true)
      expect(input.element.value).toBe('My unfinished launch checks')
      expect(description.element.value).toBe('Do not lose this investigation context')
      await input.trigger('mousedown')
      await overlay.trigger('mouseup')
      await overlay.trigger('click')
      expect(wrapper.find('[role=dialog]').exists()).toBe(true)
      expect(input.element.value).toBe('My unfinished launch checks')
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
      if (mode === 'edit') {
        // An open workspace has no draft: closing saves the text still being typed.
        await wrapper.get('.panel-close').trigger('click')
        await flushPromises()
        expect(confirm).not.toHaveBeenCalled()
        expect(updateTabGroup.mock.calls).toEqual([
          ['draft', { name: 'My unfinished launch checks' }],
          ['draft', { description: 'Do not lose this investigation context' }]
        ])
        expect(wrapper.find('[role=dialog]').exists()).toBe(false)
        return
      }
      // Closing the draft of a new workspace asks first: Cancel keeps it, OK drops it.
      await wrapper.get('.panel-close').trigger('click')
      await flushPromises()
      expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Discard unsaved changes?'))
      expect(input.element.value).toBe('My unfinished launch checks')
      confirm.mockReturnValue(true)
      await wrapper.get('.panel-close').trigger('click')
      await flushPromises()
      expect(wrapper.find('[role=dialog]').exists()).toBe(false)
    } finally { vi.restoreAllMocks(); wrapper.unmount() }
  })
})


describe('workspace data and agent access controls', () => {
  it('offers archived fork sources, starts blank, and saves that agents work in a copy', async () => {
    const state: BrowserState = {
      revision: 1,
      tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false, mcpUrl: '', profilePath: '',
      mcpTabGroups: [{ id: 'personal', name: 'Personal', description: '', color: 'purple', createdAt: '', lastUsedAt: '',
        tabCount: 0, activeTabId: null, storageOriginCount: 1,
        navigationPolicy: { mode: 'unrestricted', rules: [] } }],
      savedTabGroups: [{ id: 'saved', name: 'Saved research', description: '', color: 'blue', savedAt: '', storageOriginCount: 1,
        tabs: [], navigationPolicy: { mode: 'unrestricted', rules: [] } }]
    }
    const createWorkspace = vi.fn(async () => state)
    Object.defineProperty(window, 'hronaut', { configurable: true, value: {
      getState: vi.fn(async () => state), createWorkspace,
      onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => sites('https://example.test')),
      listWorkspaceNavigationAudit: vi.fn(async () => [])
    } })
    const wrapper = mount(WorkspaceEditor, { global: { plugins: [createHronautI18n('en-US')] },
      props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async (next) => { await next },
        'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } } })
    try {
      await (wrapper.vm as unknown as { openNew: () => Promise<void> }).openNew()
      await flushPromises()
      await wrapper.get('[data-value="fork-workspace"]').trigger('click')
      await wrapper.get('#workspace-fork-source').setValue('saved')
      await flushPromises()
      expect(wrapper.get('#workspace-fork-source').text()).toContain('Saved research · Archived')
      await wrapper.get('[data-value="copy"]').trigger('click')
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(createWorkspace).toHaveBeenCalledWith(expect.objectContaining({
        sourceWorkspaceId: 'saved', storage: 'fork-workspace', agentAccess: false
      }))
    } finally { wrapper.unmount() }
  })

  it('keeps legacy Default editable and explains why active-source Move is disabled', async () => {
    const state: BrowserState = {
      revision: 1,
      tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false, mcpUrl: '', profilePath: '', savedTabGroups: [],
      mcpTabGroups: ['default', 'other'].map(id => ({ id, name: id === 'default' ? 'Default' : 'Other', description: '',
        color: 'purple', createdAt: '', lastUsedAt: '', tabCount: 0, activeTabId: null,
        isDefault: id === 'default', storageKind: id === 'default' ? 'default' : 'isolated', storageOriginCount: 1,
        navigationPolicy: { mode: 'unrestricted', rules: [] } }))
    }
    Object.defineProperty(window, 'hronaut', { configurable: true, value: {
      getState: vi.fn(async () => state), onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => sites('https://example.test')),
      listWorkspaceNavigationAudit: vi.fn(async () => [])
    } })
    const wrapper = mount(WorkspaceEditor, { global: { plugins: [createHronautI18n('en-US')] },
      props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
        'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } } })
    try {
      await (wrapper.vm as unknown as { openExisting: (id: string) => Promise<void> }).openExisting('default')
      await flushPromises()
      expect(wrapper.get<HTMLInputElement>('#tab-group-name').element.disabled).toBe(false)
      expect(wrapper.find('.workspace-danger-zone').exists()).toBe(true)
      await (wrapper.vm as unknown as { openTransfer: (id: string) => Promise<void> }).openTransfer('default')
      await flushPromises()
      await wrapper.get('[data-value="move"]').trigger('click')
      expect(wrapper.get<HTMLButtonElement>('.workspace-transfer-button').element.disabled).toBe(true)
      expect(wrapper.text()).toContain('Archive both workspaces before moving data')
      expect(wrapper.text()).toContain('Copies cookies, local storage and databases.')
      await wrapper.get('[data-value="copy"]').trigger('click')
      expect(wrapper.get<HTMLButtonElement>('.workspace-transfer-button').element.disabled).toBe(false)
    } finally { wrapper.unmount() }
  })
})

it.each(['success', 'failure'] as const)('keeps the current browser import destination after an older editor lookup %s', async (outcome) => {
  const state = {
    revision: 1,
    tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
    mcpUrl: '', profilePath: '', savedTabGroups: [],
    mcpTabGroups: ['old', 'new'].map(id => ({ id, name: `${id} workspace`, description: '', color: 'purple',
      createdAt: '', lastUsedAt: '', tabCount: 0, activeTabId: null, storageOriginCount: 0,
      navigationPolicy: { mode: 'unrestricted', rules: [] } }))
  } as BrowserState
  let resolve!: (state: BrowserState) => void
  let reject!: (error: Error) => void
  const pending = new Promise<BrowserState>((finish, fail) => { resolve = finish; reject = fail })
  Object.defineProperty(window, 'hronaut', { configurable: true, value: {
    getState: vi.fn().mockReturnValueOnce(pending).mockResolvedValue(state),
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []), listWorkspaceNavigationAudit: vi.fn(async () => [])
  } })
  const wrapper = mount(WorkspaceEditor, {
    global: { plugins: [createHronautI18n('en-US')], stubs: {
      WorkspaceContinuityPanel: true, HumanWaitingPanel: true,
      BrowserImportPanel: { props: ['workspaceId'], template: '<div data-test="import-target">{{ workspaceId }}</div>' }
    } },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  try {
    const editor = wrapper.vm as unknown as { openExisting: (id: string) => Promise<void> }
    const older = editor.openExisting('old')
    await editor.openExisting('new')
    await flushPromises()
    if (outcome === 'success') resolve(state)
    else reject(new Error('Obsolete lookup failed'))
    await expect(older).resolves.toBeUndefined()
    await flushPromises()
    expect(wrapper.get<HTMLInputElement>('#tab-group-name').element.value).toBe('new workspace')
    await wrapper.findAll('button').find(button => button.text() === 'From a browser…')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-test="import-target"]').text()).toBe('new')
  } finally { wrapper.unmount() }
})

it('keeps Home templates open when an older workspace editor read finishes', async () => {
  const state = {
    revision: 1,
    tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
    mcpUrl: '', profilePath: '', savedTabGroups: [],
    mcpTabGroups: [{ id: 'old', name: 'Older request', description: '', color: 'purple', createdAt: '', lastUsedAt: '',
      tabCount: 0, activeTabId: null, storageOriginCount: 0, navigationPolicy: { mode: 'unrestricted', rules: [] } }]
  } as BrowserState
  let resolve!: (state: BrowserState) => void
  Object.defineProperty(window, 'hronaut', { configurable: true, value: {
    getState: vi.fn(() => new Promise<BrowserState>(finish => { resolve = finish })),
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []), listWorkspaceNavigationAudit: vi.fn(async () => [])
  } })
  const wrapper = mount(WorkspaceEditor, {
    global: { plugins: [createHronautI18n('en-US')], stubs: { WorkspaceTemplatePanel: { template: '<div>Template content</div>' } } },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  try {
    const editor = wrapper.vm as unknown as { openExisting: (id: string) => Promise<void>; openTemplates: () => void }
    const opening = editor.openExisting('old')
    editor.openTemplates()
    await flushPromises()
    resolve(state)
    await opening
    await flushPromises()
    expect(wrapper.get('#tab-group-editor-title').text()).toBe('Portable workspace templates')
    expect(wrapper.find('#tab-group-name').exists()).toBe(false)
    expect(wrapper.text()).toContain('Template content')
  } finally { wrapper.unmount() }
})

it('keeps a busy template operation open when the native menu requests browser import', async () => {
  const state = { revision: 1, tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
    mcpUrl: '', profilePath: '', savedTabGroups: [], mcpTabGroups: [] } as BrowserState
  Object.defineProperty(window, 'hronaut', { configurable: true, value: { onWorkspaceTransferProgress: vi.fn(() => () => {}) } })
  const wrapper = mount(WorkspaceEditor, {
    global: { plugins: [createHronautI18n('en-US')], stubs: {
      WorkspaceTemplatePanel: { name: 'WorkspaceTemplatePanel', template: '<div>Pending template</div>' },
      BrowserImportPanel: { template: '<div>Browser import</div>' }
    } },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  try {
    const editor = wrapper.vm as unknown as { openTemplates: () => void; openImport: (id: string) => void }
    editor.openTemplates()
    await flushPromises()
    const template = wrapper.findComponent({ name: 'WorkspaceTemplatePanel' }).vm as unknown as { $emit(event: 'busy', value: boolean): void }
    template.$emit('busy', true)
    editor.openImport('destination')
    await flushPromises()
    expect(wrapper.get('#tab-group-editor-title').text()).toBe('Portable workspace templates')
    expect(wrapper.text()).toContain('Pending template')
    expect(wrapper.text()).not.toContain('Browser import')
  } finally { wrapper.unmount() }
})


it.each([
  ['ArrowRight', 'gray', 'blue'],
  ['ArrowDown', 'purple', 'gray'],
  ['ArrowLeft', 'gray', 'purple'],
  ['ArrowUp', 'blue', 'gray'],
  ['Home', 'purple', 'gray'],
  ['End', 'gray', 'purple']
])('selects and saves workspace colors with %s from %s to %s', async (key, start, target) => {
  const state = { revision: 1, tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
    mcpUrl: '', profilePath: '', savedTabGroups: [], mcpTabGroups: [] } as BrowserState
  const createWorkspace = vi.fn(async () => state)
  Object.defineProperty(window, 'hronaut', { configurable: true, value: {
    getState: vi.fn(async () => state), createWorkspace,
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
    listWorkspaceNavigationAudit: vi.fn(async () => [])
  } })
  const wrapper = mount(WorkspaceEditor, {
    attachTo: document.body,
    global: { plugins: [createHronautI18n('en-US')] },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async next => { await next },
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  try {
    await (wrapper.vm as unknown as { openNew: () => Promise<void> }).openNew()
    await flushPromises()
    await wrapper.get('#tab-group-name').setValue('Keyboard colors')
    await wrapper.get('.workspace-color button').trigger('click')
    const initial = wrapper.get<HTMLButtonElement>(`[data-color="${start}"]`)
    await initial.trigger('click')
    initial.element.focus()
    // With Alt, Ctrl or Cmd the key is the browser's and leaves the color as it is.
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) await initial.trigger('keydown', { key, [modifier]: true })
    expect(initial.attributes('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(initial.element)
    await initial.trigger('keydown', { key })
    const selected = wrapper.get(`[data-color="${target}"]`)
    expect(selected.attributes('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(selected.element)
    expect(wrapper.findAll('[data-color][tabindex="0"]')).toHaveLength(1)
    expect(selected.attributes('tabindex')).toBe('0')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(createWorkspace).toHaveBeenCalledWith(expect.objectContaining({ color: target }))
  } finally { wrapper.unmount() }
})


it('moves between the choices of each workspace setting with the arrow keys', async () => {
  const state = { revision: 1, tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
    mcpUrl: '', profilePath: '', savedTabGroups: [], mcpTabGroups: [{ id: 'other', name: 'Other', description: '', color: 'purple', createdAt: '', lastUsedAt: '',
      tabCount: 0, activeTabId: null, storageOriginCount: 0, navigationPolicy: { mode: 'unrestricted', rules: [] } }] } as BrowserState
  Object.defineProperty(window, 'hronaut', { configurable: true, value: {
    getState: vi.fn(async () => state),
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
    listWorkspaceNavigationAudit: vi.fn(async () => [])
  } })
  const wrapper = mount(WorkspaceEditor, {
    attachTo: document.body,
    global: { plugins: [createHronautI18n('en-US')] },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async next => { await next },
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  try {
    await (wrapper.vm as unknown as { openNew: () => Promise<void> }).openNew()
    await flushPromises()
    const user = userEvent.setup()
    const scratch = wrapper.get<HTMLButtonElement>('[data-value=\"scratch\"]')
    const fork = wrapper.get<HTMLButtonElement>('[data-value=\"fork-workspace\"]')
    scratch.element.focus()
    await user.keyboard('{ArrowRight}')
    expect(fork.element).toHaveAttribute('aria-checked', 'true')
    expect(fork.element).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(scratch.element).toHaveAttribute('aria-checked', 'true')
    expect(scratch.element).toHaveFocus()

    const unrestricted = wrapper.get<HTMLButtonElement>('[data-value=\"unrestricted\"]')
    const restricted = wrapper.get<HTMLButtonElement>('[data-value=\"restricted\"]')
    unrestricted.element.focus()
    await user.keyboard('{ArrowDown}')
    expect(restricted.element).toHaveAttribute('aria-checked', 'true')
    expect(restricted.element).toHaveFocus()
    expect(wrapper.find('#workspace-add-website').exists()).toBe(true)
    expect(scratch.element).toHaveAttribute('aria-checked', 'true')
    await user.keyboard('{ArrowUp}')
    expect(unrestricted.element).toHaveAttribute('aria-checked', 'true')
    expect(wrapper.find('#workspace-add-website').exists()).toBe(false)
    await (wrapper.vm as unknown as { openTransfer: () => Promise<void> }).openTransfer()
    await flushPromises()
    const copy = wrapper.get<HTMLButtonElement>('[data-value=\"copy\"]')
    const move = wrapper.get<HTMLButtonElement>('[data-value=\"move\"]')
    copy.element.focus()
    await user.keyboard('{ArrowRight}')
    expect(move.element).toHaveAttribute('aria-checked', 'true')
    expect(move.element).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(copy.element).toHaveAttribute('aria-checked', 'true')
    expect(copy.element).toHaveFocus()
  } finally { wrapper.unmount() }
})

describe('workspace editor decisions', () => {
  it('opens a workspace with its decisions shown and focused, as Review the decision does', async () => {
    const state: BrowserState = {
      revision: 1,
      tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
      mcpUrl: '', profilePath: '', savedTabGroups: [],
      mcpTabGroups: [{ id: 'checkout', name: 'Checkout', description: '', color: 'blue', createdAt: '', lastUsedAt: '',
        tabCount: 0, activeTabId: null, storageOriginCount: 0,
        navigationPolicy: { mode: 'unrestricted', rules: [] } }]
    }
    Object.defineProperty(window, 'hronaut', { configurable: true, value: {
      getState: vi.fn(async () => state),
      onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
      listWorkspaceNavigationAudit: vi.fn(async () => [])
    } })
    const wrapper = mount(WorkspaceEditor, {
      attachTo: document.body,
      global: { plugins: [createHronautI18n('en-US')] },
      props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
        'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
    })
    const editor = wrapper.vm as unknown as { openExisting: (id: string) => Promise<void>; openDecisions: (id: string) => Promise<void> }
    try {
      await editor.openExisting('checkout')
      await flushPromises()
      expect(wrapper.get('[role=dialog]').attributes('aria-label')).toBe('Edit workspace')
      await wrapper.get('.panel-close').trigger('click')
      await editor.openDecisions('checkout')
      await flushPromises()
      expect(wrapper.get('#tab-group-editor-title').text()).toBe('Decisions and checkpoints')
      expect(document.activeElement).toBe(wrapper.get('[role=dialog]').element)
      await wrapper.get('.workspace-editor-back').trigger('click')
      expect(wrapper.get<HTMLInputElement>('#tab-group-name').element.value).toBe('Checkout')
    } finally { wrapper.unmount() }
  })

  it('shows the decisions as the editor appears, so its late loads never take focus back', async () => {
    const state: BrowserState = {
      revision: 1,
      tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
      mcpUrl: '', profilePath: '', savedTabGroups: [],
      mcpTabGroups: [{ id: 'checkout', name: 'Checkout', description: '', color: 'blue', createdAt: '', lastUsedAt: '',
        tabCount: 0, activeTabId: null, storageOriginCount: 0,
        navigationPolicy: { mode: 'unrestricted', rules: [] } }]
    }
    let finishAudit!: () => void
    Object.defineProperty(window, 'hronaut', { configurable: true, value: {
      getState: vi.fn(async () => state),
      onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
      listWorkspaceNavigationAudit: vi.fn(() => new Promise<never[]>((resolve) => { finishAudit = () => resolve([]) }))
    } })
    const wrapper = mount(WorkspaceEditor, {
      attachTo: document.body,
      global: { plugins: [createHronautI18n('en-US')] },
      props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
        'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
    })
    const editor = wrapper.vm as unknown as { openDecisions: (id: string) => Promise<void> }
    try {
      const opening = editor.openDecisions('checkout')
      await vi.waitFor(() => expect(wrapper.find('#tab-group-editor-title').exists()).toBe(true))
      expect(wrapper.get('#tab-group-editor-title').text()).toBe('Decisions and checkpoints')
      expect(document.activeElement).toBe(wrapper.get('[role=dialog]').element)
      // You move on while the workspace's history is still loading: its arrival leaves you there.
      const close = wrapper.get<HTMLButtonElement>('.panel-close').element
      close.focus()
      finishAudit()
      await opening
      await flushPromises()
      expect(document.activeElement).toBe(close)
    } finally { wrapper.unmount() }
  })
})
