import type { Session } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import type { BrowserWorkspaceNavigationAuditEntry, BrowserWorkspaceNavigationPolicy } from '../src/shared/types.js'
import type { Browser } from '../src/main/browser/browser.js'
import { normalizeWorkspaceNavigationPolicy } from '../src/main/browser/workspace-navigation-policy.js'
import { connectionAllowlist, withConnectionAllowlist } from '../src/main/browser/workspace-request-block/connection-allowlist.js'
import { applyWorkspaceRequestBlock, recordWorkspaceRequestBlocked } from '../src/main/browser/workspace-request-block/workspace-request-block.js'

vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  publishChange: (browser: { changed: () => void }) => browser.changed()
}))

type Listener = ((details: Record<string, unknown>, callback: (response: Record<string, unknown>) => void) => void) | null

function workspace(policy: BrowserWorkspaceNavigationPolicy) {
  const group = { navigationPolicy: normalizeWorkspaceNavigationPolicy(policy), navigationAudit: [] as BrowserWorkspaceNavigationAuditEntry[] }
  const changed = vi.fn()
  const browser = { mcpTabGroups: new Map([['w', group]]), changed } as unknown as Browser
  const listeners: { request: Listener; headers: Listener } = { request: null, headers: null }
  const onBeforeRequest = vi.fn((listener: Listener) => { listeners.request = listener })
  const onHeadersReceived = vi.fn((first: unknown, second?: Listener) => { listeners.headers = first === null ? null : second! })
  const session = { webRequest: { onBeforeRequest, onHeadersReceived } } as unknown as Session
  const apply = (): void => applyWorkspaceRequestBlock(browser, 'w', session)
  const cancels = (url: string, resourceType = 'xhr'): boolean => {
    let canceled: unknown
    listeners.request!({ url, resourceType }, (response) => { canceled = response.cancel })
    return canceled as boolean
  }
  return { group, browser, changed, listeners, onBeforeRequest, apply, cancels }
}

const LISTED: BrowserWorkspaceNavigationPolicy = {
  mode: 'restricted', rules: ['https://app.example', 'http://localhost:*'], requests: ['*.cdn.example', 'https://api.example:8443']
}

describe('request blocking of a workspace', () => {
  it.each([
    ['https://app.example/a?b', false],
    ['wss://app.example/socket', false],
    ['ws://localhost:3000/hmr', false],
    ['https://img.cdn.example/x.png', false],
    ['wss://api.example:8443/live', false],
    ['blob:https://app.example/1', false],
    ['data:text/plain,1', false],
    ['http://app.example/', true],
    ['https://api.example/', true],
    ['https://cdn.example.evil.test/', true],
    ['wss://other.example/socket', true]
  ])('decides on %s: cancelled %s', (url, canceled) => {
    const { apply, cancels } = workspace(LISTED)
    apply()
    expect(cancels(url)).toBe(canceled)
  })

  it('holds no request of a workspace that does not block them, and lets go when turned off', () => {
    const { apply, group, listeners, onBeforeRequest } = workspace({ mode: 'restricted', rules: ['https://app.example'] })
    apply()
    expect(onBeforeRequest).not.toHaveBeenCalled()
    group.navigationPolicy = normalizeWorkspaceNavigationPolicy(LISTED)
    apply()
    apply()
    expect(onBeforeRequest).toHaveBeenCalledOnce()
    group.navigationPolicy = { mode: 'unrestricted', rules: [] }
    apply()
    expect(listeners).toEqual({ request: null, headers: null })
  })

  it('records each blocked website once, and leaves navigations to Site access', () => {
    const { apply, cancels, group, changed } = workspace(LISTED)
    apply()
    cancels('https://ads.example/1')
    cancels('wss://ads.example/2')
    cancels('https://elsewhere.example/', 'mainFrame')
    expect(group.navigationAudit).toMatchObject([{ targetOrigin: 'https://ads.example', reason: 'no-match', source: 'request' }])
    expect(changed).toHaveBeenCalledOnce()
  })

  it('never drops a recorded navigation for a request', () => {
    const { browser, group } = workspace(LISTED)
    const navigation = { id: 'n', timestamp: '', targetOrigin: 'https://n.example', reason: 'no-match' as const, source: 'page' as const }
    group.navigationAudit.push(navigation)
    for (let index = 0; index < 80; index += 1) recordWorkspaceRequestBlocked(browser, 'w', `https://r${index}.example`)
    expect(group.navigationAudit).toHaveLength(50)
    expect(group.navigationAudit[0]).toBe(navigation)
    expect(group.navigationAudit.at(-1)?.targetOrigin).toBe('https://r79.example')
  })
})

describe('the Connection-Allowlist header', () => {
  it('covers pages and WebSockets of each kind of rule and refuses WebRTC', () => {
    expect(connectionAllowlist(['https://app.example', 'http://localhost:*', '*.cdn.example'])).toBe(
      '("https://app.example/*" "wss://app.example/*" "http://localhost:*/*" "ws://localhost:*/*" "*://*.cdn.example:*/*");redirects=allow;webrtc=block'
    )
  })

  it('stays beside the one a website sends', () => {
    expect(withConnectionAllowlist({ 'connection-allowlist': ['(response-origin)'], a: ['b'] }, 'X'))
      .toEqual({ 'connection-allowlist': ['(response-origin)', 'X'], a: ['b'] })
    expect(withConnectionAllowlist(undefined, 'X')).toEqual({ 'Connection-Allowlist': ['X'] })
  })
})
