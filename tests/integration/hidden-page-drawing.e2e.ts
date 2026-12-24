import type { ElectronApplication } from '@playwright/test'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { HronautApi } from '../../src/shared/types.js'
import { expect, test, text } from './capability-fixtures.js'
import { holdObservation, observeHold, restoreHold, setupHoldPage } from './key-hold-fixture.js'

test.afterEach(async ({ electronApp }) => restoreHold(electronApp))

/** Where the page's view is: in the main window, in a window of its own that is not shown, or in neither. */
async function pageHost(app: ElectronApplication, url: string): Promise<'main' | 'own' | 'none'> {
  return app.evaluate(({ BaseWindow, BrowserWindow, WebContentsView, webContents }, pageUrl) => {
    const page = webContents.getAllWebContents().find((contents) => contents.getURL() === pageUrl)!
    const host = BaseWindow.getAllWindows().find((window) => window.contentView.children.some((child) => (
      child instanceof WebContentsView && child.webContents.id === page.id
    )))
    if (!host) return 'none'
    if (host instanceof BrowserWindow) return 'main'
    if (host.isVisible()) throw new Error('The window a page is drawn in out of sight is shown')
    return 'own'
  }, url)
}

/** Has the page count its animation frames, and answers how many it drew in the half second after. */
async function framesInHalfSecond(app: ElectronApplication, url: string): Promise<number> {
  return app.evaluate(async ({ webContents }, pageUrl) => {
    const page = webContents.getAllWebContents().find((contents) => contents.getURL() === pageUrl)!
    await page.executeJavaScript(`if (window.drawnFrames === undefined) {
      window.drawnFrames = 0
      requestAnimationFrame(function count() { window.drawnFrames += 1; requestAnimationFrame(count) })
    } void 0`)
    const before = await page.executeJavaScript('window.drawnFrames') as number
    await new Promise((resolve) => setTimeout(resolve, 500))
    return await page.executeJavaScript('window.drawnFrames') as number - before
  }, url)
}

for (const place of ['shown before', 'behind another tab'] as const) {
  test(`draws a page ${place} for its agent while Hronaut is in the tray, and holds a key and turns the wheel in it`, async ({
    appWindow,
    capabilities,
    electronApp
  }) => {
    const { client, tabId, fixtureUrl } = capabilities
    const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
      const result = await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
      expect(result.isError, `${name}: ${text(result)}`).not.toBe(true)
      return result
    }
    await setupHoldPage(electronApp, fixtureUrl)
    await electronApp.evaluate(({ webContents }, url) => (
      webContents.getAllWebContents().find((contents) => contents.getURL() === url)!.executeJavaScript(
        "window.wheelTurns = 0; addEventListener('wheel', () => { window.wheelTurns += 1 }); void 0"
      )
    ), fixtureUrl)
    if (place === 'behind another tab') {
      await appWindow.evaluate(() => (window as unknown as { hronaut: HronautApi }).hronaut.newTab({ url: 'about:blank', active: true }))
      await expect.poll(() => pageHost(electronApp, fixtureUrl)).not.toBe('main')
    }
    await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close())
    await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isVisible())).toBe(false)

    await call('browser_snapshot', {})
    expect(await pageHost(electronApp, fixtureUrl)).toBe('own')
    // A page nobody draws gets no frame at all, and one drawn without its frames being taken gets one a second.
    expect(await framesInHalfSecond(electronApp, fixtureUrl)).toBeGreaterThan(8)

    await observeHold(electronApp, fixtureUrl)
    await call('browser_hold_key', { key: 'ArrowRight', durationMs: 180 })
    await expect.poll(async () => (await holdObservation(electronApp)).effects?.events.length).toBe(2)
    expect((await holdObservation(electronApp)).effects!.frames).toBeGreaterThan(2)
    await call('browser_wheel', { x: 150, y: 150, deltaX: 0, deltaY: 40 })
    await expect.poll(() => electronApp.evaluate(({ webContents }, url) => (
      webContents.getAllWebContents().find((contents) => contents.getURL() === url)!.executeJavaScript('window.wheelTurns')
    ), fixtureUrl)).toBe(1)

    // Showing Hronaut again puts the page it shows back in its window, and only that one.
    await appWindow.evaluate(() => (window as unknown as { hronaut: HronautApi }).hronaut.show())
    await expect.poll(() => pageHost(electronApp, fixtureUrl)).toBe(place === 'shown before' ? 'main' : 'own')
    await expect.poll(() => electronApp.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().length), { timeout: 15_000 }).toBe(1)
  })
}

test('draws a page behind the shown tab while its agent works in it, then lets it rest', async ({ appWindow, capabilities, electronApp }) => {
  const { client, tabId, fixtureUrl } = capabilities
  await appWindow.evaluate(() => (window as unknown as { hronaut: HronautApi }).hronaut.newTab({ url: 'about:blank', active: true }))
  await expect.poll(() => pageHost(electronApp, fixtureUrl), { timeout: 15_000 }).toBe('none')

  // As a lazily loaded picture waits for: an intersection observer hears of nothing on a page that is not drawn.
  const script = `new Promise((resolve) => {
    const below = document.body.appendChild(document.createElement('div'))
    below.style.cssText = 'margin-top:3000px;height:10px'
    new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) resolve('seen') }).observe(below)
    below.scrollIntoView()
  })`
  const result = await client.callTool({ name: 'browser_evaluate', arguments: { tabId, script } }) as CallToolResult
  expect(result.isError, text(result)).not.toBe(true)
  expect(text(result)).toContain('seen')
  expect(await pageHost(electronApp, fixtureUrl)).toBe('own')
  expect(await framesInHalfSecond(electronApp, fixtureUrl)).toBeGreaterThan(8)
  await expect.poll(() => pageHost(electronApp, fixtureUrl), { timeout: 15_000 }).toBe('none')
})

test('goes on drawing a page behind the shown tab as it goes to another site, and after its renderer crashed', async ({ appWindow, capabilities, electronApp }) => {
  const { client, tabId, address, fixtureUrl } = capabilities
  await appWindow.evaluate(() => (window as unknown as { hronaut: HronautApi }).hronaut.newTab({ url: 'about:blank', active: true }))
  const navigate = async (url: string): Promise<void> => {
    const result = await client.callTool({ name: 'browser_navigate', arguments: { tabId, url } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
  }
  // Another site gets a renderer of its own, while the calls before still have the page drawn.
  const otherSite = `http://localhost:${address.port}/?other-site`
  await navigate(otherSite)
  expect(await pageHost(electronApp, otherSite)).toBe('own')
  expect(await framesInHalfSecond(electronApp, otherSite)).toBeGreaterThan(8)

  await electronApp.evaluate(async ({ webContents }, url) => {
    const page = webContents.getAllWebContents().find((contents) => contents.getURL() === url)!
    const gone = new Promise((resolve) => page.once('render-process-gone', resolve))
    page.forcefullyCrashRenderer()
    await gone
  }, otherSite)
  await navigate(fixtureUrl)
  expect(await framesInHalfSecond(electronApp, fixtureUrl)).toBeGreaterThan(8)
})
