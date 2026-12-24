import type { HronautApi, HronautSettingsApi } from '../../src/shared/types.js'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox } from '@playwright/test'
import { test, expect, closeFixtureServer } from './fixtures.js'
import { answerTrustedDialog, trustedDialog, trustedDialogHeadline } from './trusted-dialog-fixture.js'
import { removeTestDirectory } from '../helpers/remove-test-directory.js'

for (const sourceBrowser of ['chromium', 'firefox'] as const) {
  test(`human imports a real ${sourceBrowser} profile into only the selected workspace`, async ({ appWindow, electronApp }, testInfo) => {
    const home = await mkdtemp(join(tmpdir(), 'hronaut-external-browser-'))
    const server = createServer((request, response) => {
      if (request.url === '/sw.js') {
        response.writeHead(200, { 'content-type': 'application/javascript' })
        response.end("self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', event => event.waitUntil(clients.claim()));")
        return
      }
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end(`<title>Cookie fixture</title><main>${request.headers.cookie?.includes('fixture-auth=fixture-token') ? 'Signed in' : 'Signed out'}</main><input id="draft" aria-label="Unsaved draft">`)
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Fixture unavailable')
    const origin = `http://127.0.0.1:${address.port}`
    const sourceRoot = sourceBrowser === 'chromium' ? join(home, '.config/chromium') : join(home, '.mozilla/firefox/fixture')
    await mkdir(sourceRoot, { recursive: true })
    const source = await (sourceBrowser === 'chromium' ? chromium : firefox).launchPersistentContext(sourceRoot, { headless: true, ...(sourceBrowser === 'chromium' ? { args: ['--password-store=basic'] } : {}) })
    let previousHome = ''
    try {
      await source.addCookies([{ name: 'fixture-auth', value: 'fixture-token', domain: '127.0.0.1', path: '/', secure: false, httpOnly: true, sameSite: 'Lax', expires: Math.floor(Date.now() / 1000) + 3600 }])
      // Like cookies set with Max-Age, these expire at a fraction of a second, which Chromium saves in microseconds.
      // A subdomain of one of them is imported beside it, not skipped as data a page set.
      if (sourceBrowser === 'chromium') await source.addCookies([...Array.from({ length: 775 }, (_, index) => `site-${String(index).padStart(3, '0')}.test`), 'accounts.site-000.test'].map((domain, index) => ({ name: 'layout-fixture', value: 'test', domain, path: '/', expires: Math.floor(Date.now() / 1000) + 3600 + (index + 1) / 1031 })))
      const page = source.pages()[0] ?? await source.newPage()
      await page.goto(origin); await expect(page.getByRole('main')).toHaveText('Signed in')
      await source.close()
      if (sourceBrowser === 'chromium') {
        await writeFile(join(sourceRoot, 'Local State'), JSON.stringify({ profile: { info_cache: {
          Default: { name: 'Person 1', is_using_default_name: true, gaia_given_name: 'Avery', gaia_name: 'Avery Example' }
        } } }))
      }
      if (sourceBrowser === 'firefox') await writeFile(join(home, '.mozilla/firefox/profiles.ini'), '[Profile0]\nName=Fixture profile\nIsRelative=1\nPath=fixture\n')
      const databasePath = sourceBrowser === 'firefox' ? join(sourceRoot, 'cookies.sqlite') : join(sourceRoot, 'Default/Cookies')
      const originalDatabase = await readFile(databasePath)
      previousHome = await electronApp.evaluate((_electron, fixtureHome) => {
        const previous = process.env.HOME ?? ''; process.env.HOME = fixtureHome
        const scope = globalThis as typeof globalThis & { importConfigHome?: string; importChromeConfigHome?: string }
        // A configuration folder the runner names would list its real Firefox and Chrome profiles; without one, HOME's is read.
        scope.importConfigHome = process.env.XDG_CONFIG_HOME; delete process.env.XDG_CONFIG_HOME
        scope.importChromeConfigHome = process.env.CHROME_CONFIG_HOME; delete process.env.CHROME_CONFIG_HOME
        return previous
      }, home)
      const target = await appWindow.evaluate(async () => {
        const state = await (window as unknown as { hronaut: HronautApi }).hronaut.createWorkspace({ name: 'Import destination', storage: 'scratch' })
        return state.mcpTabGroups.find(g => g.name === 'Import destination')!.id
      })
      const liveUrl = `http://localhost:${address.port}/keep-open`
      await appWindow.evaluate(async url => (window as unknown as { hronaut: HronautApi }).hronaut.navigate({ url }), liveUrl)
      await expect.poll(() => electronApp.evaluate(({ webContents }, url) => webContents.getAllWebContents().some(contents => contents.getURL() === url && !contents.isLoading()), liveUrl)).toBe(true)
      const liveContentsId = await electronApp.evaluate(async ({ webContents }, url) => {
        const contents = webContents.getAllWebContents().find(contents => contents.getURL() === url)!
        await contents.executeJavaScript("document.querySelector('#draft').value = 'Keep my unsaved draft'; navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => true)")
        return contents.id
      }, liveUrl)
      if (sourceBrowser === 'firefox') await appWindow.evaluate(async id => (window as unknown as { hronaut: HronautApi }).hronaut.saveAndCloseTabGroup(id), target)
      // The trusted native workspace menu emits this event, not an MCP tool.
      await electronApp.evaluate(({ BrowserWindow }, id) => {
        BrowserWindow.getAllWindows()[0]!.webContents.send('browser:home-workspace-editor', { view: 'import', workspaceId: id })
      }, target)
      const panel = appWindow.getByTestId('browser-import-panel')
      await expect(panel).toBeVisible()
      await expect(panel.getByRole('radio', { name: sourceBrowser === 'chromium' ? 'Chromium Avery · Default' : 'Firefox Fixture profile · fixture' })).toBeChecked()
      // Hronaut asks in its own dialog before it reads the other browser's cookies; Cancel reads nothing.
      await panel.getByRole('button', { name: 'Continue', exact: true }).click()
      await expect(trustedDialog(appWindow)).toHaveAttribute('data-topic', 'browser-import')
      expect(await trustedDialogHeadline(appWindow)).toBe(sourceBrowser === 'chromium' ? 'Let Hronaut read cookies from Chromium · Avery · Default?' : 'Let Hronaut read cookies from Firefox · Fixture profile · fixture?')
      await answerTrustedDialog(appWindow, 'Cancel')
      await expect(trustedDialog(appWindow)).toBeHidden()
      await expect(panel.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled()
      await expect(panel.getByText('Choose sites', { exact: true })).toHaveCount(0)
      await panel.getByRole('button', { name: 'Continue', exact: true }).click()
      await answerTrustedDialog(appWindow, 'Continue')
      await expect(panel.getByText('Choose sites', { exact: true })).toBeVisible()
      if (sourceBrowser === 'chromium') {
        await expect(panel.getByText('0 of 777 sites selected', { exact: true })).toBeVisible()
        for (const [width, height, scale] of [[1860, 1030, 1], [1200, 800, 1], [600, 600, 1.25]] as const) {
          // The scale first: a larger one widens a window narrower than it needs.
          await appWindow.evaluate(scale => (window as unknown as { hronautSettings: HronautSettingsApi }).hronautSettings.setInterfaceScale(scale), scale)
          await electronApp.evaluate(({ BrowserWindow }, { width, height }) => {
            const window = BrowserWindow.getAllWindows()[0]!
            window.setMinimumSize(600, 600)
            window.setSize(width, height)
          }, { width, height })
          const list = panel.locator('.browser-import-sites')
          await expect.poll(() => list.evaluate(element => element.clientHeight)).toBeGreaterThanOrEqual(220)
          await list.scrollIntoViewIfNeeded()
          expect(await list.evaluate(element => element.scrollHeight)).toBeGreaterThan(2000)
          expect(await list.evaluate(element => {
            const rect = element.getBoundingClientRect()
            const body = element.closest('.browser-import-body')!.getBoundingClientRect()
            return Math.min(rect.bottom, body.bottom) - Math.max(rect.top, body.top)
          })).toBeGreaterThanOrEqual(180)
          await expect(panel.getByRole('button', { name: 'Import into “Import destination”' })).toBeInViewport()
          await expect(panel.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport()
          const screenshot = await electronApp.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0]!.capturePage()).toPNG().toString('base64'))
          await writeFile(testInfo.outputPath(`picker-${width}-${scale}.png`), Buffer.from(screenshot, 'base64'))
        }
        await appWindow.evaluate(() => (window as unknown as { hronautSettings: HronautSettingsApi }).hronautSettings.setInterfaceScale(1))
        await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1200, 900))
      }
      if (sourceBrowser === 'chromium') await panel.getByRole('checkbox', { name: 'Select all', exact: true }).check()
      else await panel.getByRole('checkbox', { name: /127.0.0.1/ }).check()
      await expect(panel.getByRole('button', { name: 'Import into “Import destination”' })).toBeInViewport()
      await expect(panel.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport()
      await appWindow.screenshot({ path: testInfo.outputPath('picker.png') })
      await expect(panel.getByRole('button', { name: 'Import into “Import destination”' })).toBeEnabled()
      await panel.getByRole('button', { name: 'Import into “Import destination”' }).click()
      await expect(panel.locator('.browser-import-results li[data-outcome=imported]')).toHaveCount(sourceBrowser === 'chromium' ? 777 : 1, { timeout: 30_000 })
      await expect(panel.locator('.browser-import-results li')).toHaveCount(sourceBrowser === 'chromium' ? 777 : 1)
      if (sourceBrowser === 'firefox') await panel.getByRole('button', { name: 'Restore workspace', exact: true }).click()
      else {
        expect(await electronApp.evaluate(async ({ webContents }, id) => webContents.fromId(id)?.executeJavaScript("document.querySelector('#draft').value"), liveContentsId)).toBe('Keep my unsaved draft')
        expect(await appWindow.evaluate(async id => (await (window as unknown as { hronaut: HronautApi }).hronaut.getState()).mcpTabGroups.some(group => group.id === id), target)).toBe(true)
      }
      await panel.getByRole('button', { name: 'Close', exact: true }).click()
      await expect(panel).toHaveCount(0)
      const targetTab = await appWindow.evaluate(async ({ id, url }) => {
        const state = await (window as unknown as { hronaut: HronautApi }).hronaut.newTab({ mcpGroupId: id, url, active: true })
        return state.activeTabId!
      }, { id: target, url: origin })
      await expect.poll(() => electronApp.evaluate(({ webContents }, url) => {
        const page = webContents.getAllWebContents().find(w => w.getURL() === `${url}/`)
        return page?.executeJavaScript('document.body.innerText')
      }, origin)).toContain('Signed in')
      const unrelated = await appWindow.evaluate(async url => {
        const state = await (window as unknown as { hronaut: HronautApi }).hronaut.createWorkspace({ name: 'Unrelated', storage: 'scratch' })
        const group = state.mcpTabGroups.find(g => g.name === 'Unrelated')!
        const next = await (window as unknown as { hronaut: HronautApi }).hronaut.newTab({ mcpGroupId: group.id, url: `${url}/unrelated`, active: true })
        return next.activeTabId!
      }, origin)
      expect(unrelated).not.toBe(targetTab)
      await expect.poll(() => electronApp.evaluate(({ webContents }, url) => {
        const page = webContents.getAllWebContents().find(w => w.getURL() === `${url}/unrelated`)
        return page?.executeJavaScript('document.body.innerText')
      }, origin)).toContain('Signed out')
      expect(await readFile(databasePath)).toEqual(originalDatabase)
      await expect(appWindow.getByRole('button', { name: 'Resume agents', exact: true })).toBeVisible()
    } finally {
      await source.close().catch(() => {})
      if (previousHome) await electronApp.evaluate((_electron, value) => {
        process.env.HOME = value
        const scope = globalThis as typeof globalThis & { importConfigHome?: string; importChromeConfigHome?: string }
        if (scope.importConfigHome !== undefined) process.env.XDG_CONFIG_HOME = scope.importConfigHome
        if (scope.importChromeConfigHome !== undefined) process.env.CHROME_CONFIG_HOME = scope.importChromeConfigHome
      }, previousHome)
      await closeFixtureServer(server)
      await removeTestDirectory(home)
    }
  })
}

test('replaces what an opened site left in the workspace, so the imported sign-in works after a reload', async ({ appWindow, electronApp }) => {
  // Opening the site once left an anonymous cookie, for which the import skipped the site and the person stayed signed out.
  const home = await mkdtemp(join(tmpdir(), 'hronaut-import-replace-'))
  const server = createServer((request, response) => {
    const cookies = request.headers.cookie ?? ''
    response.writeHead(200, { 'content-type': 'text/html', ...(cookies ? {} : { 'set-cookie': 'visitor=anonymous; Path=/; Max-Age=3600' }) })
    response.end(`<main>${cookies}</main>`)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Fixture unavailable')
  const origin = `http://127.0.0.1:${address.port}/`
  const pageText = () => electronApp.evaluate(({ webContents }, url) => webContents.getAllWebContents()
    .find(contents => contents.getURL() === url)?.executeJavaScript("document.querySelector('main')?.textContent"), origin)
  let saved: Record<string, string | undefined> | undefined
  try {
    const root = join(home, '.config/BraveSoftware/Brave-Browser')
    await mkdir(root, { recursive: true })
    const source = await chromium.launchPersistentContext(root, { headless: true, args: ['--password-store=basic'] })
    await source.addCookies([{ name: 'fixture-auth', value: 'signed-in', domain: '127.0.0.1', path: '/', expires: Math.floor(Date.now() / 1000) + 3600 }])
    await source.close()
    saved = await electronApp.evaluate((_electron, fixtureHome) => {
      const { HOME, XDG_CONFIG_HOME, CHROME_CONFIG_HOME } = process.env
      process.env.HOME = fixtureHome; delete process.env.XDG_CONFIG_HOME; delete process.env.CHROME_CONFIG_HOME
      return { HOME, XDG_CONFIG_HOME, CHROME_CONFIG_HOME }
    }, home)
    const target = await appWindow.evaluate(async url => {
      const api = (window as unknown as { hronaut: HronautApi }).hronaut
      const state = await api.createWorkspace({ name: 'Opened before', storage: 'scratch' })
      const id = state.mcpTabGroups.find(group => group.name === 'Opened before')!.id
      await api.newTab({ mcpGroupId: id, url, active: true })
      return id
    }, origin)
    await expect.poll(() => electronApp.evaluate(async ({ webContents }, url) => {
      const page = webContents.getAllWebContents().find(contents => contents.getURL() === url)
      return (await page?.session.cookies.get({}))?.map(cookie => cookie.name)
    }, origin)).toEqual(['visitor'])
    await electronApp.evaluate(({ BrowserWindow }, id) => {
      BrowserWindow.getAllWindows()[0]!.webContents.send('browser:home-workspace-editor', { view: 'import', workspaceId: id })
    }, target)
    const panel = appWindow.getByTestId('browser-import-panel')
    await expect(panel.getByRole('radio', { name: /^Brave / })).toBeChecked()
    await panel.getByRole('button', { name: 'Continue', exact: true }).click()
    await answerTrustedDialog(appWindow, 'Continue')
    await panel.getByRole('checkbox', { name: /127\.0\.0\.1/ }).check()
    await expect(panel.getByRole('radio', { name: 'Replace it' })).toBeChecked()
    await expect(panel.getByRole('radio', { name: 'Replace it' })).toBeInViewport()
    await panel.getByRole('button', { name: 'Import into “Opened before”' }).click()
    await expect(panel.locator('.browser-import-results li')).toHaveText(/127\.0\.0\.1\s*Replaced/)
    await panel.getByRole('button', { name: 'Reload 1 open tab' }).click()
    await expect.poll(pageText).toBe('fixture-auth=signed-in')
  } finally {
    if (saved) await electronApp.evaluate((_electron, values) => {
      for (const [name, value] of Object.entries(values)) {
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
      }
    }, saved)
    await closeFixtureServer(server)
    await removeTestDirectory(home)
  }
})
