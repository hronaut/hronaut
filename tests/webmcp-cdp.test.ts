import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
vi.mock('../src/main/browser/debugger-lease/debugger-lease.js', () => ({
  withDebugger: async (_browser: unknown, _contents: unknown, operation: () => Promise<unknown>) => operation()
}))
import { listWebMcpCdpTools, observeWebMcpCalls } from '../src/main/browser/webmcp/webmcp-cdp.js'

function fixture(onCommand: (method: string, params: Record<string, unknown> | undefined, emit: (method: string, params: unknown) => void) => unknown = () => ({})) {
  const sent: { method: string; params?: Record<string, unknown> }[] = []
  const debuggerEvents = Object.assign(new EventEmitter(), {
    sendCommand: vi.fn(async (method: string, params?: Record<string, unknown>) => {
      sent.push({ method, params })
      return onCommand(method, params, emit)
    })
  })
  const emit = (method: string, params: unknown) => { debuggerEvents.emit('message', {}, method, params) }
  const tab = { webContents: { debugger: debuggerEvents, isDestroyed: () => false } }
  return { sent, emit, tab: tab as never, debuggerEvents }
}

describe('WebMCP through Chromium protocol', () => {
  it('lists which tools are forms and where scripts registered the others, from a fresh enable', async () => {
    const f = fixture((method, _params, emit) => {
      if (method === 'WebMCP.enable') {
        emit('WebMCP.toolsAdded', { tools: [
          { name: 'add', frameId: 'F', stackTrace: { callFrames: [{ url: 'https://shop.test/app.js?token=abc', lineNumber: 4, columnNumber: 22 }] } },
          { name: 'search_flights', frameId: 'F', backendNodeId: 5, annotations: { autosubmit: true } }
        ] })
      }
      return {}
    })
    const tools = await listWebMcpCdpTools({} as never, f.tab)
    expect(f.sent.map(command => command.method)).toEqual(['WebMCP.disable', 'WebMCP.enable'])
    expect(tools).toEqual([
      { name: 'add', frameId: 'F', declarative: false, registeredAt: 'https://shop.test/app.js:5:23' },
      { name: 'search_flights', frameId: 'F', declarative: true, autosubmit: true }
    ])
    expect(f.debuggerEvents.listenerCount('message')).toBe(0)
  })

  it('lists nothing when the domain is unavailable', async () => {
    const f = fixture((method) => { if (method === 'WebMCP.enable') throw new Error("'WebMCP.enable' wasn't found") })
    expect(await listWebMcpCdpTools({} as never, f.tab)).toBeUndefined()
  })

  it('gives the error a tool threw, with its stack as script positions only', async () => {
    const f = fixture()
    const observer = (await observeWebMcpCalls({} as never, f.tab))!
    f.emit('WebMCP.toolInvoked', { invocationId: 'I1', toolName: 'boom', frameId: 'F', input: '{}' })
    f.emit('WebMCP.toolResponded', {
      invocationId: 'I1', status: 'Error', errorText: '',
      exception: { description: 'Error: kaboom detail\n    at execute (https://shop.test/app.js?x=1:6:100)\n    at https://shop.test/lib.js:1:2' }
    })
    expect(await observer.outcome('boom', 'F')).toEqual({
      invocationId: 'I1', status: 'Error', error: 'Error: kaboom detail',
      errorStack: ['execute https://shop.test/app.js:6:100', 'https://shop.test/lib.js:1:2']
    })
    observer.stop()
    expect(f.debuggerEvents.listenerCount('message')).toBe(0)
  })

  it('waits briefly for an outcome that trails the page answer, and gives none for another frame', async () => {
    const f = fixture()
    const observer = (await observeWebMcpCalls({} as never, f.tab))!
    const pending = observer.outcome('add', 'F')
    f.emit('WebMCP.toolInvoked', { invocationId: 'I2', toolName: 'add', frameId: 'F' })
    f.emit('WebMCP.toolResponded', { invocationId: 'I2', status: 'Completed', output: { sum: 3 } })
    expect(await pending).toMatchObject({ invocationId: 'I2', status: 'Completed' })
    expect(await observer.outcome('add', 'OTHER')).toBeUndefined()
    observer.stop()
  })

  it('asks Chromium to cancel the pending call of a tool past its deadline', async () => {
    const f = fixture()
    const observer = (await observeWebMcpCalls({} as never, f.tab))!
    expect(await observer.cancelPending('slow')).toBe(false)
    f.emit('WebMCP.toolInvoked', { invocationId: 'I3', toolName: 'slow', frameId: 'F' })
    expect(await observer.cancelPending('slow')).toBe(true)
    expect(f.sent.at(-1)).toEqual({ method: 'WebMCP.cancelInvocation', params: { invocationId: 'I3' } })
    observer.stop()
  })

  it('cancels a call when the agent aborts, also when the page starts the tool only after that', async () => {
    const f = fixture()
    const observer = (await observeWebMcpCalls({} as never, f.tab))!
    const cancelled = (): unknown[] => f.sent.filter(command => command.method === 'WebMCP.cancelInvocation').map(command => command.params?.invocationId)
    const running = new AbortController()
    const asked = observer.cancelOnAbort('slow', running.signal)
    f.emit('WebMCP.toolInvoked', { invocationId: 'I4', toolName: 'slow', frameId: 'F' })
    expect(cancelled()).toEqual([])
    running.abort()
    await asked
    expect(cancelled()).toEqual(['I4'])

    const early = new AbortController()
    early.abort()
    const late = observer.cancelOnAbort('later', early.signal)
    expect(cancelled()).toEqual(['I4'])
    f.emit('WebMCP.toolInvoked', { invocationId: 'I5', toolName: 'later', frameId: 'F' })
    await late
    expect(cancelled()).toEqual(['I4', 'I5'])
    observer.stop()
  })

  it('leaves a call alone that ended, or whose observer stopped, before the agent aborted', async () => {
    const f = fixture()
    const observer = (await observeWebMcpCalls({} as never, f.tab))!
    const controller = new AbortController()
    void observer.cancelOnAbort('done', controller.signal)
    f.emit('WebMCP.toolInvoked', { invocationId: 'I6', toolName: 'done', frameId: 'F' })
    f.emit('WebMCP.toolResponded', { invocationId: 'I6', status: 'Completed', output: 1 })
    observer.stop()
    controller.abort()
    await Promise.resolve()
    expect(f.sent.some(command => command.method === 'WebMCP.cancelInvocation')).toBe(false)
  })
})
