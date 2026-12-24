import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ session: {}, WebContentsView: class {}, nativeImage: {}, shell: {}, app: { getPath: () => '/tmp' }, Menu: {} }))
vi.mock('../src/main/browser/workspace-archive/workspace-archive.js', async (original) => ({
  ...await original<typeof import('../src/main/browser/workspace-archive/workspace-archive.js')>(),
  closeWorkspaceForPerson: vi.fn(async () => undefined)
}))
import { Browser } from '../src/main/browser/browser.js'
import { closeWorkspaceForPerson } from '../src/main/browser/workspace-archive/workspace-archive.js'
import { workspaceContextMenuItems } from '../src/main/browser/context-menus/workspace-context-menu.js'

function menu(deletionProtected: boolean, onActionFailed = vi.fn()) {
  const group = { id: 'shop', name: 'Shop', storageId: 'storage', lastUsedAt: '', deletionProtected }
  const browser = Object.assign(Object.create(Browser.prototype), {
    mcpTabGroups: new Map([[group.id, group]]), savedTabGroups: new Map(), tabs: new Map(), allHumanInteractionLocked: false,
    options: { getLocale: () => 'en-US', onActionFailed }, window: { webContents: { send: vi.fn() } }
  }) as Browser
  return { browser, items: workspaceContextMenuItems(browser, group as never), onActionFailed }
}

describe('deleting a workspace from its menu', () => {
  it('is the last item, behind its own line, and deletes with Undo', () => {
    const { browser, items } = menu(false)
    expect(items.at(-2)).toEqual({ type: 'separator' })
    const item = items.at(-1)!
    expect(item).toMatchObject({ id: 'delete-workspace', label: 'Delete Workspace', enabled: true })
    item.click!({} as never, undefined, {} as never)
    expect(closeWorkspaceForPerson).toHaveBeenCalledExactlyOnceWith(browser, 'shop')
  })

  it('is disabled for a workspace protected from deletion', () => {
    expect(menu(true).items.at(-1)).toMatchObject({ id: 'delete-workspace', enabled: false })
  })

  it('is disabled, as archiving, while the browser is locked and the workspace has tabs', () => {
    const { browser } = menu(false)
    const group = browser.mcpTabGroups.get('shop')!
    browser.allHumanInteractionLocked = true
    const enabled = (id: string) => workspaceContextMenuItems(browser, group).find((item) => item.id === id)?.enabled
    expect(enabled('delete-workspace')).toBe(true)
    browser.tabs.set('tab', { mcpGroupId: 'shop' } as never)
    expect(enabled('archive-workspace')).toBe(false)
    expect(enabled('delete-workspace')).toBe(false)
  })

  it('reports a refused deletion, as with a full archive', async () => {
    const error = new Error('The archive is full')
    vi.mocked(closeWorkspaceForPerson).mockRejectedValueOnce(error)
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { items, onActionFailed } = menu(false)
    items.at(-1)!.click!({} as never, undefined, {} as never)
    await vi.waitFor(() => expect(onActionFailed).toHaveBeenCalledWith('delete the workspace', error))
    log.mockRestore()
  })
})

it('opens copying from another workspace, while there is one', () => {
  const { browser, items } = menu(false)
  const copy = (all: typeof items) => all.find((item) => item.id === 'copy-from-workspace')!
  expect(copy(items)).toMatchObject({ label: 'Copy from Workspace…', enabled: false })
  browser.savedTabGroups.set('old', {} as never)
  const item = copy(workspaceContextMenuItems(browser, browser.mcpTabGroups.get('shop')!))
  expect(item.enabled).toBe(true)
  item.click!({} as never, undefined, {} as never)
  expect(browser.window.webContents.send).toHaveBeenCalledExactlyOnceWith('browser:home-workspace-editor', { view: 'copy', workspaceId: 'shop' })
})
