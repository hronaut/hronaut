import { beforeEach, describe, expect, it, vi } from 'vitest'

const observer = { outcome: vi.fn(async () => undefined), cancelPending: vi.fn(async () => true), cancelOnAbort: vi.fn(async () => undefined), stop: vi.fn() }
vi.mock('../src/main/browser/webmcp/webmcp-cdp.js', () => ({
  listWebMcpCdpTools: async () => undefined,
  observeWebMcpCalls: async () => observer
}))
vi.mock('../src/main/browser/page-snapshots/page-snapshots.js', () => ({
  snapshotDetails: async () => ({ formatVersion: 1, text: '' })
}))
import { callWebMcpTool, listWebMcpTools } from '../src/main/browser/webmcp/webmcp.js'

function pageWith(url: string) {
  const tools = [{ annotations: { consequentialHint: true }, name: 'buy' }, { name: 'search' }]
  const answers: unknown[] = [{ supported: true, descriptorJson: JSON.stringify(tools) }]
  const executeJavaScript = vi.fn(async () => answers.shift() ?? { supported: true, status: 'TOOL_RETURNED', result: { value: 'ok' } })
  const tab = { id: 'tab-1', url, navigationGeneration: 3, webContents: { executeJavaScript, isDestroyed: () => false } }
  const browser = { tabs: new Map([['tab-1', tab]]), activeTabId: 'tab-1', webMcpDescriptorCache: new Map() }
  return { browser: browser as never, executeJavaScript, origin: new URL(url).origin }
}

async function call(url: string, toolName: string, extra: { approvedByPerson?: boolean; signal?: AbortSignal } = {}) {
  const page = pageWith(url)
  const listed = await listWebMcpTools(page.browser, 'tab-1')
  const result = await callWebMcpTool(page.browser, {
    tabId: 'tab-1', expectedOrigin: page.origin, navigationGeneration: 3, descriptorDigest: listed.descriptorDigest!, toolName, arguments: {}, ...extra
  })
  return { result, dispatched: page.executeJavaScript.mock.calls.length > 1 }
}

describe('calls of WebMCP tools a website marks consequential', () => {
  beforeEach(() => { vi.clearAllMocks() })

  it('waits for the person before a website\'s consequential tool runs', async () => {
    const asked = await call('https://shop.test/cart', 'buy')
    expect(asked).toMatchObject({ dispatched: false, result: { status: 'PERSON_APPROVAL_REQUIRED', dispatch: 'not-dispatched', retrySafe: true } })
    expect(asked.result.reason).toContain('browser_human_waiting')
    expect(await call('https://shop.test/cart', 'buy', { approvedByPerson: true })).toMatchObject({ dispatched: true, result: { status: 'TOOL_RETURNED' } })
  })

  it('runs other tools, and any tool of a page on this computer, without asking', async () => {
    expect(await call('https://shop.test/cart', 'search')).toMatchObject({ dispatched: true, result: { status: 'TOOL_RETURNED' } })
    expect(await call('http://localhost:5173/', 'buy')).toMatchObject({ dispatched: true, result: { status: 'TOOL_RETURNED' } })
    expect(await call('http://localhost.shop.test/', 'buy')).toMatchObject({ dispatched: false })
  })

  it('sends nothing for a call cancelled before it started, and hands the signal over for a running one', async () => {
    const cancelled = new AbortController()
    cancelled.abort()
    expect(await call('https://shop.test/', 'search', { signal: cancelled.signal })).toMatchObject({ dispatched: false, result: { status: 'CANCELLED', retrySafe: true } })
    const live = new AbortController()
    await call('https://shop.test/', 'search', { signal: live.signal })
    expect(observer.cancelOnAbort).toHaveBeenCalledWith('search', live.signal)
    expect(observer.stop).toHaveBeenCalled()
  })
})
