import { ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { useActiveTabPresentationController } from '../../src/renderer/src/composables/useActiveTabPresentationController.js'
import { browserEnvironmentFromEmulation } from '../../src/shared/browser-environment.js'
import type {
  BrowserBookmark,
  BrowserDownloadState,
  BrowserEmulationState,
  BrowserState,
  BrowserTabState,
  CredentialSummary,
  SitePermissionEntry
} from '../../src/shared/types.js'

function tab(overrides: Partial<BrowserTabState> = {}): BrowserTabState {
  return {
    id: 'tab-1',
    title: 'Example',
    url: 'https://example.test/path',
    loading: false,
    navigationGeneration: 0,
    canGoBack: false,
    canGoForward: false,
    active: true,
    pinned: false,
    sleeping: false,
    humanInteractionLocked: false,
    preserveDiagnosticLogs: true,
    zoomPercent: 100,
    audible: false,
    muted: false,
    devToolsOpen: false,
    ...overrides
  }
}

function emulation(): BrowserEmulationState {
  const { geolocation, ...environment } = browserEnvironmentFromEmulation()
  return { ...environment, ...(geolocation ? { geolocation } : {}) }
}

function state(active: BrowserTabState): BrowserState {
  return {
    revision: 1,
    tabs: [tab({ id: 'home', url: 'hronaut://home/', active: false }), active],
    closedTabs: [],
    activeTabId: active.id,
    allHumanInteractionLocked: false,
    mcpUrl: 'http://127.0.0.1:47812/mcp',
    profilePath: '/tmp/profile',
    mcpTabGroups: [{
      id: 'isolated',
      name: 'Research',
      description: '',
      color: 'blue',
      createdAt: '2026-08-23T00:00:00.000Z',
      lastUsedAt: '2026-08-23T00:00:00.000Z',
      tabCount: 1,
      activeTabId: active.id,
      storageOriginCount: 1,
      navigationPolicy: { mode: 'unrestricted', rules: [] }
    }],
    savedTabGroups: []
  }
}

function create(active = tab()) {
  const browserState = ref(state(active))
  const activeTab = ref<BrowserTabState | undefined>(active)
  const sitePermissions = ref<SitePermissionEntry[]>([
    { origin: 'https://example.test', permission: 'camera', decision: 'allow', workspaceId: 'isolated' },
    { origin: 'https://other.test', permission: 'camera', decision: 'deny', workspaceId: 'isolated' }
  ])
  const credentials = ref<CredentialSummary[]>([
    { id: 'credential', origin: 'https://example.test', username: 'person', createdAt: '', updatedAt: '' },
    { id: 'other', origin: 'https://other.test', username: 'other', createdAt: '', updatedAt: '' }
  ])
  const downloads = ref<BrowserDownloadState[]>([])
  const bookmarks = ref<BrowserBookmark[]>([
    { id: 'bookmark', url: 'https://example.test/path', title: 'Example', createdAt: '', updatedAt: '' }
  ])
  const translate = (key: string, parameters?: Record<string, unknown>): string => {
    const suffix = parameters ? `:${Object.values(parameters).join(',')}` : ''
    return `[${key}${suffix}]`
  }
  const controller = useActiveTabPresentationController({
    state: browserState,
    activeTab,
    sitePermissions,
    credentials,
    downloads,
    bookmarks,
    translate,
    formatNumber: (value) => `#${value}`,
    describeEmulation: () => 'mobile viewport'
  })
  return { controller, browserState, activeTab, downloads, sitePermissions }
}

describe('active tab presentation controller', () => {
  it('derives website context and keeps origin-scoped data isolated', () => {
    const { controller } = create(tab({ mcpGroupId: 'isolated' }))

    expect(controller.regularTabs.value).toHaveLength(1)
    expect(controller.activeWebUrl.value).toBe('https://example.test/path')
    expect(controller.activeOrigin.value).toBe('https://example.test')
    expect(controller.activeHostname.value).toBe('example.test')
    expect(controller.activeSitePermissions.value.map((entry) => entry.origin)).toEqual(['https://example.test'])
    expect(controller.activeCredentials.value.map((entry) => entry.id)).toEqual(['credential'])
    expect(controller.currentBookmark.value?.id).toBe('bookmark')
  })

  it('follows the shown page’s connection, as the address bar shows it', () => {
    const { controller, activeTab } = create()
    expect(controller.activeSecurity.value).toBe('secure')
    activeTab.value = tab({ url: 'http://192.168.1.20:3000/' })
    expect(controller.activeSecurity.value).toBe('not-secure')
    activeTab.value = tab({ url: 'http://localhost:5173/' })
    expect(controller.activeSecurity.value).toBe('local')
    activeTab.value = tab({ url: 'hronaut://home/' })
    expect(controller.activeSecurity.value).toBeNull()
    // An HTTPS page whose certificate the person chose to trust anyway is not secure, as in Chrome.
    activeTab.value = tab({ url: 'https://staging.example/', untrustedCertificate: true })
    expect(controller.activeSecurity.value).toBe('not-secure')
  })

  it('shows Site controls only the decisions for the tab’s workspace and page', () => {
    // Site controls listed every decision for the website, from every workspace and every page that embedded it.
    const { controller, sitePermissions, activeTab } = create(tab({ mcpGroupId: 'isolated' }))
    const page = 'https://example.test'
    sitePermissions.value = [
      { origin: page, permission: 'notifications', decision: 'deny', workspaceId: 'isolated' },
      { origin: page, permission: 'geolocation', decision: 'deny', workspaceId: 'other' },
      { origin: page, permission: 'camera', decision: 'allow', workspaceId: 'isolated', embeddedIn: 'https://other.test' },
      { origin: 'https://widget.test', permission: 'geolocation', decision: 'allow', workspaceId: 'isolated', embeddedIn: page },
      { origin: 'https://widget.test', permission: 'geolocation', decision: 'deny', workspaceId: 'isolated', embeddedIn: 'https://other.test' },
      { origin: 'https://widget.test', permission: 'geolocation', decision: 'allow', workspaceId: 'other', embeddedIn: page }
    ]
    expect(controller.activeSitePermissions.value).toEqual([
      { origin: page, permission: 'notifications', decision: 'deny', workspaceId: 'isolated' },
      { origin: 'https://widget.test', permission: 'geolocation', decision: 'allow', workspaceId: 'isolated', embeddedIn: page }
    ])

    // The other workspace's tab sees its own decisions instead.
    activeTab.value = tab({ mcpGroupId: 'other' })
    expect(controller.activeSitePermissions.value).toEqual([
      { origin: page, permission: 'geolocation', decision: 'deny', workspaceId: 'other' },
      { origin: 'https://widget.test', permission: 'geolocation', decision: 'allow', workspaceId: 'other', embeddedIn: page }
    ])
  })

  it('shows Site controls no decision for a tab outside a workspace', () => {
    // A tab outside a workspace gets no permission, so Site controls shows it no decision to change.
    const { controller, sitePermissions, activeTab } = create(tab({ mcpGroupId: 'isolated' }))
    sitePermissions.value = [{ origin: 'https://example.test', permission: 'geolocation', decision: 'deny', workspaceId: 'isolated' }]
    expect(controller.activeSitePermissions.value).toHaveLength(1)
    activeTab.value = tab()
    expect(controller.activeSitePermissions.value).toEqual([])
  })

  it('does not treat a lookalike internal host as Hronaut Home', () => {
    const active = tab({ url: 'hronaut://home.example/' })
    const { controller } = create(active)

    expect(controller.regularTabs.value.map((entry) => entry.id)).toEqual(['tab-1'])
    expect(controller.activeIsHome.value).toBe(false)
  })

  it('rejects non-web and malformed active addresses from site-scoped presentation', () => {
    const active = tab({ url: 'file:///tmp/page.html' })
    const { controller, activeTab } = create(active)

    expect(controller.activeWebUrl.value).toBeNull()
    expect(controller.activeOrigin.value).toBeNull()
    expect(controller.activeHostname.value).toBe('')
    expect(controller.activeSitePermissions.value).toEqual([])
    expect(controller.activeCredentials.value).toEqual([])

    activeTab.value = tab({ url: 'not a valid URL' })
    expect(controller.activeWebUrl.value).toBeNull()
    expect(controller.activeOrigin.value).toBeNull()
  })

  it('presents active, completed, and historical download states', () => {
    const { controller, downloads } = create()
    downloads.value = [{
      id: 'download',
      url: 'https://example.test/file',
      filename: 'file.zip',
      state: 'progressing',
      receivedBytes: 1,
      totalBytes: 2,
      startedAt: ''
    }]
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.progress:#1]')

    downloads.value[0].state = 'completed'
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.complete:file.zip]')
    // A finished file that was moved or deleted no longer reads as a completed download.
    downloads.value[0].fileRemoved = true
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.recent]')
    delete downloads.value[0].fileRemoved
    downloads.value[0].state = 'interrupted'
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.progress:#1]')
    downloads.value[0].completedAt = '2026-08-22T00:01:00.000Z'
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.recent]')
    downloads.value = []
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.heading]')
  })

  it('shows on the toolbar only downloads of this run, not those kept from before the restart', () => {
    // After a restart the button showed a days-old download as just finished, with every kept one counted.
    const { controller, downloads } = create()
    const kept = { id: 'kept', url: 'https://example.test/old', filename: 'old.zip', state: 'completed' as const, receivedBytes: 2, totalBytes: 2, startedAt: '2026-08-20T00:00:00.000Z', fromEarlierRun: true }
    downloads.value = [kept]
    expect(controller.toolbarDownloads.value).toEqual([])
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.heading]')
    downloads.value = [{ ...kept, id: 'new', filename: 'new.zip', startedAt: '2026-08-22T00:00:00.000Z', fromEarlierRun: undefined }, kept]
    expect(controller.toolbarDownloads.value.map(({ id }) => id)).toEqual(['new'])
    expect(controller.downloadButtonLabel.value).toBe('[runtime.downloads.complete:new.zip]')
  })

  it('keeps each tab’s tooltip until the tab, the language, or the lock or split view it mentions changes', () => {
    // The shell reads every tab's tooltip on each change of the browser state; translating them all again for 45
    // loading tabs took a fifth of the window's time while they loaded.
    const locale = ref('en')
    let translations = 0
    const translate = (key: string, parameters?: Record<string, unknown>): string => {
      translations += 1
      return `${locale.value}:${key}${parameters ? `:${Object.values(parameters).join(',')}` : ''}`
    }
    const shown = tab({ mcpGroupName: 'Research' })
    const browserState = ref(state(shown))
    const controller = useActiveTabPresentationController({
      state: browserState,
      activeTab: ref(shown),
      sitePermissions: ref([]),
      credentials: ref([]),
      downloads: ref([]),
      bookmarks: ref([]),
      translate,
      formatNumber: (value) => String(value),
      describeEmulation: () => ''
    })
    const first = controller.tabTooltip(shown)
    expect(first).toContain('en:runtimeDetails.tab.workspace:Research')
    translations = 0
    // Another state of the browser in which this tab did not change.
    browserState.value = { ...state(shown), mcpUrl: 'http://127.0.0.1:1/mcp' }
    expect(controller.tabTooltip(shown)).toBe(first)
    expect(translations).toBe(0)

    browserState.value = { ...state(shown), allHumanInteractionLocked: true }
    expect(controller.tabTooltip(shown)).toContain('en:runtimeDetails.tab.locked')
    browserState.value = { ...state(shown), splitView: { firstTabId: shown.id, secondTabId: 'other', orientation: 'horizontal', ratio: 0.5 } }
    expect(controller.tabTooltip(shown)).toContain('en:runtimeDetails.tab.split')
    expect(controller.tabTooltip({ ...shown, pinned: true })).toContain('en:runtimeDetails.tab.pinned')

    locale.value = 'de'
    expect(controller.tabTooltip(shown)).toContain('de:runtimeDetails.tab.workspace:Research')
    expect(controller.tabTooltip(shown)).not.toContain('en:')
  })

  it('includes protected tab state in tooltips and formats renderer failures', () => {
    const active = tab({
      title: '',
      pinned: true,
      sleeping: true,
      muted: true,
      humanInteractionLocked: true,
      networkRouteCount: 2,
      mcpGroupName: 'Research',
      emulation: emulation(),
      pageProblem: {
        kind: 'renderer-gone',
        title: 'Page crashed',
        message: 'The page renderer stopped.',
        url: 'https://example.test/path',
        reason: 'crashed',
        exitCode: 9
      }
    })
    const { controller, browserState } = create(active)
    browserState.value.splitView = { firstTabId: active.id, secondTabId: 'other', orientation: 'horizontal', ratio: 0.5 }

    expect(controller.tabTooltip(active)).toContain('[tabSearch.newTabTitle]')
    expect(controller.tabTooltip(active)).toContain('[runtimeDetails.tab.sleeping]')
    expect(controller.tabTooltip(active)).toContain('[runtimeDetails.tab.routes:#2]')
    expect(controller.tabTooltip(active)).toContain('[runtimeDetails.tab.workspace:Research]')
    expect(controller.pageProblemDetails(active)).toBe('[runtimeDetails.tab.exit:crashed,#9]')
  })

  // The split view's pane that was not active showed a blank page when its page could not open: only the active tab's
  // problem was shown.
  it('shows the problem of each shown page, naming its pane in a split view', () => {
    const problem = (title: string) => ({ kind: 'load-error' as const, title, message: 'Try again later.', url: 'https://example.test/' })
    const active = tab({ id: 'active' })
    const { controller, browserState, activeTab } = create(active)
    const other = tab({ id: 'other', active: false, pageProblem: problem('Other failed') })
    const view = (tabs: BrowserTabState[], splitView?: BrowserState['splitView']) => {
      browserState.value = { ...browserState.value, tabs, ...(splitView ? { splitView } : {}) }
    }
    const shown = () => controller.shownPageProblems.value.map(({ tab, pane }) => [tab.id, pane])
    expect(shown()).toEqual([])
    activeTab.value = tab({ id: 'active', pageProblem: problem('Active failed') })
    expect(shown()).toEqual([['active', undefined]])

    view([activeTab.value, other], { firstTabId: 'active', secondTabId: 'other', orientation: 'vertical', ratio: 0.5 })
    expect(shown()).toEqual([['active', 'left'], ['other', 'right']])
    activeTab.value = active
    expect(shown()).toEqual([['other', 'right']])
    view([other, active], { firstTabId: 'other', secondTabId: 'active', orientation: 'horizontal', ratio: 0.5 })
    expect(shown()).toEqual([['other', 'top']])
    expect(controller.shownPageProblems.value[0]?.tab.pageProblem?.title).toBe('Other failed')

    // A split view the shown tab is not in, as while Home or another tab is shown, shows only that tab's.
    activeTab.value = tab({ id: 'third' })
    expect(shown()).toEqual([])
  })
})
