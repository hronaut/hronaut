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
  Object.defineProperty(window, 'hronaut', { configurable: true, value: {
    getState: vi.fn(async () => state),
    listWorkspaceStorageOrigins: vi.fn(async () => []),
    listWorkspaceNavigationAudit: vi.fn(async () => [])
  } })
  const wrapper = mount(WorkspaceEditor, {
    attachTo: document.body,
    global: { plugins: [createHronautI18n('en-US')] },
    props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
      'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
  })
  const editor = wrapper.vm as unknown as { openNew: () => Promise<void>; openExisting: (id: string) => Promise<void> }
  return { wrapper, editor }
}

describe('workspace editor cards', () => {
  it('sorts the sections into tabs when editing and shows one at a time', async () => {
    const { wrapper, editor } = mountEditor()
    try {
      await editor.openExisting('research')
      await flushPromises()
      expect(wrapper.get('#tab-group-editor-title').text()).toBe('Research')
      expect(wrapper.get('[role=dialog]').attributes('aria-label')).toBe('Edit workspace')
      const tabs = wrapper.findAll('[role=tab]')
      expect(tabs.map(tab => tab.text())).toEqual(['General', 'Access', 'Activity', 'Data'])
      const probes = ['#tab-group-name', '#workspace-websites', '.workspace-editor-activity', '#workspace-transfer-source']
      for (const [index, tab] of tabs.entries()) {
        await tab.trigger('click')
        expect(probes.map(probe => (wrapper.get(probe).element as HTMLElement).closest('[style*="display: none"]') === null))
          .toEqual(probes.map((_probe, other) => other === index))
      }
    } finally { wrapper.unmount() }
  })

  it('creates on one page without tabs, deletion or website data transfer', async () => {
    const { wrapper, editor } = mountEditor()
    try {
      await editor.openNew()
      await flushPromises()
      expect(wrapper.findAll('[role=tab]')).toHaveLength(0)
      expect(wrapper.findAll('[role=switch]')).toHaveLength(3)
      expect(wrapper.find('[style*="display: none"]').exists()).toBe(false)
      expect(wrapper.find('.workspace-danger-zone').exists()).toBe(false)
      expect(wrapper.find('#workspace-transfer-source').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('saves only changes and says what a disabled Save or Delete waits for', async () => {
    const { wrapper, editor } = mountEditor()
    const note = (): string => wrapper.find('.workspace-editor-note').exists() ? wrapper.get('.workspace-editor-note').text() : ''
    const save = (): boolean => !wrapper.get<HTMLButtonElement>('footer .primary').element.disabled
    try {
      await editor.openExisting('research')
      await flushPromises()
      expect([save(), note()]).toEqual([false, ''])
      const name = wrapper.get('#tab-group-name')
      await name.setValue('Research 2')
      expect([save(), note()]).toEqual([true, 'Unsaved changes'])
      await name.setValue(' ')
      expect([save(), note()]).toEqual([false, 'Enter a workspace name.'])
      await name.setValue('Research')
      expect([save(), note()]).toEqual([false, ''])
      await wrapper.get('input[value="restricted"]').setValue(true)
      expect([save(), note()]).toEqual([false, 'Add at least one allowed website in Access.'])
      const remove = wrapper.get<HTMLButtonElement>('.workspace-danger-zone button')
      expect(remove.element.disabled).toBe(false)
      const protect = wrapper.findAll('.ui-switch').find(row => row.text().includes('Protect from deletion'))!
      await protect.get('input').setValue(true)
      expect(remove.element.disabled).toBe(true)
      expect(wrapper.get('#workspace-delete-help').text()).toBe('Turn off protection to delete it.')
    } finally { wrapper.unmount() }
  })

  it('draws the allowed sites of a restricted workspace in the shared textarea', async () => {
    const { wrapper, editor } = mountEditor({ mode: 'restricted', rules: ['https://shop.example'] })
    try {
      await editor.openExisting('research')
      await flushPromises()
      const rules = wrapper.get<HTMLTextAreaElement>('#workspace-navigation-rules')
      expect(rules.element.tagName).toBe('TEXTAREA')
      expect(rules.classes()).toEqual(expect.arrayContaining(['ui-control', 'ui-textarea']))
      expect(rules.element.value).toBe('https://shop.example')
      expect(wrapper.get('label[for="workspace-navigation-rules"]').text()).not.toBe('')
    } finally { wrapper.unmount() }
  })

  it('draws the workspace pickers with the shared select, keeping their ids', async () => {
    const { wrapper, editor } = mountEditor()
    try {
      await editor.openExisting('research')
      await flushPromises()
      for (const id of ['#workspace-transfer-source', '#workspace-transfer-target']) {
        const select = wrapper.get(id)
        expect(select.element.tagName, id).toBe('SELECT')
        expect(select.classes(), id).toEqual(expect.arrayContaining(['ui-control', 'ui-select']))
      }
      await wrapper.get('.panel-close').trigger('click')
      await editor.openNew()
      await flushPromises()
      await wrapper.get('input[value="fork-workspace"]').setValue(true)
      expect(wrapper.get('#workspace-fork-source').classes()).toEqual(expect.arrayContaining(['ui-control', 'ui-select']))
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

describe('workspace editor card styles', () => {
  it('draws the options card as a Settings card, with a hairline between options', () => {
    const card = ruleBody(workspaces, '.workspace-options')
    expect(card).toMatch(/border:\s*1px solid var\(--border-soft\);/u)
    expect(card).toMatch(/border-radius:\s*var\(--corner-3\);/u)
    expect(card).toMatch(/background:\s*var\(--surface\);/u)
    expect(card).toMatch(/box-shadow:\s*var\(--elevation-1\);/u)
    expect(ruleBody(workspaces, '.workspace-options > * + *')).toMatch(/border-top:\s*1px solid var\(--border-soft\);/u)
  })

  it('keeps a visible system focus outline on the editor\'s shared controls under forced colors', () => {
    const editorFocus = ruleBody(workspaces, '.workspace-editor .ui-control:focus-visible')
    // The editor's own focus ring is a shadow, which forced colors drop; it must not clear the primitives' outline.
    expect(editorFocus).not.toMatch(/(?:^|[;\s])outline\s*:/u)
    const primitives = withoutComments(readFileSync(join(stylesRoot, 'primitives.css'), 'utf8'))
    const forced = mediaBlock(primitives, 'forced-colors: active')
    expect(forced).toMatch(/\.ui-control:focus-visible[^{]*\{[^}]*outline:\s*2px solid Highlight;/u)
  })
})
