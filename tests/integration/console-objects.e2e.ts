import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'

interface ConsoleEntry { message: string; repeatCount?: number }

test('shows what a page logs in objects, each call with its own', async ({ capabilities }) => {
  const { client, tabId } = capabilities
  const seed = await client.callTool({ name: 'browser_evaluate', arguments: { tabId, script: `(() => {
    window.getterCalls = 0;
    console.log({ id: 7, name: 'obj-only', tags: ['a', 'b'], done: false });
    console.log('obj-response', { status: 500, body: { error: 'nope' } }, [1, 'two', null]);
    console.error('obj-failed', new TypeError('obj-type'), { step: 2 });
    console.warn('obj-map', new Map([['a', 1]]), new Set([3]));
    console.info('obj-private', { token: 'private-canary', password: 'private-canary', get lazy() { window.getterCalls++; return 1 } });
    for (let i = 0; i < 3; i++) console.log('obj-same', { a: 1 });
    for (let i = 0; i < 40; i++) console.log('obj-loop', { i });
    return true;
  })()` } }) as CallToolResult
  expect(seed.isError, text(seed)).not.toBe(true)
  const read = async (): Promise<ConsoleEntry[]> => {
    const result = await client.callTool({ name: 'browser_console', arguments: { tabId } }) as CallToolResult
    return (JSON.parse(text(result)) as ConsoleEntry[]).filter(({ message }) => message.includes('obj-'))
  }
  await expect.poll(async () => (await read()).at(-1)?.message).toBe('obj-loop {i: 39}')
  const messages = await read()
  expect(messages.map(({ message }) => message)).toEqual([
    '{id: 7, name: "obj-only", tags: Array(2), done: false}',
    'obj-response {status: 500, body: Object} [1, "two", null]',
    'obj-failed TypeError: obj-type {step: 2}',
    'obj-map Map(1) {"a" => 1} Set(1) {3}',
    'obj-private {token: [REDACTED], password: [REDACTED], lazy: (...)}',
    'obj-same {a: 1}',
    ...Array.from({ length: 40 }, (_, i) => `obj-loop {i: ${i}}`)
  ])
  expect(messages.find(({ message }) => message.startsWith('obj-same'))?.repeatCount).toBe(3)
  const getters = await client.callTool({ name: 'browser_evaluate', arguments: { tabId, script: 'window.getterCalls' } }) as CallToolResult
  expect(text(getters)).toBe('0')
})
