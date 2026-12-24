import { _electron as electron } from '@playwright/test'
import { createServer } from 'node:http'
import type { HronautApi } from '../../src/shared/types.js'
import { hronautWindowCount, launchRejected, quitNotice, privateMarker, type Scope } from './workspace-metadata-fixtures.js'
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, expect, launchHronaut, closeHronaut, closeFixtureServer } from './fixtures.js'

const empty = { version: 3, activeTabId: null, tabs: [], mcpTabGroups: [], savedTabGroups: [] }
for (const fault of ['invalid-json', 'null-metadata', 'unsupported-version', 'invalid-schema', 'missing-version', 'read-error', 'late-rejection', 'natural-quit', 'window-failure', 'dialog-failure', 'crash-before-show', 'crash-after-show'] as const) {
  test(`preserves rejected workspace metadata through startup and quit: ${fault}`, async ({ profileDirectory, mcpPort }) => {
    const metadata = join(profileDirectory, 'tabs.json')
    const partition = join(profileDirectory, 'Partitions', 'hronaut-workspace-aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa', 'marker')
    await mkdir(join(partition, '..'), { recursive: true }); await writeFile(partition, 'synthetic-retained')
    const noticeFault = fault === 'window-failure' || fault === 'dialog-failure' || fault === 'crash-before-show' || fault === 'crash-after-show'
    const bytes = fault === 'invalid-json' || fault === 'natural-quit' || noticeFault ? `{${privateMarker}` : fault === 'null-metadata' ? 'null\n' : JSON.stringify({ ...empty,
      version: fault === 'unsupported-version' ? 999 : fault === 'missing-version' ? undefined : 3,
      ...(fault === 'invalid-schema' ? { tabs: [{ id: 'invalid' }], deletedWorkspaceStorageIds: ['aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'] } : {}), privateMarker })
    if (fault === 'read-error') await mkdir(metadata)
    else await writeFile(metadata, bytes)
    const app = await launchRejected(profileDirectory, mcpPort, fault === 'late-rejection', fault === 'window-failure' ? 'window' : fault === 'dialog-failure' ? 'window-and-dialog' : fault === 'crash-before-show' ? 'crash' : undefined)
    try {
      await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.notice))).toBe(true)
      if (fault === 'crash-after-show') {
        // The notice's page goes away once the person can see it: the system dialog says it instead.
        await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
          .some((window) => window.isVisible() && window.webContents.getURL().includes('startup-notice.html')))).toBe(true)
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
          .find((window) => window.webContents.getURL().includes('startup-notice.html'))!.webContents.forcefullyCrashRenderer())
        await expect.poll(() => app.evaluate(() => (globalThis as Scope).metadataFixture.source)).toBe('dialog')
      }
      const notice = await app.evaluate(() => (globalThis as Scope).metadataFixture.notice!)
      expect(notice.buttons).toEqual(['Quit'])
      expect(notice.message).toContain('Startup stopped')
      expect(notice.detail).toContain('tabs.json')
      expect(JSON.stringify(notice)).not.toContain(privateMarker)
      // Hronaut's own window tells the person; the system dialog only when that window cannot.
      await expect.poll(() => app.evaluate(() => (globalThis as Scope).metadataFixture.source)).toBe(noticeFault ? 'dialog' : 'window')
      expect(await hronautWindowCount(app)).toBe(fault === 'late-rejection' ? 1 : 0)
      if (fault === 'late-rejection') {
        const page = app.windows().find((candidate) => !candidate.url().includes('startup-notice.html'))!
        const result = await page.evaluate(async () => {
          const api = (window as unknown as { hronaut: { createWorkspace(input: unknown): Promise<unknown>; getState(): Promise<unknown> } }).hronaut
          return Promise.all([api.createWorkspace({ name: 'Must not exist', storage: 'scratch' }), api.getState()].map(p => p.then(() => 'fulfilled', () => 'rejected')))
        })
        expect(result).toEqual(['rejected', 'rejected'])
      }
      await expect(fetch(`http://127.0.0.1:${mcpPort}/mcp`)).rejects.toThrow()
      await quitNotice(app, fault === 'natural-quit')
      if (fault === 'read-error') expect((await lstat(metadata)).isDirectory()).toBe(true)
      if (fault !== 'read-error') expect(await readFile(metadata, 'utf8')).toBe(fault === 'late-rejection' ? `{${privateMarker}` : bytes)
      expect(await readFile(partition, 'utf8')).toBe('synthetic-retained')
    } finally { await app.close().catch(() => undefined) }
  })
}

for (const mode of ['missing', 'valid-empty'] as const) test(`initializes a clean ${mode} workspace profile`, async ({ profileDirectory, mcpPort }) => {
  const path = join(profileDirectory, 'tabs.json')
  if (mode === 'valid-empty') await writeFile(path, JSON.stringify(empty))
  const instance = await launchHronaut(profileDirectory, mcpPort)
  try {
    await expect.poll(async () => JSON.parse(await readFile(path, 'utf8').catch(() => '{"tabs":[]}')).tabs.length).toBe(1)
    const saved = JSON.parse(await readFile(path, 'utf8'))
    expect(saved.tabs[0]).toMatchObject({ id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i), title: 'Hronaut Home', url: 'hronaut://home/' })
    expect(saved.mcpTabGroups).toEqual([])
  }
  finally { await closeHronaut(instance.app) }
})

test('rejects mutations while metadata validation is held, then preserves a rejected read', async ({ profileDirectory, mcpPort }) => {
  const metadata = join(profileDirectory, 'tabs.json')
  const original = JSON.stringify(empty)
  await writeFile(metadata, original)
  const app = await launchRejected(profileDirectory, mcpPort, false, undefined, true)
  try {
    await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.held))).toBe(true)
    const countBefore = await app.evaluate(({ webContents }) => webContents.getAllWebContents().length)
    await app.evaluate(({ Menu }) => {
      const repository = Menu.getApplicationMenu()!.items.flatMap(item => item.submenu?.items ?? []).find(item => item.label === 'GitHub Repository')!
      repository.click()
    })
    const page = await app.firstWindow()
    const result = await page.evaluate(async () => {
      const api = (window as unknown as { hronaut: { createWorkspace(input: unknown): Promise<unknown>; newTab(input: unknown): Promise<unknown> } }).hronaut
      return Promise.all([api.createWorkspace({ name: 'Must not exist', storage: 'scratch' }), api.newTab({})].map(p => p.then(() => 'fulfilled', () => 'rejected')))
    })
    expect(result).toEqual(['rejected', 'rejected'])
    expect(await app.evaluate(({ webContents }) => webContents.getAllWebContents().length)).toBe(countBefore)
    expect(await readFile(metadata, 'utf8')).toBe(original)
    const rejected = `{${privateMarker}`
    await writeFile(metadata, rejected)
    await app.evaluate(() => (globalThis as Scope).metadataFixture.releaseRead!())
    await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.notice))).toBe(true)
    await quitNotice(app)
    expect(await readFile(metadata, 'utf8')).toBe(rejected)
  } finally { await app.close().catch(() => undefined) }
})

test('restoring a known-good metadata backup reconnects the same isolated storage', async ({ profileDirectory, mcpPort }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end("<script>window.initiallyPresent = localStorage.getItem('preservation-fixture') === 'synthetic-only'</script><title>Preservation fixture</title>")
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No fixture port')
  const url = `http://127.0.0.1:${address.port}/source`
  let instance = await launchHronaut(profileDirectory, mcpPort)
  const inspect = () => instance.app.evaluate(async ({ webContents }, url) => {
    const page = webContents.getAllWebContents().find(w => w.getURL() === url)
    return page ? { present: await page.executeJavaScript('window.initiallyPresent'), path: page.session.storagePath } : null
  }, url)
  try {
    await instance.window.evaluate(async url => {
      const api = (window as unknown as { hronaut: HronautApi }).hronaut
      const state = await api.createWorkspace({ name: 'Preserved fixture', storage: 'scratch' })
      await api.navigate({ tabId: state.activeTabId!, url })
    }, url)
    await expect.poll(async () => (await inspect())?.present).toBe(false)
    await instance.app.evaluate(async ({ webContents }, url) => webContents.getAllWebContents().find(w => w.getURL() === url)!.executeJavaScript("localStorage.setItem('preservation-fixture','synthetic-only')"), url)
    const originalPartition = (await inspect())!.path
    await closeHronaut(instance.app)
    const path = join(profileDirectory, 'tabs.json')
    const backup = await readFile(path, 'utf8')
    const rejected = `{${privateMarker}`
    await writeFile(path, rejected)
    const failed = await launchRejected(profileDirectory, mcpPort)
    try {
      await expect.poll(() => failed.evaluate(() => Boolean((globalThis as Scope).metadataFixture.notice))).toBe(true)
      await quitNotice(failed)
    } finally { await failed.close().catch(() => undefined) }
    expect(await readFile(path, 'utf8')).toBe(rejected)
    // Only this disposable fixture: restore its own backup while closed.
    await writeFile(path, backup)
    instance = await launchHronaut(profileDirectory, mcpPort)
    await expect.poll(async () => (await inspect())?.present).toBe(true)
    expect((await inspect())!.path).toBe(originalPartition)
  } finally { await closeHronaut(instance.app); await closeFixtureServer(server) }
})

for (const phase of ['before', 'after'] as const) test(`initial save failure ${phase} replacement quits without another write`, async ({ profileDirectory, mcpPort }) => {
  const metadata = join(profileDirectory, 'tabs.json')
  const original = JSON.stringify(empty)
  await writeFile(metadata, original)
  const app = await launchRejected(profileDirectory, mcpPort, false, undefined, false, phase)
  try {
    await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.notice))).toBe(true)
    const retained = await readFile(metadata, 'utf8')
    if (phase === 'before') expect(retained).toBe(original)
    else expect(JSON.parse(retained).tabs).toHaveLength(1)
    expect(await app.evaluate(() => (globalThis as Scope).metadataFixture.renames)).toBe(1)
    await quitNotice(app)
    expect(await readFile(metadata, 'utf8')).toBe(retained)
  } finally { await app.close().catch(() => undefined) }
})

test('blocks delegated browser operations while the final startup save is held', async ({ profileDirectory, mcpPort }) => {
  const seeded = await launchHronaut(profileDirectory, mcpPort)
  let workspaceId: string
  try {
    workspaceId = await seeded.window.evaluate(async () => {
      const api = (window as unknown as { hronaut: HronautApi }).hronaut
      const state = await api.createWorkspace({ name: 'Preserved fixture', storage: 'scratch' })
      return state.mcpTabGroups.find(group => group.name === 'Preserved fixture')!.id
    })
  } finally { await closeHronaut(seeded.app) }
  const metadata = join(profileDirectory, 'tabs.json')
  const original = await readFile(metadata, 'utf8')
  const app = await launchRejected(profileDirectory, mcpPort, false, undefined, false, 'held')
  try {
    await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.held))).toBe(true)
    const page = await app.firstWindow()
    const results = await page.evaluate(async id => {
      const settings = (window as unknown as { hronautSettings: { setMcpPort(port: number): Promise<unknown>; resetMcp(): Promise<unknown> }; }).hronautSettings
      const credentials = (window as unknown as { hronautCredentials: { fill(tab: string, credential: string): Promise<unknown> } }).hronautCredentials
      const api = (window as unknown as { hronaut: HronautApi }).hronaut
      return Promise.all([
        api.browserImport.list(id), api.browserImport.preview(id, 'synthetic-profile'),
        api.browserImport.commit('synthetic-preview', [], 'keep'), api.browserImport.cancel(),
        api.setDiagnosticLogPreservation('synthetic-tab', true), api.discardIncident(),
        settings.setMcpPort(39876), settings.resetMcp(), credentials.fill('synthetic-tab', 'synthetic-credential')
      ].map(p => p.then(() => 'fulfilled', () => 'rejected')))
    }, workspaceId)
    expect(results).toEqual(Array(9).fill('rejected'))
    expect(await readFile(metadata, 'utf8')).toBe(original)
    await app.evaluate(() => (globalThis as Scope).metadataFixture.releaseRead!())
    await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.notice))).toBe(true)
    await quitNotice(app)
    expect(await readFile(metadata, 'utf8')).toBe(original)
  } finally { await app.close().catch(() => undefined) }
})

test('tells the person in Hronaut\'s own window why startup stopped, and quits from it', async ({ profileDirectory, mcpPort }, testInfo) => {
  const metadata = join(profileDirectory, 'tabs.json')
  const rejected = `{${privateMarker}`
  await writeFile(metadata, rejected)
  const app = await electron.launch({ args: ['.'], cwd: process.cwd(), env: {
    ...process.env, HRONAUT_USER_DATA_DIR: profileDirectory, HRONAUT_DOWNLOAD_DIR: profileDirectory, HRONAUT_MCP_PORT: String(mcpPort), HRONAUT_MCP_HOST: '127.0.0.1'
  } })
  try {
    const notice = await app.firstWindow()
    await expect(notice).toHaveURL(/startup-notice\.html/)
    // The address carries only the notice's fixed text, never what was in the file.
    expect(notice.url()).not.toContain(privateMarker)
    await expect(notice.getByRole('alertdialog', { name: 'Saved workspaces could not be opened' })).toBeVisible()
    await expect(notice.locator('#startup-notice-message')).toHaveText('Startup stopped to avoid replacing saved workspaces.')
    await expect(notice.locator('#startup-notice-detail')).toContainText('tabs.json backup')
    await expect(notice.locator('html')).toHaveAttribute('data-theme', 'cyberpunk')
    const quit = notice.getByRole('button', { name: 'Quit', exact: true })
    await expect(quit).toBeFocused()
    expect(await notice.content()).not.toContain(privateMarker)
    // Only the notice: no browser window, page or MCP listener opened.
    expect(await hronautWindowCount(app)).toBe(0)
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
    await expect(fetch(`http://127.0.0.1:${mcpPort}/mcp`)).rejects.toThrow()
    // The whole notice fits the window, at its own size and with nothing cut off.
    expect(await notice.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true)
    const shot = testInfo.outputPath('startup-notice.png')
    await notice.screenshot({ path: shot })
    await testInfo.attach('startup-notice', { path: shot, contentType: 'image/png' })

    const exited = new Promise<{ code: number | null; signal: string | null }>(resolve => app.process().once('exit', (code, signal) => resolve({ code, signal })))
    // The keyboard quits once the window has had the focus for a moment. The page goes with its window as Enter
    // quits, so the key's release can find it gone.
    await expect(notice.locator('.startup-notice')).toHaveAttribute('data-armed', 'true')
    await notice.keyboard.press('Enter').catch(() => undefined)
    expect(await exited).toEqual({ code: 0, signal: null })
    expect(await readFile(metadata, 'utf8')).toBe(rejected)
  } finally { await app.close().catch(() => undefined) }
})
