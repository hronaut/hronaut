import { randomUUID } from 'node:crypto'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { HumanWaitingRecord } from '../../src/shared/human-waiting.js'
import type { HronautApi } from '../../src/shared/types.js'
import { expect, test, text } from './capability-fixtures.js'
import { pageAt } from './fixtures.js'

const PAGE = `<!doctype html><title>Shop</title><output id="log"></output><script>
  const log = entry => { document.querySelector('#log').textContent += entry + ';' };
  window.ready = Promise.all([
    document.modelContext.registerTool({
      name: 'buy', description: 'Buys the cart.', annotations: { consequentialHint: true },
      execute() { log('bought'); return { bought: true }; }
    }),
    document.modelContext.registerTool({
      name: 'slow', description: 'Never ends by itself.',
      execute() { log('slow started'); return new Promise(() => {}); }
    })
  ]).then(() => true);
</script>`

test('cancelling a call cancels the page\'s WebMCP tool, and a website\'s consequential tool runs once the person approved it', async ({ capabilities, appWindow, electronApp }) => {
  const { client, tabId, workspace } = capabilities
  const call = async (name: string, args: Record<string, unknown>, options?: { signal: AbortSignal }) =>
    await client.callTool({ name, arguments: { tabId, ...args } }, undefined, options) as CallToolResult
  // A page on a website's address, which only this mock serves.
  const url = 'https://shop.test/cart'
  const added = await call('browser_network_routes', { action: 'add', urlPattern: url, response: { headers: { 'content-type': 'text/html' }, body: PAGE } })
  expect(added.isError, text(added)).not.toBe(true)
  await call('browser_navigate', { url })
  const evaluate = async (script: string) => JSON.parse(text(await call('browser_evaluate', { script }))) as unknown
  expect(await evaluate('window.ready')).toBe(true)
  const page = await pageAt(electronApp, url)
  const pageLog = () => page.locator('#log').textContent()
  const listed = JSON.parse(text(await call('browser_webmcp', { action: 'list' }))) as { origin: string; navigationGeneration: number; descriptorDigest: string }
  const toolCall = (toolName: string) => ({
    workspaceId: workspace.workspaceId, tabId, action: 'call', expectedOrigin: listed.origin,
    navigationGeneration: listed.navigationGeneration, descriptorDigest: listed.descriptorDigest, toolName, arguments: {}
  })

  // Without the cancellation the workspace would stay busy with the page's tool until its deadline.
  const agent = new AbortController()
  const running = call('browser_webmcp', toolCall('slow'), { signal: agent.signal }).catch((error: unknown) => error)
  await expect.poll(pageLog).toBe('slow started;')
  agent.abort()
  expect(await running).toBeInstanceOf(Error)
  await expect.poll(async () => (await call('browser_evaluate', { script: '1' })).isError ?? false, { timeout: 5_000 }).toBe(false)

  const refused = await call('browser_webmcp', toolCall('buy'))
  expect(refused.isError).toBe(true)
  expect(JSON.parse(text(refused))).toMatchObject({ status: 'PERSON_APPROVAL_REQUIRED', dispatch: 'not-dispatched' })
  expect(await pageLog()).toBe('slow started;')

  const proposed = await client.callTool({ name: 'browser_human_waiting', arguments: {
    action: 'request', runId: randomUUID(), decision: 'approve-action', timeoutMs: 60_000,
    review: { toolName: 'browser_webmcp', arguments: toolCall('buy'), reversibility: 'unknown', representation: 'bounded-description', description: 'Buy the cart' }
  } }) as CallToolResult
  expect(proposed.isError, text(proposed)).not.toBe(true)
  const record = JSON.parse(text(proposed)) as HumanWaitingRecord
  await appWindow.evaluate(async id => {
    const api = (window as unknown as { hronaut: HronautApi }).hronaut
    const continuity = await api.reviewWorkspaceContinuity(id)
    await api.reconcileWorkspaceContinuity(id, continuity.reviewId!, true)
  }, workspace.workspaceId)
  const approved = await appWindow.evaluate(record => (window as unknown as { hronaut: HronautApi }).hronaut
    .changeHumanWaiting(record.workspaceId, record.id, record.revision, 'resolve', { accountAndTargetVerified: true }), record)
  const bought = await call('browser_webmcp', { ...toolCall('buy'), reviewId: approved.id, reviewRevision: approved.revision })
  expect(bought.isError, text(bought)).not.toBe(true)
  expect(JSON.parse(text(bought))).toMatchObject({ status: 'TOOL_RETURNED', result: { value: { bought: true } } })
  expect(await pageLog()).toBe('slow started;bought;')
})
