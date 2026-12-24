import { createServer } from 'node:http'
import type { ElectronApplication, Page } from '@playwright/test'
import { closeFixtureServer, expect, test } from './fixtures.js'

const TITLE = 'Whole screen'

/** The window's full screen and size, and where main draws the page. */
function screenState(electronApp: ElectronApplication) {
  return electronApp.evaluate(({ BrowserWindow, WebContentsView }, title) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => candidate.isVisible())!
    const view = window.contentView.children.find((candidate) => (
      candidate instanceof WebContentsView && candidate.webContents.getTitle() === title
    ))
    const { width, height } = window.getContentBounds()
    return { fullScreen: window.isFullScreen(), whole: { x: 0, y: 0, width, height }, page: view?.getBounds() }
  }, TITLE)
}

async function pageHasWholeScreen(electronApp: ElectronApplication): Promise<boolean> {
  const { fullScreen, whole, page } = await screenState(electronApp)
  return fullScreen && JSON.stringify(page) === JSON.stringify(whole)
}

/** Sends the person's input to the page, which the browser reads before the page. */
function send(electronApp: ElectronApplication, events: Array<Electron.MouseInputEvent | Electron.KeyboardInputEvent>): Promise<void> {
  return electronApp.evaluate(({ webContents }, input) => {
    const page = webContents.getAllWebContents().find((contents) => contents.getTitle() === input.title)!
    page.focus()
    for (const event of input.events) page.sendInputEvent(event)
  }, { title: TITLE, events })
}

const F11: Electron.KeyboardInputEvent[] = [{ type: 'keyDown', keyCode: 'F11' }, { type: 'keyUp', keyCode: 'F11' }]

async function openPage(electronApp: ElectronApplication, appWindow: Page) {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(`<!doctype html><title>${TITLE}</title><h1>${TITLE}</h1>`)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}/`
  await appWindow.evaluate(`window.hronaut.newTab({ url: ${JSON.stringify(origin)}, active: true })`)
  await expect(appWindow.locator('.toolbar')).toBeVisible()
  await expect.poll(async () => (await screenState(electronApp)).page?.y ?? 0).toBeGreaterThan(60)
  return server
}

test('the current tab takes the whole screen from the toolbar and gives it back', async ({ appWindow, electronApp }) => {
  const server = await openPage(electronApp, appWindow)
  try {
    const shell = appWindow.locator('header.shell')
    const before = (await screenState(electronApp)).page
    await appWindow.getByRole('button', { name: 'Full screen', exact: true }).click()
    await appWindow.mouse.move(600, 500)
    await expect.poll(() => pageHasWholeScreen(electronApp)).toBe(true)
    await expect(shell).toHaveClass(/full-page-concealed/)

    // The pointer resting on the top edge, over the page, brings the tabs and the toolbar back in full screen.
    await send(electronApp, [{ type: 'mouseMove', x: 500, y: 0 }])
    await expect(shell).not.toHaveClass(/full-page-concealed/)
    await expect.poll(async () => (await screenState(electronApp)).page!.y).toBeGreaterThan(60)
    expect((await screenState(electronApp)).fullScreen).toBe(true)
    // Back on the page, they hide again.
    await send(electronApp, [{ type: 'mouseMove', x: 500, y: 300 }])
    await expect.poll(() => pageHasWholeScreen(electronApp)).toBe(true)

    // Their button leaves full screen, and the page is back in its place.
    await send(electronApp, [{ type: 'mouseMove', x: 500, y: 0 }])
    await appWindow.getByRole('button', { name: 'Exit full screen', exact: true }).click()
    await expect.poll(async () => (await screenState(electronApp)).fullScreen).toBe(false)
    await expect(shell).not.toHaveClass(/full-page-view/)
    await expect.poll(async () => (await screenState(electronApp)).page).toEqual(before)
  } finally {
    await closeFixtureServer(server)
  }
})

test('F11 gives the current tab the whole screen and takes it back', async ({ appWindow, electronApp }) => {
  test.skip(process.platform === 'darwin', 'F11 is a page key on macOS, where Control+Command+F toggles full screen')
  const server = await openPage(electronApp, appWindow)
  try {
    const shell = appWindow.locator('header.shell')
    await appWindow.mouse.move(600, 500)
    await send(electronApp, F11)
    await expect.poll(() => pageHasWholeScreen(electronApp)).toBe(true)

    // Ctrl+Shift+F brings the tabs and the toolbar back to stay, still in full screen, and hides them again.
    await send(electronApp, [
      { type: 'keyDown', keyCode: 'F', modifiers: ['control', 'shift'] }, { type: 'keyUp', keyCode: 'F', modifiers: ['control', 'shift'] }
    ])
    await expect(shell).not.toHaveClass(/full-page-view/)
    expect((await screenState(electronApp)).fullScreen).toBe(true)
    await send(electronApp, [
      { type: 'keyDown', keyCode: 'F', modifiers: ['control', 'shift'] }, { type: 'keyUp', keyCode: 'F', modifiers: ['control', 'shift'] }
    ])
    await expect.poll(() => pageHasWholeScreen(electronApp)).toBe(true)

    await send(electronApp, F11)
    await expect.poll(async () => (await screenState(electronApp)).fullScreen).toBe(false)
    await expect(shell).not.toHaveClass(/full-page-view/)
    await expect(appWindow.locator('.toolbar')).toBeVisible()
  } finally {
    await closeFixtureServer(server)
  }
})
