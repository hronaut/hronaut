import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { closeFixtureServer, expect, test } from './fixtures.js'

const CLIP = readFileSync(fileURLToPath(new URL('../fixtures/first-frame/red-green.webm', import.meta.url)))
const VIDEO = '<video id="video" loop muted preload="auto" src="/clip.webm" style="width:320px;height:180px"></video>'

// Electron closes the video's window on Back to tab and tells nobody, so the person stayed in the tab they were in. The
// window is the system's, which a test cannot click: leaving Picture in picture with the video playing is what Back to
// tab does to the page, and leaving it paused what the close button does.
for (const embedded of [false, true]) {
  test(`Back to tab shows the tab its video plays in, and closing the video's window does not${embedded ? ', for a player embedded from another site' : ''}`, async ({ appWindow, electronApp }) => {
    const server = createServer((request, response) => {
      if (request.url === '/clip.webm') {
        response.writeHead(200, { 'content-type': 'video/webm', 'content-length': CLIP.length }).end(CLIP)
        return
      }
      const port = (server.address() as AddressInfo).port
      response.writeHead(200, { 'content-type': 'text/html' }).end(request.url === '/watch' && embedded
        ? `<!doctype html><title>Watch</title><iframe src="http://localhost:${port}/player" allow="autoplay; picture-in-picture" width="360" height="220"></iframe>`
        : `<!doctype html><title>Watch</title>${VIDEO}`)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/watch`
    const inPlayer = (code: string) => electronApp.evaluate(async ({ webContents }, { url, code, embedded }) => {
      const page = webContents.getAllWebContents().find((contents) => contents.getURL() === url)
      const frame = embedded ? page?.mainFrame.frames[0] : page?.mainFrame
      return frame ? await frame.executeJavaScript(code, true) as unknown : null
    }, { url, code, embedded })
    const activeTabId = () => appWindow.evaluate('window.hronaut.getState().then((state) => state.activeTabId)') as Promise<string>
    const leaveForAnotherTab = async (): Promise<string> => {
      expect(await inPlayer('video.play().then(() => video.requestPictureInPicture()).then(() => true)')).toBe(true)
      await electronApp.evaluate(({ webContents }, url) => webContents.getAllWebContents().find((contents) => contents.getURL() === url)!.focus(), url)
      await appWindow.evaluate(`window.hronaut.newTab({ url: 'about:blank', active: true })`)
      await expect.poll(activeTabId).not.toBe(videoTab)
      // The tab list has the keyboard as the page loses it.
      await appWindow.locator('body').click({ position: { x: 5, y: 5 }, force: true })
      return activeTabId()
    }
    let videoTab = ''
    try {
      // The person just used the mouse, on the video's window.
      await electronApp.evaluate(({ powerMonitor }) => { powerMonitor.getSystemIdleTime = () => 0 })
      videoTab = await appWindow.evaluate(async (url) => (await (window as unknown as {
        hronaut: { newTab(options: { url: string; active: boolean }): Promise<{ activeTabId: string }> }
      }).hronaut.newTab({ url, active: true })).activeTabId, url)
      await expect.poll(() => inPlayer('document.querySelector("#video")?.readyState ?? 0')).toBeGreaterThanOrEqual(1)

      const other = await leaveForAnotherTab()
      await inPlayer('document.exitPictureInPicture().then(() => { video.pause(); return true })')
      await appWindow.waitForTimeout(600)
      expect(await activeTabId()).toBe(other)

      await appWindow.evaluate((tabId) => (window as unknown as { hronaut: { selectTab(tabId: string): Promise<unknown> } }).hronaut.selectTab(tabId), videoTab)
      await leaveForAnotherTab()
      await inPlayer('document.exitPictureInPicture().then(() => true)')
      await expect.poll(activeTabId).toBe(videoTab)
      expect(await inPlayer('video.paused')).toBe(false)
    } finally {
      await closeFixtureServer(server)
    }
  })
}
