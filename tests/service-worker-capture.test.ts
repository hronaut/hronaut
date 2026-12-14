import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { WebContents } from 'electron'
vi.mock('../src/main/browser/browser-state/browser-state.js', () => ({ publishChange: vi.fn() }))
vi.mock('../src/main/browser/website-dialogs/website-dialogs.js', () => ({
  closeWebsiteDialogBox: vi.fn(), dismissWebsiteDialogForTrustedChrome: vi.fn(), ensureDialogMonitoring: vi.fn()
}))
import { attachDebuggerEvents } from '../src/main/browser/tab-events/debugger-events.js'
import { cdpRequestTarget, startServiceWorkerCapture } from '../src/main/browser/service-worker-capture/service-worker-capture.js'
import { consoleMessages } from '../src/main/browser/console-messages/console-messages.js'

function fixture() {
  const sent: { method: string; params?: unknown; sessionId?: string }[] = []
  const debuggerEvents = Object.assign(new EventEmitter(), {
    isAttached: () => true,
    sendCommand: vi.fn(async (method: string, params?: unknown, sessionId?: string) => { sent.push({ method, params, sessionId }); return {} })
  })
  const webContents = Object.assign(new EventEmitter(), { id: 7, debugger: debuggerEvents, isDestroyed: () => false }) as unknown as WebContents
  const tab = {
    id: 'tab-1',
    url: 'https://app.test/',
    observationGeneration: 1,
    consoleMessages: [],
    pendingRuntimeConsoleMessages: [],
    networkRequests: [],
    networkCaptureSequence: 0
  } as Record<string, unknown>
  const notify = vi.fn()
  const browser = { browserContentOccluded: false, networkWaitController: { notify }, defaultExecutionContexts: new Map() }
  attachDebuggerEvents(browser as never, tab as never, webContents)
  const emit = (method: string, params: unknown, sessionId?: string) => debuggerEvents.emit('message', {}, method, params, sessionId)
  return { sent, tab, browser, notify, emit, webContents }
}

describe('service worker capture', () => {
  it('attaches only the page service workers to the page debugger session', async () => {
    const f = fixture()
    await startServiceWorkerCapture(f.webContents)
    expect(f.sent).toEqual([{
      method: 'Target.setAutoAttach',
      params: { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'service_worker' }] },
      sessionId: undefined
    }])
  })

  it('records the requests a service worker makes itself, marked as its own, and reads their body through its session', async () => {
    const f = fixture()
    f.emit('Target.attachedToTarget', { sessionId: 'S1', targetInfo: { type: 'service_worker', url: 'https://app.test/sw.js' } })
    await new Promise(resolve => setImmediate(resolve))
    // Network and console are enabled in the worker's own session.
    expect(f.sent.filter(command => command.sessionId === 'S1').map(command => command.method)).toEqual(['Network.enable', 'Runtime.enable'])
    f.emit('Network.requestWillBeSent', {
      requestId: '42.1', timestamp: 1, wallTime: 1_700_000_000, type: 'Fetch',
      request: { url: 'https://app.test/data', method: 'GET', headers: {} }
    }, 'S1')
    const requests = f.tab.networkRequests as { url: string; cdpRequestId: string; serviceWorkerInitiated?: boolean }[]
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ url: 'https://app.test/data', serviceWorkerInitiated: true })
    expect(cdpRequestTarget(requests[0]!.cdpRequestId)).toEqual({ sessionId: 'S1', requestId: '42.1' })
    expect(cdpRequestTarget('42.1')).toEqual({ requestId: '42.1' })
    expect(f.notify).toHaveBeenCalled()
  })

  it('keeps a service worker console error with the page console, marked as the worker', async () => {
    const f = fixture()
    f.emit('Target.attachedToTarget', { sessionId: 'S1', targetInfo: { type: 'service_worker', url: 'https://app.test/sw.js' } })
    f.emit('Runtime.consoleAPICalled', {
      type: 'error', timestamp: Date.now(), args: [{ type: 'string', value: 'cache miss' }],
      stackTrace: { callFrames: [{ functionName: 'onFetch', url: 'https://app.test/sw.js', lineNumber: 3, columnNumber: 5, scriptId: '1' }] }
    }, 'S1')
    const messages = consoleMessages({ tabs: new Map([['tab-1', f.tab]]) } as never, 'tab-1')
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ level: 'error', message: 'cache miss', serviceWorker: true })
  })

  it('ignores messages of sessions that are not the page service workers', () => {
    const f = fixture()
    const contexts = new Map([['main', { id: 1 }]])
    ;(f.browser.defaultExecutionContexts as Map<number, unknown>).set(7, contexts)
    // A dedicated worker attached for an evaluation clears its own contexts, not the page's.
    f.emit('Target.attachedToTarget', { sessionId: 'W1', targetInfo: { type: 'worker', url: 'https://app.test/w.js' } })
    f.emit('Runtime.executionContextsCleared', {}, 'W1')
    f.emit('Network.requestWillBeSent', { requestId: '1', request: { url: 'https://app.test/x', method: 'GET' } }, 'W1')
    expect((f.browser.defaultExecutionContexts as Map<number, unknown>).get(7)).toBe(contexts)
    expect(f.tab.networkRequests).toEqual([])
  })

  it('forgets a detached worker session', () => {
    const f = fixture()
    f.emit('Target.attachedToTarget', { sessionId: 'S1', targetInfo: { type: 'service_worker', url: 'https://app.test/sw.js' } })
    f.emit('Target.detachedFromTarget', { sessionId: 'S1' })
    f.emit('Network.requestWillBeSent', { requestId: '1', request: { url: 'https://app.test/x', method: 'GET' } }, 'S1')
    expect(f.tab.networkRequests).toEqual([])
  })
})
