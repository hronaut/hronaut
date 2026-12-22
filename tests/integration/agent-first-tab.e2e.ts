import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { useMcpWorkspace } from '../../scripts/mcp-workspace.js'
import { closeFixtureServer, expect, test } from './fixtures.js'

function firstJson(result: CallToolResult): Record<string, unknown> {
  const text = result.content.find(item => item.type === 'text')
  return JSON.parse(text?.type === 'text' ? text.text : '{}') as Record<string, unknown>
}

test('an agent starts from an empty workspace, and hears at once that a new tab\'s address does not load', async ({
  mcpToken,
  mcpPort
}) => {
  const fixture = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><title>First page</title><h1>Ready</h1>')
  })
  await new Promise<void>((resolve, reject) => {
    fixture.once('error', reject)
    fixture.listen(0, '127.0.0.1', resolve)
  })
  const url = `http://127.0.0.1:${(fixture.address() as { port: number }).port}/`
  const client = new Client({ name: 'hronaut-first-tab-test', version: '1.0.0' })
  let serverOpen = true
  try {
    await expect.poll(async () => fetch(`http://127.0.0.1:${mcpPort}/healthz`, { headers: { authorization: `Bearer ${mcpToken}` } })
      .then(response => response.ok, () => false)).toBe(true)
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcpPort}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${mcpToken}` } }
    }))
    await useMcpWorkspace(client, 'First tab')
    const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args }) as Promise<CallToolResult>
    const tabs = async () => firstJson(await call('browser_tabs')) as unknown as { id: string }[]

    for (const tab of await tabs()) await call('browser_close_tab', { tabId: tab.id })
    expect(await tabs()).toEqual([])

    // Home is refused before a tab opens for it.
    expect((await call('browser_navigate', { url: 'hronaut://home/' })).isError).toBe(true)
    expect(await tabs()).toEqual([])

    const first = await call('browser_navigate', { url })
    expect(first.isError, JSON.stringify(first)).not.toBe(true)
    expect(firstJson(first)).toMatchObject({ url, title: 'First page' })
    expect(await tabs()).toHaveLength(1)

    const opened = firstJson(await call('browser_new_tab', { url }))
    expect(opened).not.toHaveProperty('loadProblem')

    serverOpen = false
    await closeFixtureServer(fixture)
    const refused = await call('browser_new_tab', { url })
    expect(refused.isError).not.toBe(true)
    expect(firstJson(refused).loadProblem).toContain('ERR_CONNECTION_REFUSED')
    expect(await tabs()).toHaveLength(3)
  } finally {
    await client.close()
    if (serverOpen) await closeFixtureServer(fixture)
  }
})
