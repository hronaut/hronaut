import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { closeFixtureServer } from './fixtures.js'
import { expect, test as base, text } from './capability-fixtures.js'

// An editor that keeps its text apart from the page and takes typing over at beforeinput, as Lexical and Slate do.
const MODEL_EDITOR = `<div id="editor" contenteditable><p>old one</p><p>old two</p></div><script>
  window.model = ['old one', 'old two']; let all = false
  document.addEventListener('selectionchange', () => { all = getSelection().toString().includes('old one') })
  editor.addEventListener('beforeinput', event => {
    event.preventDefault()
    if (all) { model = ['']; all = false }
    if (event.inputType === 'insertText') model[model.length - 1] += event.data
    if (event.inputType === 'insertParagraph') model.push('')
    editor.innerHTML = model.map(line => '<p>' + line + '</p>').join('')
  })
</script>`
const ROWS = Array.from({ length: 2_000 }, (_, row) => `<tr><td>Order ${row}</td><td><button>Refund ${row}</button></td></tr>`).join('')

const PAGES: Record<string, string> = {
  '/menu': `<button id="menu">Menu</button><div id="list" hidden>Opened</div>
    <script>menu.addEventListener('pointerdown', () => { list.hidden = false })</script>`,
  '/covered': `<button id="under" style="position:fixed;bottom:50px;left:50px">Pay</button>
    <div id="notice" role="dialog" aria-label="Cookies" style="position:fixed;inset:auto 0 0 0;height:300px;background:#ccc"></div>
    <script>under.onclick = () => { document.title = 'paid' }</script>`,
  '/rich': '<div id="editor" contenteditable><p>one <b>bold</b></p><p>two</p></div>',
  '/model': MODEL_EDITOR,
  '/tall': `<body style="margin:0">${'<div style="height:1000px">Row</div>'.repeat(70)}`,
  '/rows': `<title>Orders</title><h1>Orders</h1><table>${ROWS}</table>`,
  '/parent': '<iframe src="http://localhost:PORT/child"></iframe><iframe id="own" src="/child"></iframe>',
  '/child': '<h2>Inside the frame</h2>',
  '/slow': '<h1>Ready content</h1><img src="/never">',
  '/later': '<p id="status"></p>'
}

const test = base.extend<{ site: string }>({
  site: async ({ capabilities: _capabilities }, use) => {
    const server = createServer((request, response) => {
      if (request.url === '/never') return
      const page = PAGES[request.url ?? '']
      response.writeHead(page === undefined ? 404 : 200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(`<!doctype html>${page ?? ''}`.replace('PORT', String((server.address() as AddressInfo).port)))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
    await closeFixtureServer(server)
  }
})

test('an agent works with ordinary pages as a person would', async ({ capabilities, site }) => {
  const { client, tabId } = capabilities
  const call = async (name: string, input: Record<string, unknown>) =>
    await client.callTool({ name, arguments: { tabId, ...input } }) as CallToolResult
  const evaluate = async (script: string) => text(await call('browser_evaluate', { script }))
  const open = async (path: string) => {
    const result = await call('browser_navigate', { url: site + path, read: 'none' })
    expect(result.isError, text(result)).toBeFalsy()
    return JSON.parse(text(result)) as { loading: boolean }
  }

  await test.step('opens a menu that opens on pointerdown', async () => {
    await open('/menu')
    expect((await call('browser_click', { selector: '#menu' })).isError).toBeFalsy()
    expect(await evaluate('list.hidden')).toBe('false')
  })

  await test.step('clicks nothing through a notice, and waits for one that goes away', async () => {
    await open('/covered')
    const refused = await call('browser_click', { selector: '#under' })
    expect(refused.isError).toBe(true)
    expect(text(refused)).toContain('div#notice role=dialog "Cookies"')
    expect(await evaluate('document.title')).not.toContain('paid')
    await evaluate('setTimeout(() => notice.remove(), 300); 1')
    expect((await call('browser_click', { selector: '#under' })).isError).toBeFalsy()
    expect(await evaluate('document.title')).toContain('paid')
  })

  await test.step('types into rich text editors without breaking them', async () => {
    await open('/rich')
    await call('browser_type', { selector: '#editor', text: 'first\nsecond' })
    expect(await evaluate('editor.innerHTML')).toContain('<p>first</p><p>second</p>')
    await open('/model')
    await call('browser_type', { selector: '#editor', text: 'first\nsecond' })
    expect(await evaluate('model.join("|")')).toContain('first|second')
  })

  await test.step('captures a very tall page in parts', async () => {
    await open('/tall')
    const first = await call('browser_screenshot', { fullPage: true })
    const image = first.content.find(item => item.type === 'image')
    expect(image?.type === 'image' && image.data.length).toBeGreaterThan(1_000)
    const { part, parts } = JSON.parse(text(first)) as { part: number; parts: number }
    expect(part).toBe(1)
    expect(parts).toBeGreaterThan(1)
    expect((await call('browser_screenshot', { fullPage: true, part: parts })).isError).toBeFalsy()
    expect((await call('browser_screenshot', { fullPage: true, part: parts + 1 })).isError).toBe(true)
  })

  await test.step('finds and clicks a control far down a long page, and audits the page', async () => {
    await open('/rows')
    const ref = /\[(e\d+)\][^\n]*Refund 1900|Refund 1900[^\n]*\[(e\d+)\]/.exec(text(await call('browser_find', { query: 'Refund 1900' })))
    expect(ref).not.toBeNull()
    expect((await call('browser_click', { ref: ref![1] ?? ref![2] })).isError).toBeFalsy()
    await evaluate(`window.longest = 0; let last = performance.now()
      setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now }, 10); window.ticks = 0
      setInterval(() => { ticks++ }, 50); 1`)
    const audit = await call('browser_accessibility_audit', {})
    expect(audit.isError, text(audit)).toBeFalsy()
    expect(JSON.parse(text(audit))).toMatchObject({ engine: { name: 'axe-core' } })
    // In one run the audit let no timer of the page run.
    expect(Number(await evaluate('ticks'))).toBeGreaterThan(5)
  })

  await test.step('reads a same-origin frame beside a frame of another site, also in a new tab', async () => {
    await open('/parent')
    expect(text(await call('browser_snapshot', { frameSelector: '#own' }))).toContain('Inside the frame')
    const state = JSON.parse(text(await call('browser_new_tab', { url: `${site}/parent`, active: true, tabId: undefined }))) as { activeTabId: string }
    expect(text(await call('browser_snapshot', { tabId: state.activeTabId, frameSelector: '#own' }))).toContain('Inside the frame')
  })

  await test.step('goes on once the document is ready, and sees a change as it comes', async () => {
    const startedAt = performance.now()
    expect((await open('/slow')).loading).toBe(true)
    expect(performance.now() - startedAt).toBeLessThan(15_000)
    await open('/later')
    await evaluate('setTimeout(() => { status.textContent = "Saved" }, 300); 1'.replace('status.', 'document.getElementById("status").'))
    expect(text(await call('browser_wait', { text: 'Saved' }))).toBe('Found text: Saved')
  })
})
