import { createServer } from 'node:http'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { RequestsAfterAction } from '../../src/main/browser/network-inspection/requests-after-action.js'
import { test, expect, text } from './capability-fixtures.js'
import { closeFixtureServer } from './fixtures.js'

const PAGE = `<!doctype html><title>Click requests</title><button id="save">Save</button><button id="hang">Hang</button><button id="none">None</button>
<button id="go" onclick="location.href='/next'">Go</button><script>
save.onclick = async () => { await fetch('/api/one', { method: 'POST' }); await fetch('/api/two'); console.log('saved') }
hang.onclick = () => fetch('/api/hang')
console.log('loaded')
</script>`

test('a click returns the requests that started after it, and console and network answers stay short', async ({ capabilities }) => {
  const server = createServer((request, response) => {
    if (request.url === '/api/hang') return
    const answer = (): void => {
      response.writeHead(request.url === '/api/two' ? 503 : 200, { 'content-type': 'text/html', 'set-cookie': `seen=${Date.now()}` })
      response.end(request.url === '/' ? PAGE : '<!doctype html><title>Next</title><img src="/late.png">')
    }
    if (request.url === '/') answer()
    else setTimeout(answer, 150)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing fixture address')
  const url = `http://127.0.0.1:${address.port}/`
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(result.content[0]!.type === 'text' ? result.content[0]!.text : '')
  }
  const click = async (selector: string, args: Record<string, unknown> = {}) =>
    (await call('browser_click', { selector, waitForRequestsMs: 5_000, ...args })).requestsAfterClick as RequestsAfterAction
  const paths = (report: RequestsAfterAction): string[] => report.requests.map(request => new URL(request.url).pathname)
  try {
    await call('browser_navigate', { url })
    const ready = await client.callTool({ name: 'browser_wait', arguments: { tabId, selector: '#none', state: 'visible' } }) as CallToolResult
    expect(ready.isError, text(ready)).not.toBe(true)
    const logged = await call('browser_console') as Array<{ message: string; sequence: number }>
    expect(logged.at(-1)!.message).toBe('loaded')

    for (const native of [false, true]) {
      const saved = await click('#save', native ? { native } : {})
      expect(saved).toMatchObject({ outcome: 'settled', requests: [{ method: 'POST', status: 200 }, { method: 'GET', status: 503 }] })
      expect(paths(saved)).toEqual(['/api/one', '/api/two'])
    }
    const requestId = (await click('#save')).requests[0]!.id
    expect(await click('#none')).toEqual({ outcome: 'settled', requests: [] })

    const fresh = await call('browser_console', { since: logged.at(-1)!.sequence }) as Array<{ message: string; sequence: number }>
    expect(fresh.some(({ message }) => message === 'saved')).toBe(true)
    expect(fresh.some(({ message }) => message === 'loaded')).toBe(false)
    expect(await call('browser_console', { since: fresh.at(-1)!.sequence })).toEqual([])
    expect(await call('browser_console', { limit: 1 })).toHaveLength(1)

    const short = await call('browser_network_request', { requestId })
    expect(Object.keys(short.request.headers).join()).not.toMatch(/sec-ch-ua|user-agent/i)
    expect(short.omittedHeaders.join()).toMatch(/user-agent/i)
    const full = await call('browser_network_request', { requestId, includeAllHeaders: true })
    expect(Object.keys(full.request.headers).join()).toMatch(/user-agent/i)
    expect(full).not.toHaveProperty('omittedHeaders')

    expect(await click('#hang', { waitForRequestsMs: 600 })).toMatchObject({ outcome: 'timed-out', pending: 1 })

    const opened = await click('#go', { native: true })
    expect(opened.outcome).toBe('settled')
    expect(paths(opened)).toEqual(expect.arrayContaining(['/next', '/late.png']))
  } finally {
    await closeFixtureServer(server)
  }
})
