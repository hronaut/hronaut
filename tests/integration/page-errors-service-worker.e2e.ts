import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { useMcpWorkspace } from '../../scripts/mcp-workspace.js'
import { closeFixtureServer, expect, test } from './fixtures.js'

function texts(result: CallToolResult): string {
  return result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n')
}

const PAGE = `<!doctype html><html><body>
  <button id="break" onclick="setTimeout(() => {}, 0); throw new Error('click handler broke')">Break</button>
  <button id="fine" onclick="document.title = 'fine'">Fine</button>
  <button id="sync" onclick="navigator.serviceWorker.controller.postMessage('sync')">Sync</button>
  <script>window.workerReady = navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)</script>
</body></html>`

const WORKER = `self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('message', () => {
  console.error('worker sync failed once')
  fetch('/from-worker?attempt=1').then(response => response.text())
})`

test('an action names the errors its page raised, and the page service worker requests and console are captured', async ({
  electronApp,
  mcpToken,
  mcpPort
}) => {
  const fixture = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://fixture.invalid').pathname
    if (path === '/sw.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' })
      response.end(WORKER)
      return
    }
    response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : 'text/plain' })
    response.end(path === '/' ? PAGE : `ok ${path}`)
  })
  await new Promise<void>((resolve, reject) => {
    fixture.once('error', reject)
    fixture.listen(0, '127.0.0.1', resolve)
  })
  const url = `http://127.0.0.1:${(fixture.address() as { port: number }).port}/`
  const client = new Client({ name: 'hronaut-page-errors-test', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcpPort}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${mcpToken}` } }
  })
  try {
    await expect.poll(async () => {
      try {
        return (await fetch(`http://127.0.0.1:${mcpPort}/healthz`, { headers: { authorization: `Bearer ${mcpToken}` } })).ok
      } catch {
        return false
      }
    }).toBe(true)
    await client.connect(transport)
    await useMcpWorkspace(client, 'Page errors')
    const opened = await client.callTool({ name: 'browser_new_tab', arguments: { url, active: true } }) as CallToolResult
    const first = opened.content.find(item => item.type === 'text')
    const tabId = (JSON.parse(first?.type === 'text' ? first.text : '{}') as { activeTabId: string }).activeTabId
    await client.callTool({ name: 'browser_wait', arguments: { tabId } })

    const broken = await client.callTool({ name: 'browser_click', arguments: { tabId, selector: '#break' } }) as CallToolResult
    await expect.poll(() => texts(broken)).toContain('The page raised 1 error while this action ran.')
    expect(texts(broken)).toContain('click handler broke')

    // An action after which the page raised nothing has no note, and the earlier error is not repeated.
    const fine = await client.callTool({ name: 'browser_click', arguments: { tabId, selector: '#fine' } }) as CallToolResult
    expect(texts(fine)).not.toContain('The page raised')

    // Once the worker controls the page, what it fetches itself and what it logs are the page's too.
    await electronApp.evaluate(async ({ webContents }, targetUrl) => {
      const page = webContents.getAllWebContents().find(contents => contents.getURL() === targetUrl)
      if (!page) throw new Error('fixture tab was not found')
      await page.executeJavaScript('window.workerReady')
    }, url)
    await client.callTool({ name: 'browser_navigate', arguments: { tabId, url } })
    await client.callTool({ name: 'browser_wait', arguments: { tabId } })
    const synced = await client.callTool({ name: 'browser_click', arguments: { tabId, selector: '#sync' } }) as CallToolResult
    expect(synced.isError, texts(synced)).not.toBe(true)
    await expect.poll(async () => texts(await client.callTool({
      name: 'browser_network', arguments: { tabId }
    }) as CallToolResult), { timeout: 10_000 }).toMatch(/from-worker[^}]*"serviceWorkerInitiated": ?true|"serviceWorkerInitiated": ?true[^}]*from-worker/u)
    await expect.poll(async () => texts(await client.callTool({
      name: 'browser_console', arguments: { tabId, level: 'error' }
    }) as CallToolResult), { timeout: 10_000 }).toMatch(/worker sync failed once[\s\S]*"serviceWorker": ?true|"serviceWorker": ?true[\s\S]*worker sync failed once/u)
  } finally {
    await client.close().catch(() => undefined)
    await closeFixtureServer(fixture)
  }
})
