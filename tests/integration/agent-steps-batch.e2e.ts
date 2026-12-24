import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'

test('browser_steps runs several steps in one call and stops at the first that fails', async ({ capabilities }) => {
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown>): Promise<CallToolResult> =>
    await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
  const evaluate = async (script: string): Promise<unknown> => {
    const result = await call('browser_evaluate', { script: `JSON.stringify(${script})` })
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result))
  }
  await evaluate(`(() => {
    document.body.innerHTML = '<input id="name"><select id="size"><option value="s">Small</option><option value="l">Large</option></select>'
      + '<button id="add" onclick="document.body.dataset.added = String(Number(document.body.dataset.added || 0) + 1)">Add</button>'
      + '<input id="search">'
    document.querySelector('#search').addEventListener('keydown', (event) => { if (event.key === 'Enter') document.body.dataset.searched = event.target.value })
    return true
  })()`)

  const done = await call('browser_steps', {
    steps: [
      { action: 'type', selector: '#name', text: 'Ada' },
      { action: 'select', selector: '#size', value: 'l' },
      { action: 'click', selector: '#add' },
      { action: 'click', selector: '#add' },
      { action: 'wait', ms: 50 },
      { action: 'type', selector: '#search', text: 'shoes' },
      { action: 'press', key: 'Enter' }
    ]
  })
  expect(done.isError, text(done)).not.toBe(true)
  const report = JSON.parse(text(done)) as { completed: number; steps: Array<{ step: number; action: string }> }
  expect(report.completed).toBe(7)
  expect(report.steps.map(({ action }) => action)).toEqual(['type', 'select', 'click', 'click', 'wait', 'type', 'press'])
  expect(await evaluate(`({
    name: document.querySelector('#name').value,
    size: document.querySelector('#size').value,
    added: document.body.dataset.added,
    searched: document.body.dataset.searched
  })`)).toEqual({ name: 'Ada', size: 'l', added: '2', searched: 'shoes' })

  // The second step fails: the first stays done, and the rest never run.
  const failed = await call('browser_steps', {
    steps: [
      { action: 'click', selector: '#add' },
      { action: 'click', selector: '#missing' },
      { action: 'click', selector: '#add' }
    ]
  })
  expect(failed.isError).toBe(true)
  expect(text(failed)).toContain('Step 2 (click) failed')
  expect(failed.structuredContent).toMatchObject({ completed: 1, failedStep: 2 })
  expect(await evaluate('document.body.dataset.added')).toBe('3')

  // A key that pastes is refused before anything runs.
  const paste = await call('browser_steps', { steps: [{ action: 'click', selector: '#add' }, { action: 'press', key: 'Control+V' }] })
  expect(paste.isError).toBe(true)
  expect(await evaluate('document.body.dataset.added')).toBe('3')
})

test('browser_steps fills a form, hovers and waits for what a step brings, also over a navigation', async ({ capabilities }) => {
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown>): Promise<CallToolResult> =>
    await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
  const evaluate = async (script: string): Promise<unknown> => {
    const result = await call('browser_evaluate', { script: `JSON.stringify(${script})` })
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result))
  }
  await evaluate(`(() => {
    document.body.innerHTML = '<input id="name"><input id="agree" type="checkbox"><button id="menu">Menu</button><button id="save" onclick="document.cookie = &quot;clicked=1&quot;">Save</button>'
    document.querySelector('#menu').addEventListener('mouseover', () => { document.body.dataset.hovered = 'yes' })
    document.querySelector('#save').addEventListener('click', () => setTimeout(() => {
      document.body.insertAdjacentHTML('beforeend', '<p>Saved</p><button id="next" onclick="location.href = location.pathname + &quot;?next=1&quot;">Next</button>')
    }, 400))
    return true
  })()`)

  const started = Date.now()
  const done = await call('browser_steps', {
    steps: [
      { action: 'fill_form', fields: [{ selector: '#name', value: 'Ada' }, { selector: '#agree', value: true }] },
      { action: 'hover', selector: '#menu' },
      { action: 'click', selector: '#save' },
      { action: 'wait', text: ['Failed', 'Saved'] },
      { action: 'wait', selector: '#next' }
    ]
  })
  expect(done.isError, text(done)).not.toBe(true)
  expect(Date.now() - started).toBeLessThan(5_000)
  expect(text(done)).toContain('Found text: Saved')
  expect(await evaluate(`({
    name: document.querySelector('#name').value, agree: document.querySelector('#agree').checked, hovered: document.body.dataset.hovered
  })`)).toEqual({ name: 'Ada', agree: true, hovered: 'yes' })

  const navigated = await call('browser_steps', {
    steps: [
      { action: 'click', selector: '#next' },
      { action: 'wait', urlPattern: '*next=1' },
      { action: 'wait' },
      { action: 'wait', selector: 'body' },
      { action: 'wait', selector: '#next', state: 'detached' }
    ]
  })
  expect(navigated.isError, text(navigated)).not.toBe(true)

  // What never comes stops the call at its step, after the time given.
  const late = await call('browser_steps', { steps: [{ action: 'wait', text: 'Never', timeoutMs: 300 }, { action: 'click', selector: 'body' }] })
  expect(late.structuredContent).toMatchObject({ completed: 0, failedStep: 1, detail: 'Step 1 (wait) failed: Timed out waiting for text: Never' })

  const both = await call('browser_steps', { steps: [{ action: 'wait', ms: 10, text: 'Saved' }] })
  expect(both.isError).toBe(true)
  expect(text(both)).toContain('Choose either ms or a condition')
})

test('browser_steps goes on after a wait on the page a step opened, but not on another website', async ({ capabilities }) => {
  const { client, tabId, address } = capabilities
  const call = async (name: string, args: Record<string, unknown>): Promise<CallToolResult> =>
    await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
  for (let round = 0; round < 8; round++) {
    await call('browser_evaluate', { script: `document.body.innerHTML = '<button id="go">Go</button>';
      document.querySelector('#go').onclick = () => { location.href = location.pathname + '?round=${round}' }; true` })
    const result = await call('browser_steps', { steps: [{ action: 'click', selector: '#go' }, { action: 'wait', selector: '#go', state: 'detached' }, { action: 'hover', selector: 'body' }] })
    expect(result.isError, text(result)).not.toBe(true)
  }
  const leaveFor = async (url: string): Promise<CallToolResult> => {
    await call('browser_evaluate', { script: `document.body.innerHTML = '<button id="go">Go</button>';
      document.querySelector('#go').onclick = () => { location.href = ${JSON.stringify(url)} }; true` })
    return call('browser_steps', { steps: [
      { action: 'click', selector: '#go' }, { action: 'wait', selector: '#go', state: 'detached' }, { action: 'click', selector: 'body' }
    ] })
  }
  const elsewhere = await leaveFor(`http://localhost:${address.port}/`)
  expect(elsewhere.structuredContent).toMatchObject({ completed: 2, failedStep: 3 })
  expect(text(elsewhere)).toContain('another website')
})
