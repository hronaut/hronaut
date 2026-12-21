import { createServer } from 'node:http'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'
import { closeFixtureServer } from './fixtures.js'

test('a mock with allowOrigin is readable from another origin, its preflight answered without using it up', async ({ capabilities }) => {
  const reached: string[] = []
  // An API on another origin that knows nothing of CORS, as a backend not built yet.
  const api = createServer((request, response) => {
    reached.push(`${request.method} ${request.url}`)
    response.writeHead(500).end()
  })
  await new Promise<void>(resolve => api.listen(0, '127.0.0.1', resolve))
  const { port } = api.address() as { port: number }
  const { client, tabId, fixtureOrigin } = capabilities
  const add = async (response: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const result = await client.callTool({
      name: 'browser_network_routes',
      arguments: { action: 'add', tabId, urlPattern: `http://127.0.0.1:${port}/*`, response, ...extra }
    }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as Array<{ response: { allowOrigin?: string } }>
  }
  const request = async (init: string) => {
    const result = await client.callTool({
      name: 'browser_evaluate',
      arguments: { tabId, script: `fetch('http://127.0.0.1:${port}/orders', ${init}).then(async r => ({ status: r.status, body: await r.text() }), e => ({ error: e.name }))` }
    }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as unknown
  }
  try {
    await add({ body: 'plain' })
    expect(await request('{}')).toEqual({ error: 'TypeError' })

    const routes = await add({ status: 201, body: 'created', allowOrigin: 'request' }, { method: 'PUT' })
    expect(routes.at(-1)?.response.allowOrigin).toBe('request')
    // This request needs a preflight, for its method and its header, and sends credentials.
    expect(await request(`{ method: 'PUT', credentials: 'include', headers: { 'x-trace': '1' }, body: 'x' }`)).toEqual({ status: 201, body: 'created' })

    await add({ body: 'other', allowOrigin: 'https://other.example' })
    expect(await request('{}')).toEqual({ error: 'TypeError' })
    await add({ body: 'mine', allowOrigin: fixtureOrigin })
    expect(await request('{}')).toEqual({ status: 200, body: 'mine' })
    expect(reached).toEqual([])
  } finally {
    await closeFixtureServer(api)
  }
})
