import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sites } from './workspace-sites.js'
import type { BrowserWorkspaceSite } from '../../src/shared/types.js'
import { nextTick, shallowRef } from 'vue'
import WorkspaceEditor from '../../src/renderer/src/features/workspaces/WorkspaceEditor.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserState } from '../../src/shared/types.js'

const originalBrowser = Object.getOwnPropertyDescriptor(window, 'hronaut')
afterEach(() => {
  if (originalBrowser) Object.defineProperty(window, 'hronaut', originalBrowser)
  else Reflect.deleteProperty(window, 'hronaut')
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: Error) => void
  const promise = new Promise<T>((finish, fail) => { resolve = finish; reject = fail })
  return { promise, resolve, reject }
}

function stateWith(ids = ['old', 'new', 'choice']): BrowserState {
  return {
    revision: 1,
    tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false,
    mcpUrl: '', profilePath: '', savedTabGroups: [],
    mcpTabGroups: ids.map(id => ({ id, name: `${id} workspace`, description: '', color: 'purple',
      createdAt: '', lastUsedAt: '', tabCount: 0, activeTabId: null, storageOriginCount: 0,
      navigationPolicy: { mode: 'unrestricted', rules: [] } }))
  }
}

function setup(initial = stateWith(), refreshed = initial) {
  const browser = {
    getState: vi.fn(async () => refreshed),
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => [] as BrowserWorkspaceSite[]),
    listWorkspaceNavigationAudit: vi.fn(async () => [])
  }
  Object.defineProperty(window, 'hronaut', { configurable: true, value: browser })
  const current = shallowRef(initial)
  const wrapper = mount(WorkspaceEditor, {
    global: { plugins: [createHronautI18n('en-US')], stubs: {
      WorkspaceContinuityPanel: true, HumanWaitingPanel: true,
      BrowserImportPanel: { props: ['workspaceId'], template: '<div data-test="import-target">{{ workspaceId }}</div>' }
    } },
    props: { open: false, readState: () => current.value, canPresent: true, formatNumber: String,
      syncState: async (next: BrowserState | Promise<BrowserState>) => { current.value = await next; await nextTick() },
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  const editor = wrapper.vm as unknown as {
    openTransfer: (id?: string) => Promise<void>
    openExisting: (id: string) => Promise<void>
  }
  const source = () => wrapper.get<HTMLSelectElement>('#workspace-transfer-source').element.value
  const destination = () => wrapper.get<HTMLSelectElement>('#workspace-transfer-target').element.value
  return { browser, wrapper, editor, source, destination }
}

describe('workspace transfer presentation ownership', () => {
  for (const phase of ['state', 'origins'] as const) {
    it.each(['success', 'failure'] as const)(`preserves a newer editor destination after stale transfer ${phase} %s`, async outcome => {
      const { browser, wrapper, editor } = setup()
      const state = deferred<BrowserState>()
      const origins = deferred<BrowserWorkspaceSite[]>()
      if (phase === 'state') browser.getState.mockReturnValueOnce(state.promise)
      else browser.listWorkspaceSites.mockReturnValueOnce(origins.promise)
      try {
        const older = editor.openTransfer('old')
        await flushPromises()
        await editor.openExisting('new')
        await flushPromises()
        if (phase === 'state') {
          if (outcome === 'success') state.resolve(stateWith())
          else state.reject(new Error('Obsolete state read'))
        } else if (outcome === 'success') origins.resolve(sites('https://stale.example'))
        else origins.reject(new Error('Obsolete origin read'))
        await expect(older).resolves.toBeUndefined()
        await flushPromises()
        expect(wrapper.get<HTMLInputElement>('#tab-group-name').element.value).toBe('new workspace')
        await wrapper.findAll('button').find(button => button.text() === 'From a browser…')!.trigger('click')
        await flushPromises()
        expect(wrapper.get('[data-test="import-target"]').text()).toBe('new')
      } finally { wrapper.unmount() }
    })
  }

  it.each(['success', 'failure'] as const)('preserves a user-selected import destination after origin loading %s', async outcome => {
    const { browser, wrapper, editor, destination } = setup()
    const origins = deferred<BrowserWorkspaceSite[]>()
    browser.listWorkspaceSites.mockReturnValueOnce(origins.promise)
    try {
      const opening = editor.openTransfer('old')
      await flushPromises()
      await wrapper.get('#workspace-transfer-target').setValue('choice')
      expect(destination()).toBe('choice')
      if (outcome === 'success') origins.resolve(sites('https://source.example'))
      else origins.reject(new Error('Origin inventory unavailable'))
      await opening
      await flushPromises()
      expect(destination()).toBe('choice')
      const importButton = wrapper.findAll('button').find(button => button.text() === 'From a browser…')!
      await importButton.trigger('click')
      await flushPromises()
      expect(wrapper.get('[data-test="import-target"]').text()).toBe('choice')
    } finally { wrapper.unmount() }
  })

  it('keeps the workspaces of the newer transfer when older state loading finishes last', async () => {
    const { browser, wrapper, editor, source, destination } = setup()
    const pending = deferred<BrowserState>()
    browser.getState.mockReturnValueOnce(pending.promise)
    try {
      const older = editor.openTransfer('old')
      await editor.openTransfer('new')
      await flushPromises()
      expect([source(), destination()]).toEqual(['new', 'old'])
      pending.resolve(stateWith())
      await older
      await flushPromises()
      expect([source(), destination()]).toEqual(['new', 'old'])
    } finally { wrapper.unmount() }
  })

  it.each([undefined, 'new'])('starts from workspace %s of the accepted refreshed state', async preferred => {
    const { wrapper, editor, source, destination } = setup(stateWith([]), stateWith())
    try {
      await editor.openTransfer(preferred)
      await flushPromises()
      expect([source(), destination()]).toEqual(preferred ? ['new', 'old'] : ['old', 'new'])
    } finally { wrapper.unmount() }
  })

  it('initializes the current error presentation without a workspace to copy to or import into', async () => {
    const { browser, wrapper, editor, destination } = setup()
    try {
      await editor.openExisting('new')
      browser.getState.mockRejectedValueOnce(new Error('Current state read failed'))
      await editor.openTransfer('old')
      await flushPromises()
      expect(wrapper.text()).toContain('Current state read failed')
      expect(destination()).toBe('')
      expect(wrapper.findAll('button').find(button => button.text() === 'From a browser…')!.attributes()).toHaveProperty('disabled')
    } finally { wrapper.unmount() }
  })
})
