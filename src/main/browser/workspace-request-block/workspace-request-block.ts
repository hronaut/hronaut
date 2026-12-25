import type { Session } from 'electron'
import { workspaceRequestOrigin, workspaceRulesMatch } from '../workspace-navigation-policy.js'
import { uuidV7 } from '../../uuid-v7.js'
import { publishChange } from '../browser-state/browser-state.js'
import type { Browser } from '../browser.js'
import { perBrowser } from '../per-browser.js'
import { isSiteDataPage } from '../workspace-copy/site-data-page.js'
import { connectionAllowlist, withConnectionAllowlist } from './connection-allowlist.js'

/** The limits of a workspace's audit, which it shares with the navigations Site access denied: see workspace-navigation.ts. */
const MAX_WORKSPACE_NAVIGATION_AUDIT_ENTRIES = 50
const MAX_WORKSPACE_NAVIGATION_AUDIT_ORIGIN_LENGTH = 500

/** The Site access each workspace session is blocked by, as text, so applying the same one again changes nothing. */
const applied = perBrowser(() => new WeakMap<Session, string>())

/**
 * Blocks or frees the network requests of a workspace's pages, frames and workers as its Site access says. A session
 * belongs to one workspace, so a service worker's request, which names no tab, is judged by the right list.
 *
 * Every HTTP and WebSocket request, and each address a redirect goes on to, is cancelled before it is sent unless its
 * website is listed. Chromium reports neither WebRTC nor WebTransport here, so each document also gets a
 * Connection-Allowlist header, by which Chromium itself refuses both. Listeners that hold requests make them wait for
 * Hronaut's main process, so a workspace that does not block requests has none.
 */
export function applyWorkspaceRequestBlock(browser: Browser, workspaceId: string, browserSession: Session): void {
  const policy = browser.mcpTabGroups.get(workspaceId)?.navigationPolicy
  if (!policy) return
  const wanted = policy.mode === 'restricted' && policy.requests ? [...policy.rules, ...policy.requests] : undefined
  const sessions = applied(browser)
  const key = wanted && JSON.stringify(wanted)
  if (sessions.get(browserSession) === key) return
  const { webRequest } = browserSession
  if (!wanted || !key) {
    sessions.delete(browserSession)
    webRequest.onBeforeRequest(null)
    webRequest.onHeadersReceived(null)
    return
  }
  sessions.set(browserSession, key)
  webRequest.onBeforeRequest((details, callback) => {
    const origin = workspaceRequestOrigin(details.url)
    const cancel = origin !== undefined && !workspaceRulesMatch(wanted, origin) && !isSiteDataPage(details.webContentsId)
    callback({ cancel })
    // Site access has already recorded a page's own navigation.
    if (cancel && details.resourceType !== 'mainFrame') recordWorkspaceRequestBlocked(browser, workspaceId, origin)
  })
  const allowlist = connectionAllowlist(wanted)
  webRequest.onHeadersReceived({ urls: ['<all_urls>'], types: ['mainFrame', 'subFrame'] }, (details, callback) => {
    callback({ responseHeaders: withConnectionAllowlist(details.responseHeaders, allowlist) })
  })
}

/**
 * Adds a blocked request to the workspace's audit, once for each website however often its pages ask for it. A page can
 * ask for any number of made-up websites, so in a full audit a request only replaces the oldest one, never a navigation.
 */
export function recordWorkspaceRequestBlocked(browser: Browser, groupId: string, targetOrigin: string): void {
  const audit = browser.mcpTabGroups.get(groupId)?.navigationAudit
  if (!audit || targetOrigin.length > MAX_WORKSPACE_NAVIGATION_AUDIT_ORIGIN_LENGTH) return
  if (audit.some((entry) => entry.source === 'request' && entry.targetOrigin === targetOrigin)) return
  if (audit.length >= MAX_WORKSPACE_NAVIGATION_AUDIT_ENTRIES) {
    const oldest = audit.findIndex((entry) => entry.source === 'request')
    if (oldest === -1) return
    audit.splice(oldest, 1)
  }
  audit.push({ id: uuidV7(), timestamp: new Date().toISOString(), targetOrigin, reason: 'no-match', source: 'request' })
  publishChange(browser)
}
