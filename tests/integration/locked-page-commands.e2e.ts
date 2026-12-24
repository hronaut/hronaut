import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { closeFixtureServer, expect, test } from './fixtures.js'

// The input lock holds back what the person does inside a website, not Hronaut's own commands: Print and Save Page As
// did nothing on a locked tab, and Developer Tools, which cannot open there, did not say so.
test('Hronaut\'s own commands work on a locked page', async ({ appWindow, electronApp }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end('<!doctype html><title>Locked</title>')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
  const choose = (label: string) => electronApp.evaluate(({ BrowserWindow, Menu }, label) => {
    const item = Menu.getApplicationMenu()!.items.flatMap(menu => menu.submenu?.items ?? []).find(candidate => candidate.label === label)!
    item.click({ triggeredByAccelerator: false }, BrowserWindow.getAllWindows()[0])
  }, label)
  try {
    await appWindow.evaluate(`window.hronaut.newTab({ url: ${JSON.stringify(url)}, active: true })`)
    await expect.poll(() => electronApp.evaluate(({ webContents }, address) => (
      webContents.getAllWebContents().find(contents => contents.getURL() === address)?.getTitle()
    ), url)).toBe('Locked')
    // Counts the dialogs instead of opening the system's.
    await electronApp.evaluate(({ dialog, webContents }, address) => {
      const counts = { print: 0, save: 0 }
      Object.assign(globalThis, { lockedPageDialogs: counts })
      const page = webContents.getAllWebContents().find(contents => contents.getURL() === address)!
      page.print = ((_options: unknown, done: (success: boolean, reason: string) => void) => { counts.print += 1; done(true, '') }) as never
      dialog.showSaveDialog = (async () => { counts.save += 1; return { canceled: true, filePath: '' } }) as never
    }, url)
    const dialogs = () => electronApp.evaluate(() => (globalThis as unknown as { lockedPageDialogs: { print: number; save: number } }).lockedPageDialogs)
    await appWindow.evaluate('window.hronaut.setAllHumanInteractionLocked(true)')

    await choose('Print…')
    await expect.poll(async () => (await dialogs()).print).toBe(1)
    await choose('Save Page As…')
    await expect.poll(async () => (await dialogs()).save).toBe(1)

    await appWindow.keyboard.press('F12')
    await expect.poll(() => electronApp.evaluate(async ({ webContents }) => (await Promise.all(webContents.getAllWebContents().map(contents => (
      contents.executeJavaScript('document.body?.innerText ?? ""').catch(() => '') as Promise<string>
    )))).some(text => text.includes('Unlock it to open Developer Tools')))).toBe(true)
  } finally {
    await appWindow.evaluate('window.hronaut.setAllHumanInteractionLocked(false)').catch(() => undefined)
    await closeFixtureServer(server)
  }
})

// Electron's own sendInputEvent skips the native focus change a real click makes, so the click and keys are X11's.
test('the browser\'s keys work after a click on a locked page', async ({ appWindow, electronApp }) => {
  test.skip(process.platform !== 'linux', 'Real input through X11')
  let loads = 0
  const server = createServer((request, response) => {
    if (request.url === '/') loads += 1
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end('<!doctype html><title>Locked</title><body style="height:100vh"><input>')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
  const input = (x: number, y: number, action: string) => execFileSync('python3', [join(process.cwd(), 'tests/integration/x11-input.py'), String(x), String(y), action])
  try {
    await appWindow.evaluate(`window.hronaut.newTab({ url: ${JSON.stringify(url)}, active: true })`)
    await expect.poll(() => loads).toBe(1)
    // The lock button's click leaves the keyboard with the window.
    await electronApp.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.webContents.focus() })
    await appWindow.evaluate('window.hronaut.setAllHumanInteractionLocked(true)')
    const at = await electronApp.evaluate(({ BrowserWindow, webContents }, address) => {
      const window = BrowserWindow.getAllWindows()[0]!
      window.focus()
      const view = window.contentView.children.find(child => 'webContents' in child
        && (child as Electron.WebContentsView).webContents === webContents.getAllWebContents().find(contents => contents.getURL() === address))!
      const [content, page] = [window.getContentBounds(), view.getBounds()]
      return { x: content.x + page.x + 200, y: content.y + page.y + 200 }
    }, url)
    const focused = () => electronApp.evaluate(({ webContents }) => webContents.getFocusedWebContents()?.getURL() ?? '')
    expect(await focused()).toContain('index.html')
    input(at.x, at.y, '--click')
    await expect.poll(focused).toContain('index.html')
    input(0, 0, '--shortcut=F5')
    await expect.poll(() => loads).toBe(2)
    // A page takes the keyboard as it reloads too.
    await expect.poll(focused).toContain('index.html')
    input(0, 0, '--shortcut=F5')
    await expect.poll(() => loads).toBe(3)
    await expect.poll(focused).toContain('index.html')
    input(0, 0, '--shortcut=Control_L+j')
    await expect(appWindow.locator('.downloads-panel')).toBeVisible()
  } finally {
    await appWindow.evaluate('window.hronaut.setAllHumanInteractionLocked(false)').catch(() => undefined)
    await closeFixtureServer(server)
  }
})

test('a card\'s menu on Home that opens past the bottom of the window scrolls into view', async ({ appWindow, electronApp }) => {
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(760, 700))
  await appWindow.evaluate('window.hronaut.createWorkspace({ name: \'Low card\', storage: \'scratch\' })')
  await appWindow.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+A' : 'Control+Shift+A')
  await expect.poll(() => electronApp.windows().some(page => page.url().startsWith('hronaut://home'))).toBe(true)
  const home = electronApp.windows().find(page => page.url().startsWith('hronaut://home'))!
  await home.locator('#home-tab-workspaces').click()
  await home.locator('.home-workspace-card .card-menu > summary').last().click()
  await expect.poll(() => home.locator('.card-menu[open] .card-menu-list').evaluate((menu) => (
    menu.getBoundingClientRect().bottom <= innerHeight && menu.getBoundingClientRect().top >= 0
  ))).toBe(true)
})
