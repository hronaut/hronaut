import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { closeFixtureServer, expect, test } from './fixtures.js'
import { answerEveryTrustedDialog, answeredTrustedDialogs } from './trusted-dialog-fixture.js'

interface Workspace { id: string; name: string }
interface State {
  activeTabId: string
  tabs: Array<{ id: string; url: string; mcpGroupId?: string }>
  mcpTabGroups: Workspace[]
  savedTabGroups: Workspace[]
}

test('clears the cookies and storage of all websites in open and archived workspaces, and cached files apart from them', async ({ appWindow, electronApp }) => {
  let served = 0
  const server = createServer((request, response) => {
    if (request.url === '/cached.js') {
      served += 1
      response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'max-age=3600' }).end('window.cached = true')
      return
    }
    response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Shop</title><script src="/cached.js"></script>')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/shop`
  const inPages = (code: string) => electronApp.evaluate(({ webContents }, { url, code }) => Promise.all(webContents.getAllWebContents()
    .filter((contents) => contents.getURL() === url).map((contents) => contents.executeJavaScript(code) as Promise<unknown>)), { url, code })
  const open = (workspaceId?: string) => appWindow.evaluate(({ url, workspaceId }) => (window as unknown as {
    hronaut: { newTab(options: { url: string; active: boolean; mcpGroupId?: string }): Promise<State> }
  }).hronaut.newTab({ url, active: true, mcpGroupId: workspaceId }), { url, workspaceId })
  const signIn = `new Promise((resolve, reject) => {
    document.cookie = 'session=signed-in; max-age=3600'; document.cookie = 'visit=now'; localStorage.setItem('cart', '3')
    const opening = indexedDB.open('shop', 1); opening.onsuccess = () => { opening.result.close(); resolve(true) }; opening.onerror = reject
  })`
  const kept = `indexedDB.databases().then((databases) => [document.cookie, localStorage.getItem('cart'), databases.length])`
  try {
    await open()
    await expect.poll(() => inPages('window.cached')).toEqual([true])
    await inPages(signIn)
    const first = (await appWindow.evaluate('window.hronaut.getState()') as State).tabs.find((tab) => tab.url === url)!.mcpGroupId!
    // A second workspace is signed in to the same website, then archived.
    const second = (await appWindow.evaluate(`window.hronaut.createWorkspace({ name: 'Archived shop', storage: 'scratch' })`) as State)
      .mcpTabGroups.find(({ name }) => name === 'Archived shop')!.id
    await open(second)
    await expect.poll(() => inPages('window.cached')).toEqual([true, true])
    await inPages(signIn)
    expect(await inPages(kept)).toEqual([['session=signed-in; visit=now', '3', 1], ['session=signed-in; visit=now', '3', 1]])
    const archived = (await appWindow.evaluate(`window.hronaut.saveAndCloseTabGroup(${JSON.stringify(second)})`) as State)
      .savedTabGroups.find(({ name }) => name === 'Archived shop')!.id
    expect(first).not.toBe(second)
    await expect.poll(() => inPages('true')).toHaveLength(1)

    await answerEveryTrustedDialog(appWindow, 'OK')
    const section = appWindow.getByRole('tabpanel', { name: 'Settings' }).getByRole('region', { name: 'Cookies and cache' })
    // The window closes Settings as it goes on to the workspace left after the archived one.
    await expect(async () => {
      if (!await section.isVisible()) await appWindow.keyboard.press('Control+Shift+Delete')
      await expect(section).toBeVisible({ timeout: 1_000 })
    }).toPass()
    await section.getByRole('button', { name: 'Clear… Cached files' }).click()
    await expect(section.getByText('Cached files were cleared in every workspace.')).toBeVisible()
    expect(await inPages(kept)).toEqual([['session=signed-in; visit=now', '3', 1]])
    const before = served
    await inPages('fetch("/cached.js").then((response) => response.text())')
    expect(served).toBe(before + 1)

    await section.getByRole('button', { name: 'Clear… Cookies & site data' }).click()
    await expect(section.getByText('Cookies and site data were cleared in every workspace. Reload open pages when you are ready.')).toBeVisible()
    expect(await answeredTrustedDialogs(appWindow)).toEqual(['Clear cached files of all websites?', 'Clear cookies and site data of all websites?'])
    expect(await inPages(kept)).toEqual([['', null, 0]])
    // The history is another button's.
    expect(await appWindow.evaluate('window.hronautHistory.list().then((entries) => entries.length)')).toBe(1)
    await appWindow.evaluate(`window.hronaut.restoreSavedTabGroup(${JSON.stringify(archived)}).then(() => true)`)
    await expect.poll(() => inPages('window.cached')).toHaveLength(2)
    for (const page of await inPages(kept)) expect(page).toEqual(['', null, 0])
    expect(await appWindow.evaluate(`window.hronautBrowsingData.clearAllSites('history').catch((error) => error.message)`)).toContain('Invalid website data')
  } finally {
    await closeFixtureServer(server)
  }
})
