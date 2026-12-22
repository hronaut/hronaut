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
</body></html>`

test('an action names the errors its page raised', async ({
  mcpToken,
  mcpPort
}) => {
  const fixture = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://fixture.invalid').pathname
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

    // What Hronaut's own script throws reaches the agent, and never the page, whose error reporting would take it.
    await client.callTool({ name: 'browser_evaluate', arguments: {
      tabId, script: 'window.pageHeard = []; addEventListener("error", event => window.pageHeard.push(event.message)); 1'
    } })
    for (const [name, args, reason] of [
      ['browser_click', { ref: 'e999' }, 'Element not found. Take a fresh browser_snapshot'],
      ['browser_element_inspect', { ref: 'e999' }, 'Element not found. Take a fresh browser_snapshot'],
      ['browser_evaluate', { script: 'missingName.value' }, 'missingName is not defined']
    ] as const) {
      const failed = await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
      expect(failed.isError, name).toBe(true)
      expect(texts(failed)).toContain(reason)
      expect(texts(failed)).not.toContain('The page raised')
    }
    const heard = await client.callTool({ name: 'browser_evaluate', arguments: { tabId, script: 'JSON.stringify(window.pageHeard)' } }) as CallToolResult
    expect(texts(heard)).toContain('[]')

    // The connection keeps its verified state after a tool's own error.
    const probe = async (): Promise<unknown> => {
      const response = await fetch(`http://127.0.0.1:${mcpPort}/healthz`, { headers: { authorization: `Bearer ${mcpToken}` } })
      return (await response.json() as { readiness: { checks: { probe: { state: string } } } }).readiness.checks.probe.state
    }
    await client.callTool({ name: 'browser_snapshot', arguments: { tabId } })
    expect(await probe()).toBe('probe_verified')
    const refused = await client.callTool({ name: 'browser_snapshot', arguments: { tabId, rootSelector: '#none' } }) as CallToolResult
    expect(refused.isError).toBe(true)
    expect(await probe()).toBe('probe_verified')
  } finally {
    await client.close().catch(() => undefined)
    await closeFixtureServer(fixture)
  }
})
