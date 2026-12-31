import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { test, expect, text } from './capability-fixtures.js'
import { closeFixtureServer } from './fixtures.js'

test('a Playwright storage state file signs a workspace in to one website', async ({ capabilities }, testInfo) => {
  let cookieHeader = ''
  const server = createServer((request, response) => {
    if (request.url === '/') cookieHeader = request.headers.cookie ?? ''
    response.setHeader('content-type', 'text/html').end('<!doctype html><title>Site</title><p id="who"></p><script>who.textContent = `token ${localStorage.token} kept ${localStorage.kept}`</script>')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const { client, tabId, workspace: { workspaceId } } = capabilities
  const run = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }) as Promise<CallToolResult>
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await run(name, args)
    expect(result.isError, text(result)).not.toBe(true)
    return text(result)
  }
  const cookie = { domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }
  const path = testInfo.outputPath('state.json')
  await writeFile(path, JSON.stringify({
    cookies: [
      { ...cookie, name: 'session', value: 'secret-session', httpOnly: true },
      { ...cookie, name: 'longest', value: 'secret-long', expires: Date.now() / 1_000 + 900 * 86_400 },
      { ...cookie, name: 'old', value: 'secret-old', expires: 1_000 },
      { ...cookie, name: 'elsewhere', value: 'secret-else', domain: '.other.test' }
    ],
    origins: [
      { origin, localStorage: [{ name: 'token', value: 'secret-token' }] },
      { origin: 'https://other.test', localStorage: [{ name: 'token', value: 'secret-other' }] }
    ]
  }))
  try {
    await call('browser_navigate', { tabId, url: origin })
    await call('browser_storage', { tabId, kind: 'local-storage', action: 'set', key: 'kept', value: 'yes' })
    const loaded = await call('browser_site_data', { workspaceId, action: 'load-state', origin, path })
    expect(JSON.parse(loaded)).toMatchObject({
      origin, cookiesLoaded: 2, cookiesExpired: 1, cookiesRefused: 0, localStorageItemsLoaded: 1, cookiesOfOtherWebsites: 1, otherOrigins: ['https://other.test']
    })
    expect(loaded).not.toContain('secret')
    expect(loaded).not.toContain('state.json')

    await call('browser_navigate', { tabId, url: `${origin}/` })
    await call('browser_wait', { tabId, text: 'token secret-token kept yes' })
    expect(cookieHeader.split('; ')).toEqual(expect.arrayContaining(['longest=secret-long', 'session=secret-session']))
    expect(cookieHeader).not.toMatch(/old|elsewhere/)

    const nothing = await run('browser_site_data', { workspaceId, action: 'load-state', origin: 'https://missing.test', path })
    expect(nothing.isError).toBe(true)
    expect(text(nothing)).toContain('nothing for https://missing.test')
    const absent = await run('browser_site_data', { workspaceId, action: 'load-state', origin, path: `${path}.absent` })
    expect(absent.isError).toBe(true)
    expect(text(absent)).toContain('The file cannot be read.')
    expect(text(absent)).not.toContain('state.json')
  } finally {
    await closeFixtureServer(server)
  }
})
