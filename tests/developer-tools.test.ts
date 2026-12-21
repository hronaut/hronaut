// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { callDeveloperTool, listDeveloperTools } from '../src/main/browser/developer-tools/developer-tools.js'

type Listener = (event: Event & { respondWith: (group: unknown) => void }) => void
let listener: Listener | undefined

function answerDiscovery(next: Listener): void {
  listener = next
  window.addEventListener('devtoolstooldiscovery', next as EventListener)
}

afterEach(() => {
  if (listener) window.removeEventListener('devtoolstooldiscovery', listener as EventListener)
  listener = undefined
  document.body.innerHTML = ''
})

/** A browser whose one tab runs scripts in this jsdom window. */
function browserOn(url = 'http://localhost:5173/', run: (script: string) => unknown = script => window.eval(script)) {
  const tab = { id: 'tab', url, navigationGeneration: 1, webContents: { executeJavaScript: vi.fn(async (script: string) => run(script)) } }
  return { browser: { tabs: new Map([['tab', tab]]), activeTabId: 'tab' } as never, tab }
}

const tool = (name: string, execute: (input: Record<string, unknown>) => unknown, properties = {}) => ({
  name, description: `The ${name} tool`, inputSchema: { type: 'object', properties }, execute
})
const call = (toolName: string, input: Record<string, unknown> = {}, extra: { group?: string; timeoutMs?: number; signal?: AbortSignal } = {}) =>
  callDeveloperTool(browserOn().browser, { toolName, arguments: input, timeoutMs: 1_000, ...extra })

describe('developer tools a page provides', () => {
  it('lists no groups for a page without them, and the groups of one that answers at once or from a microtask', async () => {
    expect(await listDeveloperTools(browserOn().browser)).toEqual({ tabId: 'tab', groups: [] })
    answerDiscovery((event) => {
      void Promise.resolve().then(() => { event.respondWith({ name: 'react', description: 'React tools', tools: [tool('tree', () => 1)] }) })
    })
    expect(await listDeveloperTools(browserOn().browser)).toEqual({
      tabId: 'tab',
      groups: [{ name: 'react', description: 'React tools', tools: [{ name: 'tree', description: 'The tree tool', inputSchema: { type: 'object', properties: {} } }] }]
    })
  })

  it('leaves out invalid groups with a reason, tools past the limits, and oversized schemas', async () => {
    answerDiscovery((event) => {
      event.respondWith({ name: 'broken', tools: [{ name: 'x' }] })
      event.respondWith({ tools: [] })
      event.respondWith({ name: 'many', tools: Array.from({ length: 80 }, (_, index) => tool(`t${index}`, () => 1, index === 0 ? { big: { description: 'x'.repeat(20_000) } } : {})) })
    })
    const listed = await listDeveloperTools(browserOn().browser)
    expect(listed.problems).toHaveLength(2)
    expect(listed.truncated).toBe(true)
    expect(listed.groups[0]!.tools).toHaveLength(64)
    expect(listed.groups[0]!.tools[0]).toEqual({ name: 't0', description: 'The t0 tool', inputSchemaOmitted: true })
  })

  it('calls a tool with its elements by ref and gives a readable result', async () => {
    document.body.innerHTML = '<button id="save" data-hronaut-ref="e7">Save</button>'
    const element = { element: { type: 'object', 'x-mcp-type': 'HTMLElement' } }
    answerDiscovery((event) => {
      event.respondWith({ name: 'app', tools: [
        tool('describe', ({ element }) => {
          const value: Record<string, unknown> = { tag: (element as Element).tagName, element, render() { return 1 }, big: 10n, list: [1, undefined] }
          value.self = value
          return value
        }, element),
        tool('fail', () => { throw new Error('no fiber') }),
        tool('nothing', () => undefined)
      ] })
    })
    const readable = { tag: 'BUTTON', element: { element: 'button#save', ref: 'e7' }, render: '[function]', big: '10', list: [1, null], self: '[circular]' }
    for (const named of [{ ref: 'e7' }, { uid: 'e7' }, 'e7']) {
      expect(await call('describe', { element: named })).toEqual({ status: 'TOOL_RETURNED', result: readable, dispatch: 'dispatched', retrySafe: false })
    }
    expect(await call('describe', { element: { ref: 'e8' } })).toEqual({ status: 'ELEMENT_NOT_FOUND', argument: 'element', dispatch: 'not-dispatched', retrySafe: true })
    expect(await call('fail')).toMatchObject({ status: 'TOOL_ERROR', error: 'no fiber', dispatch: 'dispatched' })
    expect(await call('nothing')).toEqual({ status: 'TOOL_RETURNED', dispatch: 'dispatched', retrySafe: false })
    expect(await call('missing')).toMatchObject({ status: 'TOOL_NOT_FOUND', dispatch: 'not-dispatched' })
  })

  it('asks for the group when several have the tool, and cuts a result to a preview', async () => {
    answerDiscovery((event) => {
      event.respondWith({ name: 'a', tools: [tool('dump', () => Array.from({ length: 900 }, () => 'x'.repeat(1_000)))] })
      event.respondWith({ name: 'b', tools: [tool('dump', () => 'b')] })
    })
    expect(await call('dump')).toMatchObject({ status: 'TOOL_AMBIGUOUS' })
    expect(await call('dump', {}, { group: 'b' })).toMatchObject({ result: 'b' })
    const cut = await call('dump', {}, { group: 'a' })
    expect(cut).toMatchObject({ status: 'TOOL_RETURNED', truncated: true, resultChars: expect.any(Number) })
    expect(cut.resultPreview).toHaveLength(100_000)
  })

  it('stops waiting at the deadline or a cancellation, whose outcome is unknown', async () => {
    answerDiscovery((event) => { event.respondWith({ name: 'a', tools: [tool('hang', () => new Promise(() => {}))] }) })
    expect(await call('hang', {}, { timeoutMs: 20 })).toEqual({ status: 'OUTCOME_UNKNOWN', reason: 'TIMEOUT', dispatch: 'possibly-dispatched', retrySafe: false })
    const agent = new AbortController()
    const running = call('hang', {}, { signal: agent.signal })
    agent.abort()
    expect(await running).toMatchObject({ status: 'OUTCOME_UNKNOWN', reason: 'CANCELLED' })
    expect(await call('hang', {}, { signal: agent.signal })).toMatchObject({ status: 'CANCELLED', dispatch: 'not-dispatched' })
  })

  it('takes only what the page function would answer, from top-level web pages', async () => {
    for (const answer of [undefined, {}, 'not json', '[]', '{"groups":"none"}', `{"groups":[],"x":"${'x'.repeat(700_000)}"}`]) {
      await expect(listDeveloperTools(browserOn(undefined, () => answer).browser)).rejects.toThrow('no valid list')
    }
    expect(await listDeveloperTools(browserOn(undefined, () => '{"groups":[],"tabId":"spoofed","extra":1}').browser)).toEqual({ tabId: 'tab', groups: [] })
    expect(await callDeveloperTool(browserOn(undefined, () => '{"status":"PWNED"}').browser, { toolName: 't', arguments: {}, timeoutMs: 100 }))
      .toEqual({ status: 'RESULT_UNREADABLE', dispatch: 'possibly-dispatched', retrySafe: false })
    await expect(listDeveloperTools(browserOn('about:blank').browser)).rejects.toThrow('HTTP(S)')
  })
})
