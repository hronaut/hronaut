import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'

test('an agent lists and calls the developer tools a page gives through devtoolstooldiscovery', async ({ capabilities }) => {
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown> = {}) => await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
  const data = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await call(name, args)
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as Record<string, unknown>
  }
  expect(await data('browser_developer_tools')).toMatchObject({ tabId, groups: [] })
  await data('browser_evaluate', { script: `(() => {
    document.body.innerHTML = '<button id="save">Save order</button>';
    const inputSchema = { type: 'object', properties: { element: { type: 'object', 'x-mcp-type': 'HTMLElement' } } };
    addEventListener('devtoolstooldiscovery', event => event.respondWith({ name: 'app', description: 'App state', tools: [
      { name: 'component_of', description: 'The component of an element', inputSchema, execute: ({ element }) => ({ component: 'SaveButton', for: element }) }
    ] }));
    return true;
  })()` })
  expect(await data('browser_developer_tools', { action: 'list' })).toMatchObject({
    groups: [{ name: 'app', tools: [{ name: 'component_of', inputSchema: { properties: { element: { 'x-mcp-type': 'HTMLElement' } } } }] }]
  })
  const ref = /\[?ref=(e\d+)/u.exec(text(await call('browser_snapshot')))?.[1] ?? /\b(e\d+)\b/u.exec(text(await call('browser_snapshot')))?.[1]
  expect(ref).toBeDefined()
  expect(await data('browser_developer_tools', { action: 'call', toolName: 'component_of', arguments: { element: { ref } } })).toEqual({
    status: 'TOOL_RETURNED', result: { component: 'SaveButton', for: { element: 'button#save', ref } }, dispatch: 'dispatched', retrySafe: false
  })
  const missing = await call('browser_developer_tools', { action: 'call', toolName: 'gone' })
  expect(missing.isError).toBe(true)
  expect(JSON.parse(text(missing))).toMatchObject({ status: 'TOOL_NOT_FOUND', nextAction: expect.stringContaining('list') })
})
