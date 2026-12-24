import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import BrowserImportPanel from '../../src/renderer/src/components/BrowserImportPanel.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserImportApi, BrowserImportProfile, BrowserImportSite } from '../../src/shared/browser-import.js'
import type { BrowserState, HronautApi } from '../../src/shared/types.js'
const state = { tabs: [], mcpTabGroups: [], savedTabGroups: [{ id: 'chosen', name: 'Chosen workspace' }] } as unknown as BrowserState
function setup(current = state, profiles: BrowserImportProfile[] = [{ id: 'source', browser: 'Chrome', name: 'Work' }]) {
  const browserImport = { list: vi.fn(async () => ({ ok: true, value: profiles })), preview: vi.fn(async () => ({ ok: true, value: { id: 'preview', expiresAt: Date.now() + 10000, skipped: 3, sites: [{ domain: 'first.test', hosts: ['first.test', 'mail.first.test'], lastUsed: Date.now(), tracker: false, status: 'new' }, { domain: 'second.test', hosts: ['second.test'], lastUsed: null, tracker: false, status: 'new' }] as BrowserImportSite[] } })), cancel: vi.fn(async () => {}), commit: vi.fn<BrowserImportApi['commit']>(async () => ({ ok: true, value: { sites: [{ domain: 'first.test', outcome: 'imported' }, { domain: 'second.test', outcome: 'imported' }], recoveryRequired: false } })) }
  const archive = vi.fn(async () => current)
  const reload = vi.fn(async () => current)
  const copyText = vi.fn<(text: string) => Promise<void>>(async () => {})
  const browser = { browserImport, reload, copyText, getState: vi.fn(async () => current), saveAndCloseTabGroup: archive, restoreSavedTabGroup: vi.fn(async () => current) } as unknown as HronautApi
  const wrapper = mount(BrowserImportPanel, { props: { workspaceId: 'chosen', state: current, browser, syncState: async value => { await value } }, global: { plugins: [createHronautI18n('en-US')] } })
  const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
  return { wrapper, browserImport, button, archive, copyText, reload }
}
const selectAll = (wrapper: ReturnType<typeof setup>['wrapper']) => wrapper.get('.browser-import-toolbar input').setValue(true)
describe('browser import picker', () => {
  it('keeps the destination visible and does not read cookies until Continue', async () => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('Chosen workspace')
      expect(browserImport.preview).not.toHaveBeenCalled()
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenCalledWith('chosen', 'source')
      expect(wrapper.text()).toContain('0 of 2 sites selected')
      expect(browserImport.commit).not.toHaveBeenCalled()
    } finally { wrapper.unmount() }
  })
  it('shows a failure from the main process without Electron\'s IPC wrapper', async () => {
    const list = vi.fn(async () => { throw new Error("Error invoking remote method 'browser-import:list': Error: Збережені робочі простори недоступні.") })
    const browser = { browserImport: { list, preview: vi.fn(), cancel: vi.fn(async () => {}), commit: vi.fn() }, getState: vi.fn(async () => state) } as unknown as HronautApi
    const wrapper = mount(BrowserImportPanel, { props: { workspaceId: 'chosen', state, browser, syncState: async value => { await value } }, global: { plugins: [createHronautI18n('en-US')] } })
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('Збережені робочі простори недоступні.')
      expect(wrapper.text()).not.toContain('Error invoking remote method')
    } finally { wrapper.unmount() }
  })
  it('shows display names while selecting a duplicate-named profile by its opaque ID', async () => {
    const { wrapper, browserImport, button } = setup(state, [
      { id: 'first-id', browser: 'Chrome', name: 'Avery · Default' },
      { id: 'second-id', browser: 'Chrome', name: 'Avery · Profile 10' }
    ])
    try {
      await flushPromises()
      expect(wrapper.findAll('.browser-import-profiles label').map(option => `${option.get('strong').text()} · ${option.get('small').text()}`)).toEqual(['Chrome · Avery · Default', 'Chrome · Avery · Profile 10'])
      await wrapper.get('input[name="browser-import-profile"][value="second-id"]').setValue()
      expect(browserImport.preview).not.toHaveBeenCalled()
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenCalledExactlyOnceWith('chosen', 'second-id')
    } finally { wrapper.unmount() }
  })
  it('keeps the chosen profile after Back, which lists the profiles again under new IDs', async () => {
    const { wrapper, browserImport, button } = setup(state, [
      { id: 'chrome-id', browser: 'Chrome', name: 'Default' },
      { id: 'chromium-id', browser: 'Chromium', name: 'Default' }
    ])
    const chosenId = () => (wrapper.findAll<HTMLInputElement>('input[name="browser-import-profile"]').find(option => option.element.checked)?.element.value ?? '')
    try {
      await flushPromises()
      await wrapper.get('input[name="browser-import-profile"][value="chromium-id"]').setValue()
      await button('Continue').trigger('click'); await flushPromises()
      browserImport.list.mockResolvedValueOnce({ ok: true, value: [
        { id: 'new-chrome-id', browser: 'Chrome', name: 'Default' },
        { id: 'new-chromium-id', browser: 'Chromium', name: 'Default' }
      ] })
      await button('Back').trigger('click'); await flushPromises()
      // Back chose the first profile, so the next Continue read Chrome's.
      expect(chosenId()).toBe('new-chromium-id')
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenLastCalledWith('chosen', 'new-chromium-id')

      // Profiles in different folders that now read the same can't say which one was chosen, so nothing is chosen for
      // the person and Continue cannot read another profile.
      const twin = { browser: 'Chromium', name: 'Default' }
      browserImport.list.mockResolvedValueOnce({ ok: true, value: [
        { id: 'one-id', browser: 'Chrome', name: 'Default' },
        { id: 'two-id', ...twin },
        { id: 'three-id', ...twin }
      ] })
      await button('Back').trigger('click'); await flushPromises()
      expect(chosenId()).toBe('')
      expect(button('Continue').attributes('disabled')).toBeDefined()
    } finally { wrapper.unmount() }
  })
  it('chooses nothing after Back when the chosen profile is gone', async () => {
    const { wrapper, browserImport, button } = setup(state, [
      { id: 'default-id', browser: 'Chrome', name: 'Default' },
      { id: 'work-id', browser: 'Chrome', name: 'Work' }
    ])
    try {
      await flushPromises()
      await wrapper.get('input[name="browser-import-profile"][value="work-id"]').setValue()
      await button('Continue').trigger('click'); await flushPromises()
      browserImport.list.mockResolvedValueOnce({ ok: true, value: [{ id: 'new-default-id', browser: 'Chrome', name: 'Default' }] })
      await button('Back').trigger('click'); await flushPromises()
      expect((wrapper.findAll<HTMLInputElement>('input[name="browser-import-profile"]').find(option => option.element.checked)?.element.value ?? '')).toBe('')
      expect(button('Continue').attributes('disabled')).toBeDefined()
    } finally { wrapper.unmount() }
  })
  it('preserves hidden selections, uses matching bulk selection and commits only the chosen domains', async () => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises(); await button('Continue').trigger('click'); await flushPromises()
      await wrapper.get('input[value="first.test"]').setValue(true)
      await wrapper.get('#browser-import-filter').setValue('second')
      await selectAll(wrapper)
      expect(wrapper.text()).toContain('2 of 2 sites selected')
      await button('Import into “Chosen workspace”').trigger('click'); await flushPromises()
      expect(browserImport.commit).toHaveBeenCalledWith('preview', ['first.test', 'second.test'], 'replace')
      expect(wrapper.text()).toContain('Import finished')
    } finally { wrapper.unmount() }
  })
  it('imports into an active workspace without archiving or closing its tabs', async () => {
    const active = { ...state, mcpTabGroups: state.savedTabGroups, savedTabGroups: [], tabs: [{ id: 'live-tab', mcpGroupId: 'chosen' }] } as unknown as BrowserState
    const { wrapper, browserImport, button, archive } = setup(active)
    try {
      await flushPromises(); await button('Continue').trigger('click'); await flushPromises()
      await selectAll(wrapper)
      expect(button('Import into “Chosen workspace”').attributes('disabled')).toBeUndefined()
      await button('Import into “Chosen workspace”').trigger('click'); await flushPromises()
      expect(browserImport.commit).toHaveBeenCalledWith('preview', ['first.test', 'second.test'], 'replace')
      expect(archive).not.toHaveBeenCalled()
      expect(wrapper.text()).toContain('Import finished')
    } finally { wrapper.unmount() }
  })
  it('asks what to do with sites that have data, keeps trackers out of Select all and names each result', async () => {
    const active = {
      ...state, mcpTabGroups: state.savedTabGroups, savedTabGroups: [],
      tabs: [{ id: 'chat', mcpGroupId: 'chosen', url: 'https://chat.app.test/' }, { id: 'other', mcpGroupId: 'elsewhere', url: 'https://app.test/' }]
    } as unknown as BrowserState
    const { wrapper, browserImport, button, reload } = setup(active)
    const site = (domain: string, more: Partial<BrowserImportSite> = {}): BrowserImportSite => ({ domain, hosts: [domain], lastUsed: null, tracker: false, status: 'new', ...more })
    browserImport.preview.mockResolvedValueOnce({ ok: true, value: { id: 'preview', expiresAt: Date.now() + 10_000, skipped: 0, sites: [
      site('app.test', { hosts: ['app.test', 'chat.app.test'], status: 'existing', lastUsed: Date.now() }), site('new.test'),
      site('barred.test', { status: 'blocked' }), site('ads.test', { tracker: true })
    ] } })
    browserImport.commit.mockResolvedValueOnce({ ok: true, value: { recoveryRequired: false, sites: [
      { domain: 'app.test', outcome: 'replaced' }, { domain: 'new.test', outcome: 'failed' }
    ] } })
    try {
      await flushPromises(); await button('Continue').trigger('click'); await flushPromises()
      expect(wrapper.text()).toContain('Today · chat.app.test')
      expect(wrapper.text()).toContain('Ads and trackers · 1')
      expect(wrapper.get('input[value="barred.test"]').attributes('disabled')).toBeDefined()
      expect(wrapper.find('.browser-import-existing').exists()).toBe(false)
      await selectAll(wrapper)
      expect(wrapper.text()).toContain('2 of 4 sites selected')
      expect(wrapper.get('.browser-import-existing').text()).toContain('Some of the selected sites already have data in “Chosen workspace”')
      await wrapper.get('input[value="keep"]').setValue()
      await wrapper.get('input[value="replace"]').setValue()
      await button('Import into “Chosen workspace”').trigger('click'); await flushPromises()
      expect(browserImport.commit).toHaveBeenCalledWith('preview', ['app.test', 'new.test'], 'replace')
      expect(wrapper.findAll('.browser-import-results li').map(row => row.text())).toEqual(['app.testReplaced', 'new.testNot fully imported'])
      await button('Reload 1 open tab').trigger('click'); await flushPromises()
      expect(reload).toHaveBeenCalledExactlyOnceWith('chat')
      expect(button('Reload 1 open tab')).toBeUndefined()
    } finally { wrapper.unmount() }
  })
  it('says which browsers it looks for when it finds none', async () => {
    const { wrapper, button } = setup(state, [])
    try {
      await flushPromises()
      expect(wrapper.text()).toContain('No supported browser found')
      expect(button('Continue').attributes('disabled')).toBeDefined()
    } finally { wrapper.unmount() }
  })
  it('cancels without writing and discards a late preview', async () => {
    const { wrapper, browserImport, button } = setup()
    let finish!: (value: Awaited<ReturnType<typeof browserImport.preview>>) => void
    browserImport.preview.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await flushPromises(); await button('Continue').trigger('click'); await flushPromises()
    await button('Cancel').trigger('click')
    finish({ ok: true, value: { id: 'old', expiresAt: 1, skipped: 0, sites: [] } }); await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(browserImport.cancel).toHaveBeenCalled(); expect(browserImport.commit).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('Choose sites'); wrapper.unmount()
  })
  it.each(['response', 'transport'] as const)('requires a fresh preview after a commit %s failure', async failure => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises(); await button('Continue').trigger('click'); await flushPromises()
      await selectAll(wrapper)
      if (failure === 'response') browserImport.commit.mockResolvedValueOnce({ ok: false, error: 'workspaceBusy' })
      else browserImport.commit.mockRejectedValueOnce(new Error('Connection lost'))
      await button('Import into “Chosen workspace”').trigger('click'); await flushPromises()
      expect(wrapper.find('[role="alert"]').exists()).toBe(true)
      expect(button('Import into “Chosen workspace”').attributes('disabled')).toBeDefined()
      await button('Import into “Chosen workspace”').trigger('click')
      expect(browserImport.commit).toHaveBeenCalledTimes(1)
      await button('Back').trigger('click'); await flushPromises()
      expect(browserImport.list).toHaveBeenCalledTimes(2)
      browserImport.preview.mockResolvedValueOnce({ ok: true, value: { id: 'fresh-preview', expiresAt: Date.now() + 10000, skipped: 0, sites: [{ domain: 'first.test', hosts: ['first.test'], lastUsed: null, tracker: false, status: 'new' }] } })
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenCalledTimes(2)
      await selectAll(wrapper)
      expect(button('Import into “Chosen workspace”').attributes('disabled')).toBeUndefined()
      await button('Import into “Chosen workspace”').trigger('click'); await flushPromises()
      expect(browserImport.commit).toHaveBeenLastCalledWith('fresh-preview', ['first.test'], 'replace')
      expect(wrapper.text()).toContain('Import finished')
    } finally { wrapper.unmount() }
  })
  // Main forgets the listed profiles five minutes after listing them, and the picker never listed them again, so after a
  // longer wait, such as closing the source browser as an error asks, every Continue said the preview expired.
  it('lists the profiles again and reads the same one when they expired while the picker was open', async () => {
    const { wrapper, browserImport, button } = setup(state, [
      { id: 'old-home', browser: 'Chrome', name: 'Home' },
      { id: 'old-work', browser: 'Chrome', name: 'Work' }
    ])
    try {
      await flushPromises()
      await wrapper.get('input[name="browser-import-profile"][value="old-work"]').setValue()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'expired' } as never)
      browserImport.list.mockResolvedValueOnce({ ok: true, value: [
        { id: 'new-home', browser: 'Chrome', name: 'Home' },
        { id: 'new-work', browser: 'Chrome', name: 'Work' }
      ] })
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenNthCalledWith(1, 'chosen', 'old-work')
      expect(browserImport.preview).toHaveBeenNthCalledWith(2, 'chosen', 'new-work')
      expect(wrapper.text()).toContain('Choose sites')
      expect(wrapper.text()).toContain('Chrome · Work')
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })
  it('asks to choose again when the expired profile is no longer listed', async () => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'expired' } as never)
      browserImport.list.mockResolvedValueOnce({ ok: true, value: [{ id: 'other', browser: 'Firefox', name: 'Default' }] })
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenCalledTimes(1)
      expect(wrapper.find('[role="alert"]').text()).toBe('This preview expired or its workspace changed. Choose the profile again.')
      expect(wrapper.findAll('.browser-import-profiles label').map(option => `${option.get('strong').text()} · ${option.get('small').text()}`)).toEqual(['Firefox · Default'])
      // Nothing is chosen for the person, so a quick second Continue cannot read another profile.
      expect(button('Continue').attributes('disabled')).toBeDefined()
      await wrapper.get('input[name="browser-import-profile"][value="other"]').setValue()
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenLastCalledWith('chosen', 'other')
      expect(wrapper.text()).toContain('Choose sites')
    } finally { wrapper.unmount() }
  })


  it('asks to choose again when profiles in different folders read the same', async () => {
    const twin = { browser: 'Firefox', name: 'Work · abcd.default' }
    const { wrapper, browserImport, button } = setup(state, [{ id: 'old-first', ...twin }, { id: 'old-second', ...twin }])
    try {
      await flushPromises()
      await wrapper.get('input[name="browser-import-profile"][value="old-second"]').setValue()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'expired' } as never)
      browserImport.list.mockResolvedValueOnce({ ok: true, value: [{ id: 'new-first', ...twin }, { id: 'new-second', ...twin }] })
      await button('Continue').trigger('click'); await flushPromises()
      expect(browserImport.preview).toHaveBeenCalledTimes(1)
      expect(wrapper.find('[role="alert"]').text()).toBe('This preview expired or its workspace changed. Choose the profile again.')
    } finally { wrapper.unmount() }
  })
  it.each(['Cancel', 'closing the panel'] as const)('does not list the profiles again for a preview that expired after %s', async (ending) => {
    const { wrapper, browserImport, button } = setup()
    let finish!: (value: Awaited<ReturnType<typeof browserImport.preview>>) => void
    browserImport.preview.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await flushPromises(); await button('Continue').trigger('click'); await flushPromises()
    if (ending === 'Cancel') await button('Cancel').trigger('click')
    else wrapper.unmount()
    finish({ ok: false, error: 'expired' } as never); await flushPromises()
    expect(browserImport.list).toHaveBeenCalledTimes(1)
    if (ending === 'Cancel') wrapper.unmount()
  })
})
describe('browser key fix steps', () => {
  const commands = (wrapper: ReturnType<typeof setup>['wrapper']) => wrapper.findAll('.browser-import-commands li').map(row => [row.get('span').text(), row.get('code').text()])
  it('says how to install secret-tool, copies its command and goes away when Continue works', async () => {
    const { wrapper, browserImport, button, copyText } = setup()
    try {
      await flushPromises()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'secretToolMissing' } as never)
      await button('Continue').trigger('click'); await flushPromises()
      expect(wrapper.get('[role=alert]').text()).toBe('Reading the browser’s key needs secret-tool, which is not installed on this computer.')
      const fix = wrapper.get('[data-testid=browser-import-fix]')
      expect(fix.get('h4').text()).toBe('How to fix it')
      expect(fix.findAll('ol > li').map(step => step.element.firstChild?.textContent?.trim())).toEqual([
        'Install secret-tool. Open a terminal and run the command for your system:',
        'Click Continue again. If your system asks for the keyring or wallet password, enter it.'
      ])
      expect(commands(wrapper)).toEqual([
        ['Ubuntu, Debian', 'sudo apt install libsecret-tools'],
        ['Fedora', 'sudo dnf install libsecret'],
        ['Arch', 'sudo pacman -S libsecret']
      ])
      const copy = fix.findAll('button').find(b => b.attributes('aria-describedby') === fix.findAll('code')[1].attributes('id'))!
      expect(copy.text()).toBe('Copy')
      await copy.trigger('click'); await flushPromises()
      expect(copyText).toHaveBeenCalledExactlyOnceWith('sudo dnf install libsecret')
      expect(copy.text()).toBe('Copied')
      expect(fix.findAll('button').filter(b => b.text() === 'Copied')).toHaveLength(1)

      await button('Continue').trigger('click'); await flushPromises()
      expect(wrapper.find('[data-testid=browser-import-fix]').exists()).toBe(false)
      expect(wrapper.find('[role=alert]').exists()).toBe(false)
      expect(wrapper.text()).toContain('0 of 2 sites selected')
    } finally { wrapper.unmount() }
  })
  it('lists the packages that ship kwallet-query', async () => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'kwalletQueryMissing' } as never)
      await button('Continue').trigger('click'); await flushPromises()
      expect(wrapper.get('[data-testid=browser-import-fix]').text()).toContain('Install kwallet-query.')
      expect(commands(wrapper)).toEqual([
        ['Ubuntu 25.04+, Debian 13+', 'sudo apt install kwallet6'],
        ['Ubuntu 24.04, Debian 12', 'sudo apt install libkf5wallet-bin'],
        ['Fedora', 'sudo dnf install kf6-kwallet'],
        ['Arch', 'sudo pacman -S kwallet']
      ])
    } finally { wrapper.unmount() }
  })
  it('says how to unlock the keyring or wallet when the key could not be read', async () => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'keyUnavailable' } as never)
      await button('Continue').trigger('click'); await flushPromises()
      const steps = wrapper.findAll('[data-testid=browser-import-fix] ol > li').map(step => step.text())
      expect(steps).toEqual([
        'Unlock the keyring or wallet. On GNOME, open Passwords and Keys, right-click the Login keyring and choose Unlock. On KDE, open KDE Wallet Manager and open your wallet.',
        'Click Continue again. If your system asks for the keyring or wallet password, enter it.'
      ])
      expect(wrapper.find('.browser-import-commands').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })
  it('says when a command could not be copied, and a copy that ends after Continue changes nothing', async () => {
    const { wrapper, browserImport, button, copyText } = setup()
    try {
      await flushPromises()
      browserImport.preview.mockResolvedValue({ ok: false, error: 'secretToolMissing' } as never)
      await button('Continue').trigger('click'); await flushPromises()
      copyText.mockRejectedValueOnce(new Error('clipboard unavailable'))
      await wrapper.get('.browser-import-commands button').trigger('click'); await flushPromises()
      expect(wrapper.get('[data-testid=browser-import-fix] [role=alert]').text()).toBe('The command could not be copied. Select it and copy it yourself.')
      expect(wrapper.text()).not.toContain('clipboard unavailable')

      let finish!: () => void
      copyText.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
      await wrapper.get('.browser-import-commands button').trigger('click')
      expect(wrapper.find('[data-testid=browser-import-fix] [role=alert]').exists()).toBe(false)
      await button('Continue').trigger('click'); await flushPromises()
      finish(); await flushPromises()
      expect(wrapper.findAll('.browser-import-commands button').map(b => b.text())).toEqual(['Copy', 'Copy', 'Copy'])
    } finally { wrapper.unmount() }
  })
  it('shows no fix steps for other failures', async () => {
    const { wrapper, browserImport, button } = setup()
    try {
      await flushPromises()
      browserImport.preview.mockResolvedValueOnce({ ok: false, error: 'readFailed' } as never)
      await button('Continue').trigger('click'); await flushPromises()
      expect(wrapper.get('[role=alert]').text()).toBe('The profile could not be read. Close the source browser and try again.')
      expect(wrapper.find('[data-testid=browser-import-fix]').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })
})
