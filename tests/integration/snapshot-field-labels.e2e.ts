import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { BrowserState } from '../../src/shared/types.js'
import { closeFixtureServer, expect, pageAt, test } from './fixtures.js'

const HTML = `<!doctype html><title>Checkout</title><main>
  <label for="email">Email</label><input id="email" value="private@example.com" placeholder="you@example.com">
  <label>Notes <textarea>private note</textarea></label>
  <label for="country">Country</label><select id="country"><option>Ukraine</option><option>Poland</option></select>
  <label for="code">Code</label><input id="code" aria-label="Discount code">
  <input placeholder="Search">
</main>`

test('names form fields by their labels in a page snapshot, without their values', async ({ electronApp, mcpPort, mcpToken }) => {
  const server = createServer((_request, response) => { response.writeHead(200, { 'content-type': 'text/html' }).end(HTML) })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing fixture port')
  const url = `http://127.0.0.1:${address.port}/`
  const client = new Client({ name: 'snapshot-field-labels-test', version: '1' })
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args }) as CallToolResult
    expect(result.isError).not.toBe(true)
    return result
  }
  const parsed = <T>(result: CallToolResult) => JSON.parse(result.content.filter(part => part.type === 'text').map(part => part.text).join('\n')) as T
  try {
    await expect.poll(async () => {
      try { return (await fetch(`http://127.0.0.1:${mcpPort}/healthz`)).ok } catch { return false }
    }).toBe(true)
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcpPort}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${mcpToken}` } }
    }))
    const workspace = parsed<{ id: string }>(await call('browser_workspaces', { action: 'create', name: 'Field labels', storage: 'scratch' }))
    const state = parsed<BrowserState>(await call('browser_new_tab', { workspaceId: workspace.id, url }))
    await expect((await pageAt(electronApp, url)).locator('#country')).toBeVisible()
    const snapshot = await call('browser_snapshot', { workspaceId: workspace.id, tabId: state.activeTabId! })
    const text = (snapshot.structuredContent as { text: string }).text
    for (const name of ['"Email"', '"Notes"', '"Country: Ukraine Poland"', '"Discount code"', '"Search"']) expect(text).toContain(name)
    expect(text).not.toContain('private')
  } finally {
    await client.close()
    await closeFixtureServer(server)
  }
})
