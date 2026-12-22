import { createServer } from 'node:http'
import type { HronautApi } from '../../src/shared/types.js'
import { closeFixtureServer, closeHronaut, expect, launchHronaut, pageAt, test } from './fixtures.js'

type Shell = Window & { hronaut: HronautApi }

test('a comment for the agent comes back with its tab after a restart, and its number with it', async ({ profileDirectory, mcpPort }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><title>Order</title><button id="save" style="margin:80px;width:200px;height:60px">Save order</button>')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Fixture port is unavailable')
  const url = `http://127.0.0.1:${address.port}/order`
  let running: Awaited<ReturnType<typeof launchHronaut>> | undefined
  const commentsOf = () => running!.window.evaluate(async (target) => {
    const { tabs } = await (window as unknown as Shell).hronaut.getState()
    return tabs.find((tab) => tab.url === target)?.elementComments?.comments
  }, url)
  try {
    running = await launchHronaut(profileDirectory, mcpPort)
    await running.window.evaluate((target) => (window as unknown as Shell).hronaut.newTab({ url: target, active: true }), url)
    await pageAt(running.app, url)
    // The person picks the button and writes.
    const picked = running.window.evaluate(() => (window as unknown as Shell).hronaut.pickCommentTarget())
    await expect(async () => {
      await running!.app.evaluate(({ webContents }, target) => {
        const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL() === target)!
        for (const type of ['mouseMove', 'mouseDown', 'mouseUp'] as const) contents.sendInputEvent({ type, x: 150, y: 110, button: 'left', clickCount: 1 })
      }, url)
      expect(await Promise.race([picked, new Promise((resolve) => { setTimeout(resolve, 500, 'waiting') })])).toEqual({ canceled: false })
    }).toPass()
    await running.window.evaluate(() => (window as unknown as Shell).hronaut.addElementComment({ text: 'Make it green' }))
    const written = await commentsOf()
    expect(written).toMatchObject([{ number: 1, element: { selector: '#save' }, messages: [{ from: 'person', text: 'Make it green' }] }])
    await closeHronaut(running.app)
    running = undefined

    running = await launchHronaut(profileDirectory, mcpPort)
    await expect.poll(commentsOf, { timeout: 15_000 }).toEqual(written)
    await running.window.evaluate(async (target) => {
      const { hronaut } = window as unknown as Shell
      const tab = (await hronaut.getState()).tabs.find((candidate) => candidate.url === target)!
      await hronaut.selectTab(tab.id)
      await hronaut.showCommentMarks(tab.id)
    }, url)
    const page = await pageAt(running.app, url)
    await expect(page.locator('[data-hronaut-comment-marks]')).toBeAttached()
  } finally {
    if (running) await closeHronaut(running.app)
    await closeFixtureServer(server)
  }
})
