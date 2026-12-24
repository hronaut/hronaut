import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ session: {}, WebContentsView: class {}, nativeImage: {}, shell: {}, app: { getPath: () => '/tmp' }, Menu: {} }))
// The prototype-built browser below stubs changed and getState, which pinning a workspace publishes and returns through these.
vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  publishChange: (browser: { changed: (persist?: boolean) => void }, persist?: boolean) => browser.changed(persist),
  browserState: (browser: { getState: () => unknown }) => browser.getState()
}))
import type { MenuItemConstructorOptions } from 'electron'
import { Browser } from '../src/main/browser/browser.js'
import { closeTabTransition } from '../src/main/browser/tab-close/close-transition.js'
import { orderedTabs } from '../src/main/browser/browser-core.js'
import { workspaceContextMenuItems } from '../src/main/browser/context-menus/workspace-context-menu.js'
import { setWorkspacePinned } from '../src/main/browser/mcp-tab-groups/workspace-pinning.js'

afterEach(() => {
  vi.useRealTimers()
})

interface Group { id: string; name: string; pinnedAt?: string; lastUsedAt: string }
interface Tab { id: string; url: string; pinned: boolean; mcpGroupId?: string; webContents: { isDestroyed: () => boolean } }

interface Internals {
  mcpTabGroups: Map<string, Group>
  tabs: Map<string, Tab>
  activeTabId: string | null
  changed: ReturnType<typeof vi.fn>
  window: { webContents: { send: ReturnType<typeof vi.fn> } }
}

function fixture(groups: Group[], tabs: Omit<Tab, 'webContents'>[] = []) {
  const manager = Object.assign(Object.create(Browser.prototype), {
    mcpTabGroups: new Map(groups.map((group) => [group.id, group])),
    savedTabGroups: new Map(),
    tabs: new Map(tabs.map((tab) => [tab.id, { ...tab, webContents: { isDestroyed: () => false } }])),
    activeTabId: tabs[0]?.id ?? null,
    splitView: null,
    allHumanInteractionLocked: false,
    options: { getLocale: () => 'en-US' },
    window: { webContents: { send: vi.fn() } },
    changed: vi.fn(),
    getState: vi.fn(() => ({ tabs: [] }))
  }) as Browser
  return { manager, internals: manager as unknown as Internals }
}

/** The workspace's menu items, as its menu builds them. */
const menuItems = (internals: Internals, workspace: Group) => workspaceContextMenuItems(internals as never, workspace as never)
const group = (id: string, pinnedAt?: string): Group => ({ id, name: id, lastUsedAt: '2026-10-17T09:00:00.000Z', ...(pinnedAt ? { pinnedAt } : {}) })

describe('pinning a workspace in main', () => {
  it('stores the pin time and clears it on unpin, leaving its last use alone', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 9, 17, 12))
    const { manager, internals } = fixture([group('alpha'), group('beta')])
    setWorkspacePinned(manager, 'beta', true)
    const beta = internals.mcpTabGroups.get('beta')!
    expect(beta.pinnedAt).toBe('2026-10-17T12:00:00.000Z')
    expect(beta.lastUsedAt).toBe('2026-10-17T09:00:00.000Z')
    expect(internals.changed).toHaveBeenCalledOnce()
    setWorkspacePinned(manager, 'beta', false)
    expect(beta.pinnedAt).toBeUndefined()
    expect(internals.changed).toHaveBeenCalledTimes(2)
  })

  it('keeps an existing pin time and makes no change when the pin already matches', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 9, 17, 12))
    const { manager, internals } = fixture([group('alpha', '2026-10-01T00:00:00.000Z'), group('beta')])
    setWorkspacePinned(manager, 'alpha', true)
    setWorkspacePinned(manager, 'beta', false)
    expect(internals.mcpTabGroups.get('alpha')!.pinnedAt).toBe('2026-10-01T00:00:00.000Z')
    expect(internals.mcpTabGroups.get('beta')!.pinnedAt).toBeUndefined()
    expect(internals.changed).not.toHaveBeenCalled()
  })

  it('places a new pin after every earlier one even when the clock went back', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { manager, internals } = fixture([group('alpha'), group('beta'), group('gamma')])
    vi.setSystemTime(Date.UTC(2026, 9, 17, 12))
    setWorkspacePinned(manager, 'alpha', true)
    // The system clock is set back an hour before the next pin.
    vi.setSystemTime(Date.UTC(2026, 9, 17, 11))
    setWorkspacePinned(manager, 'beta', true)
    setWorkspacePinned(manager, 'gamma', true)
    const times = ['alpha', 'beta', 'gamma'].map((id) => Date.parse(internals.mcpTabGroups.get(id)!.pinnedAt!))
    expect(times[1]).toBeGreaterThan(times[0]!)
    expect(times[2]).toBeGreaterThan(times[1]!)
  })

  it('ignores an unreadable saved pin time when placing a new pin', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 9, 17, 12))
    const { manager, internals } = fixture([group('broken', 'not a time'), group('beta')])
    setWorkspacePinned(manager, 'beta', true)
    expect(internals.mcpTabGroups.get('beta')!.pinnedAt).toBe('2026-10-17T12:00:00.000Z')
  })

  it('refuses an unknown workspace', () => {
    const { manager } = fixture([group('alpha')])
    expect(() => setWorkspacePinned(manager, 'missing', true)).toThrow('Unknown workspace: missing')
  })
})

describe('tab order in main with pinned workspaces', () => {
  const tabs = [
    { id: 'alpha-1', url: 'https://alpha.test/1', pinned: false, mcpGroupId: 'alpha' },
    { id: 'beta-1', url: 'https://beta.test/1', pinned: false, mcpGroupId: 'beta' },
    { id: 'gamma-1', url: 'https://gamma.test/1', pinned: false, mcpGroupId: 'gamma' },
    { id: 'alpha-2', url: 'https://alpha.test/2', pinned: false, mcpGroupId: 'alpha' },
    { id: 'gamma-pinned', url: 'https://gamma.test/pinned', pinned: true, mcpGroupId: 'gamma' },
    { id: 'home', url: 'hronaut://home/', pinned: false }
  ]

  it('orders Home, then workspaces with pinned ones first, the earliest pinned first, each with its pinned tabs first', () => {
    const { internals } = fixture([
      group('alpha'),
      group('beta', '2026-10-17T12:00:00.000Z'),
      group('gamma', '2026-10-17T11:00:00.000Z')
    ], tabs)
    expect(orderedTabs(internals as never).map((tab) => tab.id)).toEqual(['home', 'gamma-pinned', 'gamma-1', 'beta-1', 'alpha-1', 'alpha-2'])
  })

  it('returns an unpinned workspace to its stored place', () => {
    const { manager, internals } = fixture([group('alpha'), group('beta'), group('gamma')], tabs)
    const stored = orderedTabs(internals as never).map((tab) => tab.id)
    expect(stored).toEqual(['home', 'alpha-1', 'alpha-2', 'beta-1', 'gamma-pinned', 'gamma-1'])
    setWorkspacePinned(manager, 'beta', true)
    expect(orderedTabs(internals as never).map((tab) => tab.id)).toEqual(['home', 'beta-1', 'alpha-1', 'alpha-2', 'gamma-pinned', 'gamma-1'])
    setWorkspacePinned(manager, 'beta', false)
    expect(orderedTabs(internals as never).map((tab) => tab.id)).toEqual(stored)
  })

  it('shows the next tab on screen after closing the last tab of a pinned workspace', () => {
    const { internals } = fixture([group('alpha'), group('beta', '2026-10-17T12:00:00.000Z')], [
      { id: 'alpha-1', url: 'https://alpha.test/1', pinned: false, mcpGroupId: 'alpha' },
      { id: 'beta-1', url: 'https://beta.test/1', pinned: false, mcpGroupId: 'beta' }
    ])
    internals.activeTabId = 'beta-1'
    // On screen beta comes first, so alpha follows it, rather than wrapping back as the stored order would.
    expect(closeTabTransition(internals as never, internals.tabs.get('beta-1')! as never).nextId).toBe('alpha-1')
    internals.activeTabId = 'alpha-1'
    expect(closeTabTransition(internals as never, internals.tabs.get('alpha-1')! as never).nextId).toBe('beta-1')
  })

  // A pinned tab of any workspace but the first came before every other workspace's tabs, so closing it showed the
  // first workspace's tab, and Ctrl+1 to 9 and Ctrl+Tab went by that order rather than the one on screen.
  it('keeps a later workspace\'s pinned tab in its workspace, and shows that workspace\'s next tab when it closes', () => {
    const { internals } = fixture([group('work'), group('docs')], [
      { id: 'work-1', url: 'https://work.test/1', pinned: false, mcpGroupId: 'work' },
      { id: 'work-2', url: 'https://work.test/2', pinned: false, mcpGroupId: 'work' },
      { id: 'docs-2', url: 'https://docs.test/2', pinned: false, mcpGroupId: 'docs' },
      { id: 'docs-pinned', url: 'https://docs.test/pinned', pinned: true, mcpGroupId: 'docs' }
    ])
    expect(orderedTabs(internals as never).map((tab) => tab.id)).toEqual(['work-1', 'work-2', 'docs-pinned', 'docs-2'])
    internals.activeTabId = 'docs-pinned'
    expect(closeTabTransition(internals as never, internals.tabs.get('docs-pinned')! as never).nextId).toBe('docs-2')
  })
})

describe('the workspace menu\'s pin item', () => {
  const pinItem = (items: MenuItemConstructorOptions[]) => items.find((item) => item.id === 'pin-workspace')!
  const click = (item: MenuItemConstructorOptions) => (item.click as () => void)()

  it('reads Pin for an unpinned workspace and Unpin for a pinned one', () => {
    const { internals } = fixture([group('alpha'), group('beta', '2026-10-17T12:00:00.000Z')])
    expect(pinItem(menuItems(internals, internals.mcpTabGroups.get('alpha')!)).label).toBe('Pin Workspace to Top')
    expect(pinItem(menuItems(internals, internals.mcpTabGroups.get('beta')!)).label).toBe('Unpin Workspace')
  })

  it('does what its label said when the menu opened, even if the pin changed meanwhile', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.UTC(2026, 9, 17, 12))
    const { manager, internals } = fixture([group('alpha')])
    const alpha = internals.mcpTabGroups.get('alpha')!
    const pin = pinItem(menuItems(internals, alpha))
    // Another menu pinned it before this one's click.
    setWorkspacePinned(manager, 'alpha', true)
    const pinnedAt = alpha.pinnedAt
    click(pin)
    expect(alpha.pinnedAt).toBe(pinnedAt)

    const unpin = pinItem(menuItems(internals, alpha))
    setWorkspacePinned(manager, 'alpha', false)
    click(unpin)
    expect(alpha.pinnedAt).toBeUndefined()
  })

  it('pins with a click on Pin and unpins with a click on Unpin', () => {
    const { internals } = fixture([group('alpha')])
    const alpha = internals.mcpTabGroups.get('alpha')!
    click(pinItem(menuItems(internals, alpha)))
    expect(alpha.pinnedAt).toEqual(expect.any(String))
    click(pinItem(menuItems(internals, alpha)))
    expect(alpha.pinnedAt).toBeUndefined()
  })
})

describe('the workspace menu\'s new tab item', () => {
  // New Tab in Workspace opened the tab itself, so the cursor stayed out of the address field; the window now opens it
  // as its + button does.
  it('asks the window for a new tab in the workspace with New Tab in Workspace', () => {
    const { internals } = fixture([group('alpha')])
    const item = menuItems(internals, internals.mcpTabGroups.get('alpha')!).find((candidate) => candidate.id === 'new-tab-in-workspace')!
    ;(item.click as () => void)()
    expect(internals.window.webContents.send).toHaveBeenCalledExactlyOnceWith('browser:new-tab-requested', 'alpha')
  })
})
