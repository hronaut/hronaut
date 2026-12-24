import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { BrowserSavedVisualCompareReport, BrowserState } from '../../src/shared/types.js'
import { closeFixtureServer, expect, test } from './fixtures.js'

const text = (result: CallToolResult): string => result.content.filter(part => part.type === 'text').map(part => part.text).join('\n')
const images = (result: CallToolResult): number => result.content.filter(part => part.type === 'image').length

test('a named baseline covers the whole page and is compared from another tab', async ({ mcpPort, mcpToken }) => {
  const bands = { mark: 'green', extra: 0 }
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end(`<!doctype html><title>Tall page</title><style>body{margin:0}div{height:5000px;background:#eef}
      p{margin:0;height:40px;width:60px;background:${bands.mark}}</style><div></div><p></p><section style="height:${bands.extra}px"></section>`)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing port')
  const url = `http://127.0.0.1:${address.port}/`
  const client = new Client({ name: 'saved-visual-baselines', version: '1' })
  try {
    await expect.poll(async () => { try { return (await fetch(`http://127.0.0.1:${mcpPort}/healthz`)).ok } catch { return false } }).toBe(true)
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcpPort}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${mcpToken}` } }
    }))
    const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }) as Promise<CallToolResult>
    const workspace = JSON.parse(text(await call('browser_workspaces', { action: 'create', name: 'Saved baselines' }))) as { id: string }
    const open = async (): Promise<string> => (JSON.parse(text(await call('browser_new_tab', { workspaceId: workspace.id, url }))) as BrowserState).activeTabId!
    const compare = async (args: Record<string, unknown>) => {
      const result = await call('browser_visual_compare', { workspaceId: workspace.id, ...args })
      expect(result.isError, text(result)).not.toBe(true)
      return { report: JSON.parse(text(result)) as BrowserSavedVisualCompareReport, images: images(result) }
    }
    const firstTab = await open()
    const saved = await compare({ tabId: firstTab, action: 'set-baseline', name: 'landing', fullPage: true })
    expect(saved.report.baseline).toMatchObject({ name: 'landing', scope: { kind: 'full-page' }, pageHeight: 5040, parts: [2000, 2000, 1040] })
    expect((await compare({ action: 'compare', name: 'landing' })).report).toMatchObject({ identical: true, changedPixels: 0, changedParts: [] })
    await call('browser_close_tab', { workspaceId: workspace.id, tabId: firstTab })

    bands.mark = 'red'
    bands.extra = 300
    const tabId = await open()
    const changed = await compare({ tabId, action: 'compare', name: 'landing' })
    expect(changed.report).toMatchObject({
      identical: false, changedPixels: 2400, pageHeightChange: { baseline: 5040, current: 5340 },
      changedParts: [{ changedPixels: 2400, bounds: { x: 0, y: 5000, width: 60, height: 40 }, diffImage: 1, top: 4000 }]
    })
    expect(changed.images).toBe(1)

    // The tab's own baseline in memory is another one.
    expect((await compare({ tabId, action: 'get' })).report).toMatchObject({ status: 'empty' })
    expect((await compare({ action: 'list' })).report.baselines?.map(({ name }) => name)).toEqual(['landing'])
    const refused = await call('browser_visual_compare', { workspaceId: workspace.id, tabId, action: 'set-baseline', fullPage: true })
    expect(refused.isError).toBe(true)
    expect(text(refused)).toContain('name')
    expect((await compare({ action: 'clear', name: 'landing' })).report.cleared).toBe(true)
    expect(text(await call('browser_visual_compare', { workspaceId: workspace.id, tabId, action: 'compare', name: 'landing' }))).toContain('no saved visual baseline')
  } finally {
    await client.close().catch(() => undefined)
    await closeFixtureServer(server)
  }
})
