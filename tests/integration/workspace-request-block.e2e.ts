import { createSocket } from 'node:dgram'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createTcpServer, type AddressInfo } from 'node:net'
import type { HronautApi } from '../../src/shared/types.js'
import { closeFixtureServer, expect, pageAt, test } from './fixtures.js'

type Shell = import('@playwright/test').Page

async function site(handler: (request: IncomingMessage, response: ServerResponse) => void) {
  const requests: string[] = []
  const server = createServer((request, response) => {
    requests.push(request.url ?? '')
    response.setHeader('access-control-allow-origin', '*')
    handler(request, response)
  })
  server.on('upgrade', (request, socket) => { requests.push(`socket ${request.url}`); socket.destroy() })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, close: () => closeFixtureServer(server) }
}

/** A site that answers anything, and one whose workers and redirects reach it. */
async function sites() {
  const other = await site((_request, response) => response.end('ok'))
  const script = (path: string): string => `fetch('${other.origin}${path}').then(() => 'sent', () => 'blocked')`
  const app = await site((request, response) => {
    if (request.url === '/redirect') return response.writeHead(302, { location: `${other.origin}/redirected` }).end()
    if (request.url === '/leave') return response.writeHead(302, { location: `${other.origin}/left` }).end()
    response.setHeader('content-type', request.url?.endsWith('.js') ? 'text/javascript' : 'text/html')
    if (request.url === '/worker.js') return response.end(`${script('/worker')}.then(postMessage)`)
    if (request.url === '/service.js') {
      return response.end(`addEventListener('install', () => skipWaiting())
        addEventListener('activate', event => event.waitUntil(clients.claim()))
        addEventListener('message', event => ${script('/service')}.then(result => event.source.postMessage(result)))`)
    }
    response.end('<!doctype html><title>App</title><h1>App</h1>')
  })
  return { app, other, close: async () => { await Promise.all([app.close(), other.close()]) } }
}

function createWorkspace(shell: Shell, url: string, policy: { rules: string[]; requests?: string[] }) {
  return shell.evaluate(async ({ url, policy }) => {
    const hronaut = (window as unknown as { hronaut: HronautApi }).hronaut
    const state = await hronaut.createWorkspace({ name: 'Requests', storage: 'scratch', navigationPolicy: { mode: 'restricted', ...policy } })
    const id = state.mcpTabGroups.find(group => group.name === 'Requests')!.id
    await hronaut.newTab({ url, mcpGroupId: id, active: true })
    return id
  }, { url, policy })
}

/** Tries each way a page sends something to another site; answers what came of those that say. */
function sendEveryWay(page: Shell, other: string) {
  return page.evaluate(async (other) => {
    const sent = (path: string): Promise<string> => fetch(other + path, { mode: 'no-cors' }).then(() => 'sent', () => 'blocked')
    const heard = (start: (done: (result: string) => void) => void): Promise<string> => new Promise(start)
    navigator.sendBeacon(`${other}/beacon`, 'x')
    const frame = document.createElement('iframe')
    frame.src = `${other}/frame`
    document.body.append(frame)
    await navigator.serviceWorker.register('/service.js')
    const service = (await navigator.serviceWorker.ready).active!
    return {
      fetch: await sent('/fetch'),
      redirect: await fetch('/redirect').then(() => 'sent', () => 'blocked'),
      image: await heard((done) => {
        const image = new Image()
        image.onload = image.onerror = () => done('ended')
        image.src = `${other}/image`
      }),
      socket: await heard((done) => { new WebSocket(`${other.replace('http', 'ws')}/live`).onerror = () => done('ended') }),
      worker: await heard((done) => { new Worker('/worker.js').onmessage = (event) => done(event.data as string) }),
      service: await heard((done) => {
        navigator.serviceWorker.onmessage = (event) => done(event.data as string)
        service.postMessage('send')
      }),
      own: await fetch('/own').then((response) => response.status)
    }
  }, other)
}

test('a workspace that blocks requests sends nothing to a website that is not listed', async ({ appWindow, electronApp }) => {
  const { app, other, close } = await sites()
  const turn: string[] = []
  const tcp = createTcpServer((socket) => { turn.push('tcp'); socket.on('error', () => undefined); socket.destroy() })
  const udp = createSocket('udp4').on('message', () => turn.push('udp'))
  try {
    await new Promise<void>((resolve) => tcp.listen(0, '127.0.0.1', resolve))
    await new Promise<void>((resolve) => udp.bind(0, '127.0.0.1', resolve))
    const id = await createWorkspace(appWindow, `${app.origin}/`, { rules: [app.origin], requests: [] })
    const page = await pageAt(electronApp, `${app.origin}/`)
    expect(await sendEveryWay(page, other.origin)).toEqual({
      fetch: 'blocked', redirect: 'blocked', image: 'ended', socket: 'ended', worker: 'blocked', service: 'blocked', own: 200
    })
    // WebRTC names servers no request goes to; Chromium refuses it by the header Hronaut adds.
    const connect = (): Promise<unknown> => page.evaluate(async ({ tcp, udp }) => {
      const connection = new RTCPeerConnection({ iceServers: [
        { urls: `stun:127.0.0.1:${udp}` }, { urls: `turn:127.0.0.1:${tcp}?transport=tcp`, username: 'a', credential: 'b' }
      ] })
      connection.createDataChannel('x')
      await connection.setLocalDescription().catch(() => undefined)
    }, { tcp: (tcp.address() as AddressInfo).port, udp: udp.address().port }).catch(() => undefined)
    await connect()
    await page.waitForTimeout(1_000)
    expect(turn).toEqual([])
    expect(other.requests).toEqual([])

    const audit = await appWindow.evaluate((id) => (window as unknown as { hronaut: HronautApi }).hronaut.listWorkspaceNavigationAudit(id), id)
    expect(audit).toMatchObject([{ targetOrigin: other.origin, reason: 'no-match', source: 'request' }])

    // The page's own way out stays a blocked visit: it does not end on an error page.
    await page.evaluate(() => { location.href = '/leave' })
    await expect.poll(() => appWindow.evaluate((id) => (window as unknown as { hronaut: HronautApi }).hronaut.listWorkspaceNavigationAudit(id)
      .then(entries => entries.map(entry => entry.source)), id)).toContain('redirect')
    expect(other.requests).toEqual([])

    // With the block off, the same page and its installed service worker reach the other site again.
    await appWindow.evaluate(({ id, rule }) => (window as unknown as { hronaut: HronautApi }).hronaut
      .updateWorkspaceNavigationPolicy(id, { mode: 'restricted', rules: [rule] }), { id, rule: app.origin })
    await appWindow.evaluate((url) => (window as unknown as { hronaut: HronautApi }).hronaut.navigate({ url }), `${app.origin}/again`)
    const again = await pageAt(electronApp, `${app.origin}/again`)
    expect(await sendEveryWay(again, other.origin)).toMatchObject({ fetch: 'sent', worker: 'sent', service: 'sent' })
    expect(other.requests).toEqual(expect.arrayContaining(['/fetch', '/redirected', '/image', '/beacon', '/frame', 'socket /live', '/worker', '/service']))
  } finally {
    tcp.close()
    udp.close()
    await close()
  }
})

test('turns the block on in the workspace editor and allows a website from what it blocked', async ({ appWindow, electronApp }) => {
  const { app, other, close } = await sites()
  try {
    const id = await createWorkspace(appWindow, `${app.origin}/`, { rules: [app.origin] })
    const page = await pageAt(electronApp, `${app.origin}/`)
    const send = (): Promise<string> => page.evaluate((url) => fetch(url).then(() => 'sent', () => 'blocked'), `${other.origin}/fetch`)
    expect(await send()).toBe('sent')

    const openEditor = async () => {
      await electronApp.evaluate(({ BrowserWindow }, id) => {
        BrowserWindow.getAllWindows()[0]!.webContents.send('browser:edit-tab-group', id)
      }, id)
      return appWindow.getByRole('dialog', { name: 'Edit workspace', exact: true })
    }
    const editor = await openEditor()
    const block = editor.getByRole('switch', { name: 'Block requests to other websites' })
    await expect(block).not.toBeChecked()
    await editor.locator('.ui-switch', { hasText: 'Block requests to other websites' }).click()
    await expect.poll(send).toBe('blocked')

    await appWindow.keyboard.press('Escape')
    await expect(editor).toBeHidden()
    const reopened = await openEditor()
    await expect(reopened.getByRole('switch', { name: 'Block requests to other websites' })).toBeChecked()
    await reopened.getByText('Blocked visits and requests (1)').click()
    await reopened.getByRole('button', { name: `Allow requests to ${other.origin}` }).click()
    await expect(reopened.getByRole('button', { name: `Remove ${other.origin}` })).toBeVisible()
    await expect.poll(send).toBe('sent')
    if (process.env.SHOT) await appWindow.screenshot({ path: process.env.SHOT })
  } finally {
    await close()
  }
})

test('a copy of a workspace that blocks requests brings the data of every website it keeps', async ({ appWindow, electronApp }) => {
  const { app, other, close } = await sites()
  try {
    const id = await createWorkspace(appWindow, `${app.origin}/`, { rules: [app.origin, other.origin] })
    const page = await pageAt(electronApp, `${app.origin}/`)
    await page.evaluate(() => localStorage.setItem('kept', 'app'))
    await appWindow.evaluate(({ url, id }) => (window as unknown as { hronaut: HronautApi }).hronaut
      .newTab({ url, mcpGroupId: id, active: true }), { url: `${other.origin}/`, id })
    await (await pageAt(electronApp, `${other.origin}/`)).evaluate(() => localStorage.setItem('kept', 'other'))
    // The workspace still keeps the second website's data once it may not reach it.
    const copied = await appWindow.evaluate(async ({ id, app, other }) => {
      const hronaut = (window as unknown as { hronaut: HronautApi }).hronaut
      await hronaut.updateWorkspaceNavigationPolicy(id, { mode: 'restricted', rules: [app], requests: [] })
      const state = await hronaut.createWorkspace({ name: 'Copy', storage: 'fork-workspace', sourceWorkspaceId: id })
      const copy = state.mcpTabGroups.find(group => group.name === 'Copy')!
      await hronaut.updateWorkspaceNavigationPolicy(copy.id, { mode: 'restricted', rules: [app, other], requests: [] })
      await hronaut.newTab({ url: `${other}/copied`, mcpGroupId: copy.id, active: true })
      return copy.navigationPolicy
    }, { id, app: app.origin, other: other.origin })
    expect(copied).toEqual({ mode: 'restricted', rules: [app.origin], requests: [] })
    expect(await (await pageAt(electronApp, `${other.origin}/copied`)).evaluate(() => localStorage.getItem('kept'))).toBe('other')
  } finally {
    await close()
  }
})
