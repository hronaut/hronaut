import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { PageChangesAfterAction } from '../../src/main/browser/page-snapshots/changes-after-action.js'
import { test, expect, text } from './capability-fixtures.js'
import { closeFixtureServer } from './fixtures.js'

const PAGE = `<!doctype html><title>Click changes</title><main id="app">
<button id="save">Save</button><button id="none">None</button><button id="ask">Ask</button><button id="slow">Slow</button><a id="next" href="/next">Next</a>
<a id="far" href="FAR">Far</a>
<div id="card">Plain card</div><div id="wrap"><p>Wrapped text</p><button>Inner</button></div><div id="quiet">No listener</div>
<div id="host"></div><p id="out"></p></main><script>
save.onclick = () => setTimeout(() => { out.innerHTML = 'Saved it <button id="undo" onclick="out.textContent=\\'Undone\\'">Undo</button>' }, 60)
ask.onclick = () => alert('Sure?')
slow.onclick = async () => { out.textContent = await (await fetch('/slow')).text() }
card.addEventListener('click', () => { out.textContent = 'Card opened' })
wrap.addEventListener('click', () => {})
app.addEventListener('click', () => {})
host.attachShadow({ mode: 'open' }).innerHTML = '<div id="deep">Shadow card</div>'
host.shadowRoot.getElementById('deep').addEventListener('click', () => { out.textContent = 'Shadow opened' })
</script>`

test('snapshots list what only scripts make clickable, and a click reports what changed', async ({ capabilities, electronApp }) => {
  // Playwright would answer the page's dialogs itself; the agent answers them here.
  electronApp.context().pages().forEach(page => page.on('dialog', () => undefined))
  electronApp.context().on('page', page => page.on('dialog', () => undefined))
  const far = createServer((_request, response) => response.setHeader('content-type', 'text/html').end('<!doctype html><title>Far</title>'))
  await new Promise<void>(resolve => far.listen(0, '127.0.0.1', resolve))
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html')
    if (request.url === '/slow') setTimeout(() => response.end('Slow answer'), 700)
    else response.end(request.url === '/' ? PAGE.replace('FAR', `http://localhost:${(far.address() as AddressInfo).port}/`) : '<!doctype html><title>Next</title>')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return text(result)
  }
  const click = async (args: Record<string, unknown>) =>
    (JSON.parse(await call('browser_click', { reportChanges: true, ...args })) as { changesAfterClick: PageChangesAfterAction }).changesAfterClick
  const refOf = (from: string, control: string): string => {
    const ref = new RegExp(`\\[(e[\\d.e]+)\\] ${control}`).exec(from)?.[1]
    expect(ref, `${control} in ${from}`).toBeTruthy()
    return ref!
  }
  try {
    await call('browser_navigate', { url })
    await call('browser_wait', { selector: '#none', state: 'visible' })
    const snapshot = await call('browser_snapshot')
    expect(snapshot).toContain('clickable "Plain card"')
    expect(snapshot).toContain('clickable "Shadow card"')
    // Neither the container of another control nor the whole app is something to press.
    expect(snapshot.match(/\] clickable/g)).toHaveLength(2)

    const saved = await click({ selector: '#save' })
    expect(saved).toMatchObject({ status: 'changed' })
    expect(JSON.stringify(saved)).toContain('Saved it')
    expect(JSON.stringify(await click({ ref: refOf(JSON.stringify(saved).replaceAll('\\"', '"'), 'button "Undo"'), native: true }))).toContain('Undone')
    expect(await click({ selector: '#none' })).toEqual({ status: 'unchanged', changes: [] })
    // The refs of the agent's own snapshot still work after the reports.
    expect(JSON.stringify(await click({ ref: refOf(snapshot, 'clickable "Plain card"') }))).toContain('Card opened')
    expect(JSON.stringify(await click({ ref: refOf(snapshot, 'clickable "Shadow card"') }))).toContain('Shadow opened')
    expect(JSON.stringify(await click({ selector: '#slow', waitForRequestsMs: 5_000 }))).toContain('Slow answer')

    expect(await click({ selector: '#ask', dialogAction: 'accept' })).toMatchObject({ status: 'unchanged' })
    expect(await click({ selector: '#ask', native: true })).toEqual({ status: 'dialog' })
    await call('browser_dialog', { action: 'accept' })
    expect(await click({ selector: '#next', native: true })).toEqual({ status: 'new-page' })
    await call('browser_navigate', { url })
    await call('browser_wait', { selector: '#none', state: 'visible' })
    expect(await click({ selector: '#far' })).toEqual({ status: 'new-page' })
  } finally {
    await closeFixtureServer(server)
    await closeFixtureServer(far)
  }
})
