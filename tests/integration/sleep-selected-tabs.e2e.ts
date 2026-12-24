import { createServer } from 'node:http'
import type { MenuItem } from 'electron'
import { closeFixtureServer, expect, test } from './fixtures.js'

type Tabs = { activeTabId: string, tabs: Array<{ id: string, url: string, loading: boolean, sleeping?: boolean }> }

test('Put Tabs to Sleep and Wake Tabs act on the selected tabs, and keep the shown one awake when nothing else can show', async ({ appWindow, electronApp }) => {
  const server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end(`<!doctype html><title>${request.url!.slice(1)}</title>`)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const state = () => appWindow.evaluate('window.hronaut.getState()') as Promise<Tabs>
  const pages = async () => (await state()).tabs.filter(tab => tab.url.startsWith(origin))
  const sleeping = async () => (await pages()).filter(tab => tab.sleeping).map(tab => tab.url.slice(-1)).sort().join('')
  try {
    for (const path of ['a', 'b', 'c']) await appWindow.evaluate(`window.hronaut.newTab({ url: '${origin}/${path}', active: true })`)
    await expect.poll(async () => (await pages()).filter(tab => !tab.loading).length).toBe(3)
    // Chooses the item as the menu opens, which then never shows.
    await electronApp.evaluate(({ Menu }) => {
      Menu.prototype.popup = function () { (globalThis as unknown as { shownMenu: Electron.Menu }).shownMenu = this }
    })
    const idOf = async (path: string) => (await pages()).find(tab => tab.url.endsWith(path))!.id
    const choose = async (paths: string[], item: string) => {
      const ids = await Promise.all(paths.map(idOf))
      await appWindow.evaluate(`window.hronaut.showTabContextMenu(${JSON.stringify(ids[0])}, ${JSON.stringify(ids)})`)
      return electronApp.evaluate((_electron, id) => {
        const chosen = (globalThis as unknown as { shownMenu: Electron.Menu }).shownMenu.getMenuItemById(id) as MenuItem | null
        if (chosen?.enabled) chosen.click()
        return chosen?.enabled ?? null
      }, item)
    }
    // The shown tab, c, gives its place to a, the one tab not selected.
    expect(await choose(['b', 'c'], 'sleep-tabs')).toBe(true)
    await expect.poll(sleeping).toBe('bc')
    expect((await state()).activeTabId).toBe(await idOf('a'))
    expect(await choose(['b', 'c'], 'wake-tabs')).toBe(true)
    await expect.poll(sleeping).toBe('')
    await expect.poll(async () => (await pages()).filter(tab => !tab.loading).length).toBe(3)
    // With every tab selected, the shown one stays.
    expect(await choose(['a', 'b', 'c'], 'sleep-tabs')).toBe(true)
    await expect.poll(sleeping).toBe('bc')
    expect((await state()).activeTabId).toBe(await idOf('a'))
  } finally {
    await closeFixtureServer(server)
  }
})
