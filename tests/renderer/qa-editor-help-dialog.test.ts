import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HelpDialog from '../../src/renderer/src/features/help/HelpDialog.vue'
import WorkspaceEditor from '../../src/renderer/src/features/workspaces/WorkspaceEditor.vue'
import { useHelpDialogController } from '../../src/renderer/src/features/help/useHelpDialogController.js'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserState, BrowserWorkspaceNavigationPolicy } from '../../src/shared/types.js'

// Regression coverage for #867 (workspace editor cards and per-platform shortcut keys), deferred to the redesign QA
// pass. jsdom has no layout or animation, so the chevron and card drawing are checked from the stylesheets.

const t = createHronautI18n('en-US').global.t as (key: string) => string

async function openShortcuts(platform: string) {
  const controller = useHelpDialogController({ beforeOpen: vi.fn(), translate: (key) => t(key), platform })
  const view = render(HelpDialog, {
    global: { plugins: [createHronautI18n('en-US')] },
    props: {
      controller,
      currentVersion: '3.0.0',
      openUrl: vi.fn(async () => undefined),
      openSupportSettings: vi.fn(),
      releaseHistoryController: { openDialog: vi.fn() } as never,
      reportLayout: vi.fn()
    }
  })
  controller.openDialog('shortcuts')
  const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })
  const keysOf = (label: string): string[] => {
    const row = screen.getByText(label, { selector: 'dt' }).closest('.shortcut-row')
    expect(row, label).not.toBeNull()
    return [...row!.querySelectorAll('kbd')].map((key) => key.textContent ?? '')
  }
  const allKeys = (): string[] => [...dialog.querySelectorAll('kbd')].map((key) => key.textContent ?? '')
  return { controller, view, dialog, keysOf, allKeys }
}

describe('Keyboard shortcuts keycaps per platform', () => {
  it('writes keys as macOS does, with only the macOS keys of shortcuts that differ there', async () => {
    const { controller, view, keysOf, allKeys } = await openShortcuts('darwin')
    try {
      expect(keysOf('Focus the address bar')).toEqual(['⌘', 'L'])
      expect(keysOf('Reload without cached files')).toEqual(['⌘', '⇧', 'R'])
      expect(keysOf('Pick an element for agent context')).toEqual(['⌘', '⌥', 'C'])
      expect(keysOf('Open browsing history')).toEqual(['⌘', 'Y'])
      expect(keysOf('Toggle developer tools')).toEqual(['⌘', '⌥', 'I'])
      expect(keysOf('Clear browsing data')).toEqual(['⌘', '⇧', 'Delete'])
      expect(keysOf('Go to a pinned workspace (1–9 from the top)')).toEqual(['⌃', '1–9'])
      expect(keysOf('Go to the previous workspace (press again to go further back)')).toEqual(['⌃', '0'])
      expect(keysOf('Move to the next tab')).toEqual(['⌃', 'Tab'])
      expect(keysOf('Move to the previous tab')).toEqual(['⌃', '⇧', 'Tab'])
      expect(keysOf('Move to website tab 1–8')).toEqual(['⌘', '1–8'])
      expect(keysOf('Reset page zoom')).toEqual(['⌘', '0'])
      expect(allKeys().filter((key) => /Ctrl|Shift|Alt|Cmd|Option|Control|F12|\//u.test(key))).toEqual([])
    } finally {
      view.unmount()
      controller.dispose()
    }
  })

  it('writes keys in words elsewhere, with only that platform\'s keys', async () => {
    const { controller, view, dialog, keysOf, allKeys } = await openShortcuts('linux')
    try {
      expect(keysOf('Focus the address bar')).toEqual(['Ctrl', 'L'])
      expect(keysOf('Reload without cached files')).toEqual(['Ctrl', 'Shift', 'R'])
      expect(keysOf('Pick an element for agent context')).toEqual(['Ctrl', 'Shift', 'C'])
      expect(keysOf('Open browsing history')).toEqual(['Ctrl', 'H'])
      expect(keysOf('Toggle developer tools')).toEqual(['F12'])
      expect(keysOf('Go to a pinned workspace (1–9 from the top)')).toEqual(['Alt', '1–9'])
      expect(keysOf('Move to the previous tab')).toEqual(['Ctrl', 'Shift', 'Tab'])
      expect(keysOf('Move to website tab 1–8')).toEqual(['Ctrl', '1–8'])
      expect(allKeys().filter((key) => /[⌘⇧⌥⌃]|Cmd|Option|\//u.test(key))).toEqual([])
      expect(dialog.querySelectorAll('.shortcut-row')).toHaveLength(controller.shortcuts.value.length)
    } finally {
      view.unmount()
      controller.dispose()
    }
  })

  it('writes Windows keys the same way as Linux', async () => {
    const { controller, view, keysOf } = await openShortcuts('win32')
    try {
      expect(controller.mac).toBe(false)
      expect(keysOf('Reopen the last closed tab')).toEqual(['Ctrl', 'Shift', 'T'])
      expect(keysOf('Toggle developer tools')).toEqual(['F12'])
    } finally {
      view.unmount()
      controller.dispose()
    }
  })
})

const originalHronaut = Object.getOwnPropertyDescriptor(window, 'hronaut')
afterEach(() => {
  if (originalHronaut) Object.defineProperty(window, 'hronaut', originalHronaut)
  else Reflect.deleteProperty(window, 'hronaut')
})

function mountEditor(navigationPolicy: BrowserWorkspaceNavigationPolicy = { mode: 'unrestricted', rules: [] }) {
  const state: BrowserState = {
    revision: 1,
    tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false, mcpUrl: '', profilePath: '', savedTabGroups: [],
    mcpTabGroups: ['research', 'checkout'].map((id) => ({
      id, name: id === 'research' ? 'Research' : 'Checkout', description: '', color: 'purple' as const, createdAt: '', lastUsedAt: '',
      tabCount: 0, activeTabId: null, storageOriginCount: 0, navigationPolicy
    }))
  }
  const browser = {
    getState: vi.fn(async () => state),
    updateTabGroup: vi.fn(async (id: string, change: Partial<BrowserState['mcpTabGroups'][number]>) => {
      state.mcpTabGroups = state.mcpTabGroups.map(group => group.id === id ? { ...group, ...change } : group)
      return state
    }),
    updateWorkspaceNavigationPolicy: vi.fn(async (id: string, policy: BrowserWorkspaceNavigationPolicy) => {
      state.mcpTabGroups = state.mcpTabGroups.map(group => group.id === id ? { ...group, navigationPolicy: policy } : group)
      return state
    }),
    onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
    listWorkspaceNavigationAudit: vi.fn(async () => [])
  }
  Object.defineProperty(window, 'hronaut', { configurable: true, value: browser })
  const wrapper = mount(WorkspaceEditor, {
    attachTo: document.body,
    global: { plugins: [createHronautI18n('en-US')] },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  const editor = wrapper.vm as unknown as { openNew: () => Promise<void>; openExisting: (id: string) => Promise<void> }
  return { wrapper, editor, browser }
}

describe('workspace editor', () => {
  it('shows an open workspace on one screen, with a page to go back from for its decisions and copying', async () => {
    const { wrapper, editor } = mountEditor()
    const shown = (probe: string): boolean => wrapper.find(probe).exists() && (wrapper.get(probe).element as HTMLElement).closest('[style*="display: none"]') === null
    try {
      await editor.openExisting('research')
      await flushPromises()
      expect(wrapper.get('[role=dialog]').attributes('aria-label')).toBe('Edit workspace')
      expect(wrapper.findAll('[role=tab]')).toHaveLength(0)
      // Nothing waits for a Save.
      expect(wrapper.find('footer').exists()).toBe(false)
      expect(['#tab-group-name', '.workspace-websites', '.workspace-danger-zone', '.workspace-continuity'].map(shown)).toEqual([true, true, true, false])
      await wrapper.get('.workspace-row--link').trigger('click')
      expect(wrapper.get('#tab-group-editor-title').text()).toBe('Decisions and checkpoints')
      expect(['#tab-group-name', '.workspace-danger-zone', '.workspace-continuity'].map(shown)).toEqual([false, false, true])
      expect(document.activeElement).toBe(wrapper.get('[role=dialog]').element)
      await wrapper.get('.workspace-editor-back').trigger('click')
      await wrapper.findAll('button').find(button => button.text() === 'From a workspace…')!.trigger('click')
      expect(['#workspace-transfer-source', '.workspace-transfer-button', '.workspace-danger-zone'].map(shown)).toEqual([true, true, false])
      await wrapper.get('.workspace-editor-back').trigger('click')
      expect(wrapper.get<HTMLInputElement>('#tab-group-name').element.value).toBe('Research')
    } finally { wrapper.unmount() }
  })

  it('creates with a name alone, the rest folded away and nothing to delete or copy yet', async () => {
    const { wrapper, editor } = mountEditor()
    try {
      await editor.openNew()
      await flushPromises()
      expect(wrapper.get<HTMLDetailsElement>('details.workspace-options').element.open).toBe(false)
      expect(wrapper.get<HTMLButtonElement>('footer .primary').element.disabled).toBe(false)
      expect(wrapper.find('.workspace-danger-zone').exists()).toBe(false)
      expect(wrapper.find('#workspace-transfer-source').exists()).toBe(false)
      await wrapper.get('#tab-group-name').setValue(' ')
      expect(wrapper.get<HTMLButtonElement>('footer .primary').element.disabled).toBe(true)
    } finally { wrapper.unmount() }
  })

  it('saves a choice as it is made, and says what a disabled Delete waits for', async () => {
    const { wrapper, editor, browser } = mountEditor()
    try {
      await editor.openExisting('research')
      await flushPromises()
      await wrapper.get('#tab-group-name').setValue('Research 2')
      await wrapper.get('[data-value="copy"]').trigger('click')
      await flushPromises()
      expect(browser.updateTabGroup.mock.calls).toEqual([['research', { name: 'Research 2' }], ['research', { agentAccess: false }]])
      expect(wrapper.get('.workspace-editor-header-actions [role=status]').text()).toBe('Saved')
      const remove = wrapper.get<HTMLButtonElement>('.workspace-danger-zone button')
      expect(remove.element.disabled).toBe(false)
      await wrapper.findAll('.ui-switch').find(row => row.text().includes('Protect from deletion'))!.get('input').setValue(true)
      expect(remove.element.disabled).toBe(true)
      expect(wrapper.get('#workspace-delete-help').text()).toBe('Turn off protection to delete it.')
    } finally { wrapper.unmount() }
  })

  it('lists the websites of a limited workspace, adds typed ones and keeps the last', async () => {
    const { wrapper, editor, browser } = mountEditor({ mode: 'restricted', rules: ['https://shop.example'] })
    const listed = (): string[] => wrapper.findAll('.workspace-website').map(chip => chip.text())
    try {
      await editor.openExisting('research')
      await flushPromises()
      expect(listed()).toEqual(['shop.example'])
      expect(wrapper.get<HTMLButtonElement>('.workspace-website button').element.disabled).toBe(true)
      const field = wrapper.get<HTMLInputElement>('#workspace-add-website')
      await field.setValue('pay.example/checkout')
      await field.trigger('keydown', { key: 'Enter' })
      await flushPromises()
      expect(field.element.value).toBe('')
      expect(listed()).toEqual(['shop.example', 'pay.example'])
      expect(browser.updateWorkspaceNavigationPolicy).toHaveBeenLastCalledWith('research', { mode: 'restricted', rules: ['https://shop.example', 'https://pay.example'] })
      // A pasted list keeps its lines apart.
      const paste = Object.assign(new Event('paste', { cancelable: true }), { clipboardData: { getData: () => 'a.example\nb.example\n' } })
      field.element.dispatchEvent(paste)
      await flushPromises()
      expect(paste.defaultPrevented).toBe(true)
      expect(listed()).toEqual(['shop.example', 'pay.example', 'a.example', 'b.example'])
      await wrapper.get('[aria-label="Remove shop.example"]').trigger('click')
      await flushPromises()
      expect(listed()).toEqual(['pay.example', 'a.example', 'b.example'])
      // The button that had the focus is gone.
      expect(document.activeElement).toBe(field.element)
    } finally { wrapper.unmount() }
  })
})

const stylesRoot = join(process.cwd(), 'src/renderer/src/styles')
const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//gu, '')
const workspaces = withoutComments(readFileSync(join(stylesRoot, 'workspaces.css'), 'utf8'))

function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const body = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, 'u').exec(css)?.[1]
  expect(body, selector).toBeDefined()
  return body!
}

function mediaBlock(css: string, query: string): string {
  const start = css.indexOf(`@media (${query})`)
  expect(start, query).toBeGreaterThanOrEqual(0)
  const open = css.indexOf('{', start)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    else if (css[index] === '}' && --depth === 0) return css.slice(open + 1, index)
  }
  throw new Error(`Unclosed @media (${query})`)
}

describe('workspace editor styles', () => {
  it('separates its rows with hairlines on one surface', () => {
    expect(ruleBody(workspaces, '.workspace-row')).toMatch(/border-top:\s*1px solid var\(--border-soft\);/u)
    expect(ruleBody(workspaces, '.workspace-row')).not.toMatch(/background/u)
  })

  it('keeps a visible system focus outline on the editor\'s shared controls under forced colors', () => {
    // Its own focus rules must not clear the primitives' outline.
    expect(ruleBody(workspaces, '.workspace-websites__list > .ui-control:focus-visible')).not.toMatch(/(?:^|[;\s])outline\s*:/u)
    const primitives = withoutComments(readFileSync(join(stylesRoot, 'primitives.css'), 'utf8'))
    const forced = mediaBlock(primitives, 'forced-colors: active')
    expect(forced).toMatch(/\.ui-control:focus-visible[^{]*\{[^}]*outline:\s*2px solid Highlight;/u)
  })
})
