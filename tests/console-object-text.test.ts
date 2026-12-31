import { describe, expect, it } from 'vitest'
import { normalizeRuntimeConsolePresentation, type CdpRuntimeRemoteObject } from '../src/shared/console-exceptions.js'
import { appendConsoleMessage, retainRuntimeConsoleMessage, withPendingRuntimeConsoleMessage, type ConsoleMessagesTab } from '../src/main/browser/console-messages/console-messages.js'

const url = 'https://example.test/app.js'
const stackTrace = { callFrames: [{ functionName: 'probe', url, lineNumber: 2, columnNumber: 1 }] }
const string = (value: string): CdpRuntimeRemoteObject => ({ type: 'string', value })
const object = (properties: { name: string; type: string; value?: string }[], overflow = false): CdpRuntimeRemoteObject =>
  ({ type: 'object', description: 'Object', preview: { type: 'object', description: 'Object', overflow, properties } })
const shown = (...args: CdpRuntimeRemoteObject[]): string | undefined => normalizeRuntimeConsolePresentation({ type: 'log', args, stackTrace })?.presentation

describe('objects in console messages', () => {
  it('shows an object by the preview that came with it', () => {
    expect(shown(object([{ name: 'id', type: 'number', value: '7' }, { name: 'name', type: 'string', value: 'Ann' }, { name: 'lazy', type: 'accessor' }], true)))
      .toBe('{id: 7, name: "Ann", lazy: (...), …}')
    expect(shown(string('list'), { type: 'object', subtype: 'array', description: 'Array(2)', preview: { type: 'object', subtype: 'array', description: 'Array(2)',
      properties: [{ name: '0', type: 'number', value: '1' }, { name: '1', type: 'object', value: 'Object' }] } })).toBe('list [1, Object]')
    expect(shown(string('at %o now'), object([{ name: 'x', type: 'number', value: '1' }]))).toBe('at {x: 1} now')
  })

  it('leaves out what sensitive names hold', () => {
    expect(shown(object([{ name: 'accessToken', type: 'string', value: 'canary' }, { name: 'password', type: 'string', value: 'can ary' }])))
      .toBe('{accessToken: [REDACTED], password: [REDACTED]}')
  })

  const call = (tab: ConsoleMessagesTab, i: number): { electron: () => void; runtime: () => void } => ({
    electron: () => {
      const { message, runtimeMatched } = withPendingRuntimeConsoleMessage(tab, {
        timestamp: new Date().toISOString(), level: 'info', message: 'tick [object Object]', lineNumber: 3, sourceId: url, kind: 'console'
      })
      appendConsoleMessage(tab, message, 'electron')
      if (runtimeMatched) tab.consoleMessages.at(-1)!.captureSources.add('runtime-console')
    },
    runtime: () => {
      const formatted = normalizeRuntimeConsolePresentation({ type: 'log', args: [string('tick'), object([{ name: 'i', type: 'number', value: String(i) }])], stackTrace })!
      retainRuntimeConsoleMessage(tab, { ...formatted.match, presentation: formatted.presentation, matchTexts: formatted.matchTexts })
    }
  })

  it.each(['electron', 'runtime'] as const)('gives each of many same-worded calls its own object when %s reports them all first', (first) => {
    const tab: ConsoleMessagesTab = { observationGeneration: 0, consoleMessages: [], pendingRuntimeConsoleMessages: [], consoleSequence: 0 }
    const calls = [0, 1, 1, ...Array.from({ length: 60 }, (_, i) => i + 2)].map(i => call(tab, i))
    for (const each of calls) each[first]()
    for (const each of calls) each[first === 'electron' ? 'runtime' : 'electron']()
    expect(tab.consoleMessages.map(({ presentation }) => presentation)).toEqual(Array.from({ length: 62 }, (_, i) => `tick {i: ${i}}`))
    expect(tab.consoleMessages[1]!.repeatCount).toBe(2)
    const sequences = tab.consoleMessages.map(({ sequence }) => sequence)
    expect(sequences).toEqual([...new Set(sequences)].sort((one, other) => one - other))
    expect(tab.pendingRuntimeConsoleMessages).toEqual([])
  })
})
