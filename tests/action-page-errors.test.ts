import { describe, expect, it } from 'vitest'
import { markPageErrors, withActionPageErrors } from '../src/main/browser/console-messages/action-page-errors.js'

type Message = Record<string, unknown>

function fixture(initial: Message[] = []) {
  const tab = { id: 'tab-1', consoleMessages: initial }
  const browser = { tabs: new Map([['tab-1', tab]]) } as never
  return { tab, browser }
}

const message = (fields: Message): Message => ({
  timestamp: new Date().toISOString(), level: 'error', message: 'boom', lineNumber: 0, sourceId: '', observationGeneration: 1,
  captureSources: new Set(['runtime']), ...fields
})

describe('page errors in an action result', () => {
  it('names the exceptions and console errors raised while the action ran, and nothing from before', () => {
    const earlier = message({ message: 'old failure', kind: 'exception' })
    const f = fixture([earlier, message({ level: 'warning', message: 'just a warning' })])
    const mark = markPageErrors(f.browser, 'tab-1')
    f.tab.consoleMessages.push(
      message({ kind: 'exception', message: 'Uncaught TypeError: x is undefined', sourceId: 'https://app.test/app.js?v=1', lineNumber: 12, columnNumber: 4 }),
      message({ level: 'info', message: 'clicked' }),
      message({ message: 'save failed', serviceWorker: true, sourceId: 'https://app.test/sw.js', lineNumber: 3 })
    )
    const result = withActionPageErrors(f.browser, { content: [{ type: 'text', text: '{}' }], structuredContent: { clicked: true } }, mark)
    expect(result.content).toHaveLength(2)
    const note = (result.content[1] as { text: string }).text
    expect(note).toContain('The page raised 2 errors while this action ran.')
    expect(note).toContain('- Uncaught TypeError: x is undefined at https://app.test/app.js:12:4')
    expect(note).toContain('- (service worker) console.error: save failed at https://app.test/sw.js:3')
    expect(note).not.toContain('old failure')
    expect(note).not.toContain('?v=1')
    expect(result.structuredContent).toMatchObject({ clicked: true, pageErrors: { total: 2 } })
  })

  it('counts an earlier error that occurred again', () => {
    const repeated = message({ message: 'tick failed', repeatCount: 2 })
    const f = fixture([repeated])
    const mark = markPageErrors(f.browser, 'tab-1')
    repeated.repeatCount = 5
    const result = withActionPageErrors(f.browser, { content: [] }, mark)
    expect((result.content[0] as { text: string }).text).toContain('tick failed (3 times)')
  })

  it('leaves a result as it was when the page raised nothing, or handled what it threw', () => {
    const f = fixture()
    const mark = markPageErrors(f.browser, 'tab-1')
    f.tab.consoleMessages.push(message({ kind: 'exception', handled: true }))
    const original = { content: [{ type: 'text' as const, text: 'ok' }] }
    expect(withActionPageErrors(f.browser, original, mark)).toBe(original)
    expect(withActionPageErrors(f.browser, original, undefined)).toBe(original)
  })

  it('names at most five errors and counts the rest', () => {
    const f = fixture()
    const mark = markPageErrors(f.browser, 'tab-1')
    for (let index = 0; index < 8; index += 1) f.tab.consoleMessages.push(message({ message: `failure ${index}` }))
    const result = withActionPageErrors(f.browser, { content: [] }, mark)
    const note = (result.content[0] as { text: string }).text
    expect(note).toContain('The page raised 8 errors while this action ran. Older ones are in browser_console.')
    expect(note).not.toContain('failure 2')
    expect(note).toContain('failure 7')
  })
})
