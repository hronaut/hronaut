import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { HronautApi } from '../../src/shared/types.js'
import type { BrowserVideoState } from '../../src/shared/video.js'
import { jpegDimensions } from '../../src/main/browser/page-screencast/jpeg-dimensions.js'
import { test, expect, text } from './capability-fixtures.js'

type ApiWindow = Window & { hronaut: HronautApi }
import { waitForSettledPageBounds } from './settled-page-bounds.js'

async function animate(electronApp: Parameters<typeof waitForSettledPageBounds>[0], url: string, running: boolean): Promise<void> {
  await electronApp.evaluate(async ({ webContents }, { url, running }) => webContents.getAllWebContents().find(p => p.getURL() === url)!.executeJavaScript(running
    ? "document.body.innerHTML='<canvas id=c width=320 height=180></canvas>';window.spin=true;(function f(t){if(!window.spin)return;const x=document.getElementById('c').getContext('2d');"
      + "x.fillStyle='#'+(Math.floor(t)%4096).toString(16).padStart(3,'0');x.fillRect(0,0,320,180);requestAnimationFrame(f)})(0);"
      // Answers once the page drew the canvas, so no frame of the page it replaced is recorded.
      + 'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(0))))'
    : 'window.spin=false;void 0'), { url, running })
}

/** The color at one point 100 px from the top in each of `count` consecutive frames of the clip, from this time on. */
function framesOf(page: Page, data: string, fromMs: number, count: number, x = 100): Promise<string[]> {
  return page.evaluate(async ({ data, fromMs, count, x }) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'video/webm' }))
    const video = document.createElement('video')
    try {
      video.src = url; video.muted = true
      await new Promise<void>((resolve, reject) => { video.onloadeddata = () => resolve(); video.onerror = () => reject(new Error('Decode failed')) })
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
      const context = canvas.getContext('2d')!
      const colors: string[] = []
      for (let index = 0; index < count; index += 1) {
        video.currentTime = (fromMs + (index + 0.5) * 1000 / 30) / 1000
        await new Promise<void>(resolve => { video.onseeked = () => resolve() })
        context.drawImage(video, x, 100, 1, 1, 0, 0, 1, 1)
        colors.push(context.getImageData(0, 0, 1, 1).data.join())
      }
      return colors
    } finally { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url) }
  }, { data, fromMs, count, x })
}

test('a video of an animating page keeps 30 samples a second from page paints, beside a frame stream', async ({ capabilities, electronApp, appWindow }, testInfo) => {
  const { client, tabId, fixtureUrl } = capabilities
  await waitForSettledPageBounds(electronApp, fixtureUrl)
  await animate(electronApp, fixtureUrl, true)
  const video = async (action: string): Promise<BrowserVideoState> => {
    const result = await client.callTool({ name: 'browser_video', arguments: { tabId, action } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as BrowserVideoState
  }
  const streamCall = async (args: Record<string, unknown>) => {
    const result = await client.callTool({ name: 'browser_frame_stream', arguments: { tabId, ...args } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return result
  }
  const stream = async (args: Record<string, unknown>) => JSON.parse(text(await streamCall(args))) as { status: string; cursor: number }
  try {
    await stream({ action: 'start', maxWidth: 320, maxHeight: 180, quality: 50 })
    // A start answers with the recording's first frame alone, a copy the size of one of the page's own new frames.
    const first = await video('start')
    expect(first.frameCount).toBe(1)
    await expect.poll(async () => (await video('get')).durationMs, { timeout: 10_000 }).toBeGreaterThanOrEqual(2000)
    // The recording takes the page's frames beside the stream, which still returns its own size.
    const during = await streamCall({ action: 'read', maxFrames: 2, waitMs: 2000 })
    const sizes = during.content.filter(item => item.type === 'image').map(item => jpegDimensions(Buffer.from((item as { data: string }).data, 'base64')))
    expect(sizes.length).toBeGreaterThan(0)
    for (const size of sizes) expect(size.width <= 320 && size.height <= 180, JSON.stringify(size)).toBe(true)
    const stopped = await video('stop')
    await testInfo.attach('video-frame-rate', { body: JSON.stringify({ first, stopped, sizes }), contentType: 'application/json' })
    // The old capture copied the page every 83 ms plus its own ~30 ms, about 9 frames a second.
    expect(stopped.frameCount * 1000 / stopped.durationMs).toBeGreaterThanOrEqual(24)
    expect(stopped.width).toBeGreaterThan(0)
    // The canvas has another color in each of the page's own frames, so distinct ones show frames that are not repeats.
    const exported = await video('export')
    const colors = await framesOf(appWindow, (await readFile(exported.exported!.path)).toString('base64'), 1000, 30)
    expect(new Set(colors).size, JSON.stringify(colors)).toBeGreaterThanOrEqual(20)
    // The frame stream keeps running after the recording stops.
    const before = await stream({ action: 'read', waitMs: 0 })
    const after = await stream({ action: 'read', after: before.cursor, waitMs: 2000 })
    expect(after.status).toBe('FRAMES')
    await stream({ action: 'stop' })
    await video('clear')
  } finally {
    await animate(electronApp, fixtureUrl, false)
  }
})

test('a video of a still page keeps its time by repeating the last frame without its bytes', async ({ capabilities, electronApp }) => {
  const { client, tabId, fixtureUrl } = capabilities
  await waitForSettledPageBounds(electronApp, fixtureUrl)
  // The fixture page runs a CSS animation; this page draws nothing new once shown.
  await electronApp.evaluate(async ({ webContents }, url) => webContents.getAllWebContents().find(p => p.getURL() === url)!
    .executeJavaScript("document.body.innerHTML='<h1>Still</h1>';void 0"), fixtureUrl)
  const video = async (action: string): Promise<BrowserVideoState> => JSON.parse(text(await client.callTool({ name: 'browser_video', arguments: { tabId, action } }) as CallToolResult)) as BrowserVideoState
  await video('start')
  await expect.poll(async () => (await video('get')).frameCount).toBeGreaterThanOrEqual(2)
  const first = await video('get')
  await expect.poll(async () => (await video('get')).durationMs, { timeout: 10_000 }).toBeGreaterThanOrEqual(first.durationMs + 1500)
  const stopped = await video('stop')
  expect(stopped.status).toBe('stopped')
  expect(stopped.notice).toBeUndefined()
  expect(stopped.frameCount).toBeGreaterThan(first.frameCount + 30)
  expect(stopped.bytes).toBeLessThan(first.bytes * 3)
  await video('clear')
})

test('a page nobody sees is recorded with as many frames of its own as a shown one', async ({ capabilities, electronApp, appWindow }) => {
  const { client, tabId, fixtureUrl } = capabilities
  await waitForSettledPageBounds(electronApp, fixtureUrl)
  await animate(electronApp, fixtureUrl, true)
  const video = async (action: string): Promise<BrowserVideoState> => {
    const result = await client.callTool({ name: 'browser_video', arguments: { tabId, action } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as BrowserVideoState
  }
  const lasts = async (ms: number): Promise<number> => {
    const until = (await video('get')).durationMs + ms
    await expect.poll(async () => (await video('get')).durationMs, { timeout: 15_000 }).toBeGreaterThanOrEqual(until)
    return until
  }
  const mainWindow = await electronApp.browserWindow(appWindow)
  try {
    await video('start')
    await appWindow.evaluate(() => (window as unknown as ApiWindow).hronaut.newTab())
    // Each second is looked at once the page has had a moment to move.
    const behind = (await lasts(1_800)) - 1_100
    await mainWindow.evaluate(window => window.hide())
    const tray = (await lasts(1_800)) - 1_100
    expect((await video('stop')).notice).toBeUndefined()
    await mainWindow.evaluate(window => window.showInactive())
    const data = (await readFile((await video('export')).exported!.path)).toString('base64')
    for (const [place, from] of Object.entries({ behind, tray })) {
      const colors = new Set(await framesOf(appWindow, data, from, 30)).size
      console.info('Unseen page recording', place, colors)
      expect(colors, place).toBeGreaterThanOrEqual(20)
    }
    await video('clear')
  } finally {
    await mainWindow.evaluate(window => window.showInactive())
    await animate(electronApp, fixtureUrl, false).catch(() => undefined)
  }
})

test('a video keeps recording while its tab is in the background or its Developer Tools are open', async ({ capabilities, electronApp, appWindow }, testInfo) => {
  const { client, tabId, fixtureUrl } = capabilities
  await waitForSettledPageBounds(electronApp, fixtureUrl)
  await animate(electronApp, fixtureUrl, true)
  const video = async (action: string): Promise<BrowserVideoState> => {
    const result = await client.callTool({ name: 'browser_video', arguments: { tabId, action } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as BrowserVideoState
  }
  const grows = async (label: string, from: BrowserVideoState): Promise<BrowserVideoState> => {
    await expect.poll(async () => (await video('get')).durationMs, { timeout: 10_000, message: label }).toBeGreaterThanOrEqual(from.durationMs + 1200)
    const now = await video('get')
    expect(now, label).toMatchObject({ status: 'recording' })
    expect(now.notice, label).toBeUndefined()
    expect(now.bytes, label).toBeGreaterThan(from.bytes)
    return now
  }
  let other: string | undefined
  try {
    await video('start')
    await expect.poll(async () => (await video('get')).frameCount).toBeGreaterThanOrEqual(1)
    const drawn = await grows('drawn', await video('get'))
    other = await appWindow.evaluate(async () => (await (window as unknown as ApiWindow).hronaut.newTab()).activeTabId ?? undefined)
    expect(other).not.toBe(tabId)
    const background = await grows('background', drawn)
    await appWindow.evaluate(id => (window as unknown as ApiWindow).hronaut.selectTab(id), tabId)
    const back = await grows('shown again', background)
    const devToolsOpen = () => electronApp.evaluate(({ webContents }, url) => (
      webContents.getAllWebContents().find(contents => contents.getURL() === url)!.isDevToolsOpened()
    ), fixtureUrl)
    expect(await appWindow.evaluate(id => (window as unknown as ApiWindow).hronaut.toggleDevTools(id), tabId)).toBe(true)
    await expect.poll(devToolsOpen).toBe(true)
    const devTools = await grows('Developer Tools open', back)
    await electronApp.evaluate(({ webContents }, url) => webContents.getAllWebContents().find(page => page.getURL() === url)!.closeDevTools(), fixtureUrl)
    await expect.poll(devToolsOpen).toBe(false)
    await grows('Developer Tools closed', devTools)
    const stopped = await video('stop')
    await testInfo.attach('video-background', { body: JSON.stringify(stopped), contentType: 'application/json' })
    expect(stopped.notice).toBeUndefined()
    await video('clear')
  } finally {
    await animate(electronApp, fixtureUrl, false).catch(() => undefined)
    if (other) await appWindow.evaluate(id => (window as unknown as ApiWindow).hronaut.closeTab(id), other).catch(() => undefined)
  }
})

test('a video of a page whose renderer crashed pauses instead of repeating its last frame', async ({ capabilities, electronApp }) => {
  const { client, tabId, fixtureUrl } = capabilities
  await waitForSettledPageBounds(electronApp, fixtureUrl)
  const video = async (action: string): Promise<BrowserVideoState> => JSON.parse(text(await client.callTool({ name: 'browser_video', arguments: { tabId, action } }) as CallToolResult)) as BrowserVideoState
  await video('start')
  await expect.poll(async () => (await video('get')).frameCount).toBeGreaterThanOrEqual(2)
  await electronApp.evaluate(({ webContents }, url) => webContents.getAllWebContents().find(page => page.getURL() === url)!.forcefullyCrashRenderer(), fixtureUrl)
  await expect.poll(async () => (await video('get')).status, { timeout: 10_000 }).toBe('paused')
  await video('clear')
})

test('a video shows the colors of the page, in its first frame and in those Chromium draws later', async ({ capabilities, electronApp, appWindow }) => {
  const { client, tabId, fixtureUrl } = capabilities
  await waitForSettledPageBounds(electronApp, fixtureUrl)
  const colors = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [13, 17, 23], [124, 58, 237], [255, 204, 0], [128, 128, 128]]
  await electronApp.evaluate(async ({ webContents }, { url, colors }) => webContents.getAllWebContents().find(p => p.getURL() === url)!.executeJavaScript(
    `document.body.innerHTML=${JSON.stringify(colors.map((color, index) => `<div style="position:fixed;top:0;left:${index * 60}px;width:60px;height:200px;background:rgb(${color})"></div>`).join('')
      + '<p id="count" style="position:fixed;top:220px"></p>')};let count=0;setInterval(()=>{document.getElementById('count').textContent=count++},30);`
      + 'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(0))))'), { url: fixtureUrl, colors })
  const video = async (action: string): Promise<BrowserVideoState> => {
    const result = await client.callTool({ name: 'browser_video', arguments: { tabId, action } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as BrowserVideoState
  }
  await video('start')
  await expect.poll(async () => (await video('get')).durationMs, { timeout: 10_000 }).toBeGreaterThanOrEqual(2000)
  await video('stop')
  const data = (await readFile((await video('export')).exported!.path)).toString('base64')
  for (const fromMs of [0, 1500]) {
    for (const [index, color] of colors.entries()) {
      const [shown] = await framesOf(appWindow, data, fromMs, 1, index * 60 + 30)
      for (const [channel, value] of shown!.split(',').slice(0, 3).entries()) {
        expect(Math.abs(Number(value) - color[channel]!), `${fromMs} ms: rgb(${color}) shows as ${shown}`).toBeLessThanOrEqual(12)
      }
    }
  }
  await video('clear')
})
