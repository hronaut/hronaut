import { createServer } from 'node:http'
import type { BrowserState, BrowserWorkspaceStorageTransferResult, HronautApi } from '../../src/shared/types.js'
import { closeFixtureServer, expect, test } from './fixtures.js'

type ShellWindow = { hronaut: HronautApi }

test('copies a whole website into a workspace from its menu, with partitioned cookies and databases', async ({ appWindow, electronApp }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end(`<!doctype html><title>Shop</title><h1></h1><script>
      document.querySelector('h1').textContent = document.cookie.includes('sid=') ? 'signed in' : 'signed out'</script>`)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const inPage = (url: string, script: string): Promise<unknown> => electronApp.evaluate(({ webContents }, input) => (
    webContents.getAllWebContents().find((contents) => contents.getURL() === input.url)!.executeJavaScript(input.script)
  ), { url, script })
  /** Runs a debugger command in a page of the workspace, beside any that Hronaut runs. */
  const command = (url: string, method: string, params: object = {}): Promise<unknown> => electronApp.evaluate(async ({ webContents }, input) => {
    const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL() === input.url)!
    if (!contents.debugger.isAttached()) contents.debugger.attach('1.3')
    return contents.debugger.sendCommand(input.method, input.params)
  }, { url, method, params })
  const createWorkspace = async (name: string, urls: string[]): Promise<string> => {
    const state = await appWindow.evaluate((input) => (window as unknown as ShellWindow).hronaut.createWorkspace({ name: input, storage: 'scratch' }), name) as BrowserState
    const id = state.mcpTabGroups.find((group) => group.name === name)!.id
    for (const url of urls) {
      await appWindow.evaluate((input) => (window as unknown as ShellWindow).hronaut.newTab(input), { url, active: true, mcpGroupId: id })
      await expect.poll(() => electronApp.evaluate(({ webContents }, input) => (
        webContents.getAllWebContents().some((contents) => contents.getURL() === input && !contents.isLoading())
      ), url)).toBe(true)
    }
    return id
  }
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Fixture server address unavailable')
    const host = (name: string): string => `http://${name}.localhost:${address.port}`
    const source = `${host('app.shop')}/source`
    const other = `${host('other')}/source`
    const target = `${host('app.shop')}/target`
    const sourceId = await createWorkspace('Copy source', [`${host('auth.shop')}/source`, other, source])
    const targetId = await createWorkspace('Copy target', [target])

    await inPage(source, `(async () => {
      document.cookie = 'sid=1; max-age=9999'
      localStorage.setItem('theme', 'dark')
      const done = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
      const opening = indexedDB.open('auth', 3)
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore('tokens')
        opening.result.createObjectStore('users', { keyPath: 'id', autoIncrement: true }).createIndex('mail', 'mail', { unique: true })
      }
      const database = await done(opening)
      const transaction = database.transaction(['tokens', 'users'], 'readwrite')
      const shared = { name: 'shared' }
      transaction.objectStore('tokens').put({
        at: new Date(5), bytes: new Uint8Array([1, 2, 3]), file: new File(['hi'], 'a.txt', { type: 'text/plain' }), map: new Map([['k', [1n, undefined, NaN, -0]]]),
        set: new Set(['x']), first: shared, second: shared, ['__proto__x']: 1, big: 'y'.repeat(3e6)
      }, ['user', 1])
      transaction.objectStore('users').put({ mail: 'a@b.c' })
      await new Promise((resolve) => { transaction.oncomplete = resolve })
      database.close()
    })()`)
    await inPage(other, `(async () => {
      const opening = indexedDB.open('keys', 1)
      opening.onupgradeneeded = () => opening.result.createObjectStore('keys')
      const database = await new Promise((resolve) => { opening.onsuccess = () => resolve(opening.result) })
      const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
      const transaction = database.transaction('keys', 'readwrite')
      transaction.objectStore('keys').put(key, 'device')
      await new Promise((resolve) => { transaction.oncomplete = resolve })
      database.close()
    })()`)
    const embedded = { name: 'session', url: 'https://embed.example/', path: '/', secure: true, sameSite: 'None' }
    const partitionKey = { topLevelSite: 'http://shop.localhost', hasCrossSiteAncestor: true }
    await command(source, 'Network.setCookie', { ...embedded, value: 'first-party' })
    await command(source, 'Network.setCookie', { ...embedded, value: 'partitioned', partitionKey })
    await command(source, 'Network.setCookie', { name: 'sso', value: '1', url: `${host('auth.shop')}/`, httpOnly: true })
    const cookiesOf = async (url: string): Promise<string[]> => {
      const { cookies } = await command(url, 'Network.getAllCookies') as { cookies: Array<{ name: string; value: string; domain: string; partitionKey?: object }> }
      return cookies.map((cookie) => `${cookie.domain} ${cookie.name}=${cookie.value}${cookie.partitionKey ? ' partitioned' : ''}`).sort()
    }

    // The workspace's menu opens the editor on copying into it.
    await electronApp.evaluate(({ Menu }) => {
      Menu.prototype.popup = function (): void { (globalThis as typeof globalThis & { __copyMenu?: Electron.Menu }).__copyMenu = this }
    })
    await appWindow.evaluate((id) => (window as unknown as ShellWindow).hronaut.showWorkspaceContextMenu(id), targetId)
    await electronApp.evaluate(() => {
      const item = (globalThis as typeof globalThis & { __copyMenu?: Electron.Menu }).__copyMenu!.getMenuItemById('copy-from-workspace')!
      ;(item.click as unknown as () => void)()
    })
    const editor = appWindow.getByRole('dialog', { name: 'Copy sign-ins' })
    await editor.getByLabel('From', { exact: true }).selectOption(sourceId)
    const shop = editor.getByRole('checkbox', { name: /shop\.localhost/ })
    await expect(shop).toHaveCount(1)
    await expect(shop).toBeChecked()
    const copy = editor.getByRole('button', { name: 'Copy', exact: true })
    await editor.getByRole('checkbox', { name: 'Select all' }).uncheck()
    await expect(copy).toBeDisabled()
    await shop.check()
    await copy.click()
    await expect(editor.getByText('Copied websites: 1')).toBeVisible()
    expect(await inPage(target, 'document.querySelector("h1").textContent')).toBe('signed out')
    await editor.getByRole('button', { name: 'Reload 1 open tab' }).click()
    await expect.poll(() => inPage(target, 'document.querySelector("h1").textContent').catch(() => '')).toBe('signed in')

    // A choice brings the site's other hosts and what others keep for its pages, and nothing of another website.
    expect(await cookiesOf(target)).toEqual([
      'app.shop.localhost sid=1', 'auth.shop.localhost sso=1', 'embed.example session=partitioned partitioned'
    ])
    expect(await inPage(target, `(async () => {
      const opening = indexedDB.open('auth')
      const database = await new Promise((resolve) => { opening.onsuccess = () => resolve(opening.result) })
      const read = (request) => new Promise((resolve) => { request.onsuccess = () => resolve(request.result) })
      const transaction = database.transaction(['tokens', 'users'])
      const [token, users, byMail] = await Promise.all([read(transaction.objectStore('tokens').get(['user', 1])),
        read(transaction.objectStore('users').getAll()), read(transaction.objectStore('users').index('mail').getKey('a@b.c'))])
      const list = token.map.get('k')
      const result = { version: database.version, at: token.at.getTime(), bytes: [...token.bytes], file: [token.file.name, token.file.type, await token.file.text()],
        list: [list[0] === 1n, list[1] === undefined, Number.isNaN(list[2]), Object.is(list[3], -0)], set: token.set.has('x'),
        shared: token.first === token.second, big: token.big.length, users, byMail, theme: localStorage.getItem('theme') }
      database.close()
      return result
    })()`)).toEqual({
      version: 3, at: 5, bytes: [1, 2, 3], file: ['a.txt', 'text/plain', 'hi'], list: [true, true, true, true], set: true,
      shared: true, big: 3e6, users: [{ id: 1, mail: 'a@b.c' }], byMail: 1, theme: 'dark'
    })

    // Everything else comes too when all is chosen; a key the browser never gives out is named, not passed over.
    await editor.getByRole('checkbox', { name: 'Select all' }).check()
    await copy.click()
    await expect(editor.getByText(/Some data of these websites could not be copied.*: other\.localhost$/)).toBeVisible()
    expect(await cookiesOf(target)).toEqual([
      'app.shop.localhost sid=1', 'auth.shop.localhost sso=1', 'embed.example session=first-party', 'embed.example session=partitioned partitioned'
    ])

    // A move takes the partitioned cookies and the databases with it.
    for (const id of [sourceId, targetId]) {
      await appWindow.evaluate((input) => (window as unknown as ShellWindow).hronaut.saveAndCloseTabGroup(input), id)
    }
    const progress = await appWindow.evaluate(async (input) => {
      const { hronaut } = window as unknown as ShellWindow
      const told: number[] = []
      const stop = hronaut.onWorkspaceTransferProgress((done) => { told.push(done) })
      const result = await hronaut.transferWorkspaceStorage({ ...input, mode: 'move' })
      stop()
      return { told, result }
    }, { sourceWorkspaceId: sourceId, targetWorkspaceId: targetId, sites: ['shop.localhost'] }) as { told: number[]; result: BrowserWorkspaceStorageTransferResult }
    expect(progress.result).toMatchObject({ cleanupStatus: 'complete', cookieCount: 3, databaseCount: 1, sites: ['shop.localhost'], incompleteSites: [] })
    expect(progress.told.at(-1)).toBe(1)
    await appWindow.evaluate((input) => (window as unknown as ShellWindow).hronaut.restoreSavedTabGroup(input), sourceId)
    await expect.poll(() => electronApp.evaluate(({ webContents }, input) => (
      webContents.getAllWebContents().some((contents) => contents.getURL() === input && !contents.isLoading())
    ), source)).toBe(true)
    expect(await cookiesOf(source)).toEqual(['embed.example session=first-party'])
    expect(await inPage(source, 'indexedDB.databases().then((databases) => databases.length)')).toBe(0)
  } finally {
    await closeFixtureServer(server)
  }
})
