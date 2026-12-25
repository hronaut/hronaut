import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'

test('submits as Enter does and selects the option a person could', async ({ capabilities }) => {
  const { client, tabId } = capabilities
  const evaluate = async (script: string): Promise<string> => {
    const result = await client.callTool({ name: 'browser_evaluate', arguments: { tabId, script } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return text(result)
  }
  await evaluate(`(() => {
    document.body.innerHTML = \`
      <input id="search">
      <form id="chat"><input id="handled"><button>Send</button></form>
      <form id="order"><input id="item"><button id="buy" name="via" value="button" disabled>Buy</button></form>
      <form id="off"><input id="blocked"><button disabled>Go</button></form>
      <input id="outside" form="order">
      <select id="plan"><option value="">Pick</option><option value="2">1</option><option value="1">2</option>
        <option value="x">Dup A</option><option value="x">Dup B</option><option value="sold" disabled>Sold out</option></select>
      <details><summary>More</summary><button id="closed">Closed</button></details>
      <div id="host"></div>\`;
    window.log = [];
    const at = id => document.getElementById(id);
    at('search').addEventListener('keyup', event => { if (event.keyCode === 13) log.push('search ' + event.target.value) });
    at('handled').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); log.push('handled') } });
    at('item').addEventListener('input', () => queueMicrotask(() => { at('buy').disabled = false }));
    at('buy').addEventListener('click', () => log.push('buy clicked'));
    document.addEventListener('submit', event => { event.preventDefault(); log.push(event.target.id + ' by ' + (event.submitter?.value ?? 'none')) });
    at('plan').addEventListener('change', event => log.push('plan ' + event.target.selectedIndex));
    const shadow = at('host').attachShadow({ mode: 'open' });
    shadow.innerHTML = '<h2>Shadow title</h2><p>Shadow words</p><slot></slot><button>Wallet <b style="text-transform:uppercase"><slot name="tag"></slot></b></button>';
    at('host').append('slotted words');
    at('host').insertAdjacentHTML('beforeend', '<i slot="tag">installed</i>');
    return true;
  })()`)
  const type = async (selector: string): Promise<{ notSubmitted?: string }> => {
    const result = await client.callTool({ name: 'browser_type', arguments: { tabId, selector, text: 'tea', submit: true } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as { notSubmitted?: string }
  }
  expect(await type('#search')).toEqual({ ok: true, tag: 'input', value: 'tea' })
  expect((await type('#handled')).notSubmitted).toContain('handled Enter itself')
  expect((await type('#blocked')).notSubmitted).toContain('disabled')
  expect((await type('#item')).notSubmitted).toBeUndefined()
  expect((await type('#outside')).notSubmitted).toBeUndefined()

  const select = (value: string): Promise<CallToolResult> =>
    client.callTool({ name: 'browser_select', arguments: { tabId, selector: '#plan', value } }) as Promise<CallToolResult>
  expect(JSON.parse(text(await select('1')))).toMatchObject({ value: '1', label: '2' })
  expect(JSON.parse(text(await select('Dup B')))).toMatchObject({ value: 'x', label: 'Dup B' })
  const sold = await select('Sold out')
  expect(sold.isError).toBe(true)
  expect(text(sold)).toContain('disabled')
  expect(JSON.parse(await evaluate('window.log'))).toEqual([
    'search tea', 'handled', 'buy clicked', 'order by button', 'buy clicked', 'order by button', 'plan 2', 'plan 4'
  ])

  const snapshot = text(await client.callTool({ name: 'browser_snapshot', arguments: { tabId } }) as CallToolResult)
  expect(snapshot).toContain('h2: Shadow title')
  // Text shows in the case the page gives it, as in a wallet's list.
  expect(snapshot).toContain('button "Wallet INSTALLED"')
  expect(snapshot).toMatch(/Shadow words\s+slotted words/)
  expect(snapshot).not.toContain('Closed')
  const waited = await client.callTool({ name: 'browser_wait', arguments: { tabId, text: 'Shadow words', timeoutMs: 3000 } }) as CallToolResult
  expect(waited.isError, text(waited)).not.toBe(true)
  const hidden = await client.callTool({ name: 'browser_wait', arguments: { tabId, selector: '#closed', state: 'hidden', timeoutMs: 3000 } }) as CallToolResult
  expect(hidden.isError, text(hidden)).not.toBe(true)
})
