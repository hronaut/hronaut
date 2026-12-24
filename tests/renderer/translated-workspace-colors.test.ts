import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import WorkspaceEditor from '../../src/renderer/src/features/workspaces/WorkspaceEditor.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import { localeMessages } from '../../src/shared/i18n.js'
import { SUPPORTED_LOCALES } from '../../src/shared/locale.js'
import { BROWSER_TAB_GROUP_COLORS } from '../../src/shared/tab-groups.js'
import type { BrowserState } from '../../src/shared/types.js'

// The workspace editor named its colors "Blue", "Purple" in every language.

const state: BrowserState = { revision: 1, tabs: [], closedTabs: [], activeTabId: null, allHumanInteractionLocked: false, mcpUrl: '', profilePath: '', mcpTabGroups: [], savedTabGroups: [] }
const german = ['Grau', 'Blau', 'Türkis', 'Grün', 'Gelb', 'Orange', 'Rot', 'Rosa', 'Violett']

const originalBrowser = Object.getOwnPropertyDescriptor(window, 'hronaut')
const unmounts: (() => void)[] = []
afterEach(() => {
  unmounts.splice(0).forEach(unmount => unmount())
  if (originalBrowser) Object.defineProperty(window, 'hronaut', originalBrowser)
  else Reflect.deleteProperty(window, 'hronaut')
})

describe('workspace colors in the interface language', () => {
  it('names the workspace editor’s color choices in German', async () => {
    Object.defineProperty(window, 'hronaut', { configurable: true, value: {
      getState: vi.fn(async () => state),
      onWorkspaceTransferProgress: vi.fn(() => () => {}), listWorkspaceSites: vi.fn(async () => []),
      listWorkspaceNavigationAudit: vi.fn(async () => [])
    } })
    const wrapper = mount(WorkspaceEditor, {
      attachTo: document.body,
      global: { plugins: [createHronautI18n('de-DE')] },
      props: { open: false, readState: () => state, canPresent: true, formatNumber: String, syncState: async () => undefined,
        'onUpdate:open': (open: boolean) => { void wrapper.setProps({ open }) } }
    })
    unmounts.push(() => wrapper.unmount())
    await (wrapper.vm as unknown as { openNew: () => Promise<void> }).openNew()
    await nextTick()
    await wrapper.get('.workspace-color button').trigger('click')
    expect(wrapper.findAll('[role=radio][data-color]').map(radio => radio.attributes('aria-label'))).toEqual(german)
  })

  it('has a name for every workspace color in every language', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(Object.keys(localeMessages[locale].workspaceEditor.colors)).toEqual([...BROWSER_TAB_GROUP_COLORS])
    }
    expect(Object.values(localeMessages['en-US'].workspaceEditor.colors)).toEqual(['Gray', 'Blue', 'Cyan', 'Green', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple'])
  })
})
