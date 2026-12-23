import type { Session } from 'electron'
import { trimNetworkRequests } from '../network-recording.js'
import { restoringSessionCookies } from '../session-cookies/saved-session-cookies.js'
import type { Browser } from '../browser.js'
import { contentLoaded } from '../certificate-errors/certificate-errors.js'
import { findTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { publishChange } from '../browser-state/browser-state.js'
import { certificatesChanged } from '../certificate-errors/browser-certificate-errors.js'
import { notePageRequestFailed } from '../network-error-reload/network-error-reload.js'
import { perBrowser } from '../per-browser.js'

interface SessionCookies {
  /** The cookie listener of each browser session that open tabs use. */
  readonly listeners: Map<Session, () => void>
  /** Sessions cookies are being imported into, whose changes are published once at the end. */
  readonly importing: Set<Session>
}

export const sessionCookiesOf = perBrowser((): SessionCookies => ({ listeners: new Map(), importing: new Set() }))

const networkHookSessions = perBrowser(() => new WeakSet<Session>())

/**
 * Hooks a browser session once: its cookie changes advance the generation of
 * every tab on that session, its requests are recorded for tabs whose debugger
 * does not record them, a tab's failed page requests are passed to the page's
 * reload, and its downloads are tracked.
 */
export function installSessionHooks(browser: Browser, browserSession: Session): void {
  if (!sessionCookiesOf(browser).listeners.has(browserSession)) {
    const onCookieChanged = (): void => {
      if (browser.destroyed) return
      let changed = false
      for (const tab of browser.tabs.values()) {
        if (tab.webContents.isDestroyed() || tab.webContents.session !== browserSession) continue
        tab.browserSessionGeneration = tab.browserSessionGeneration === Number.MAX_SAFE_INTEGER
          ? 0
          : tab.browserSessionGeneration + 1
        changed = true
      }
      // Authority generations still advance immediately, but a bulk import, or saved session cookies set again,
      // publishes its final state once instead of rerendering per cookie.
      if (changed && !sessionCookiesOf(browser).importing.has(browserSession) && !restoringSessionCookies(browserSession)) publishChange(browser, false)
    }
    browserSession.cookies.on('changed', onCookieChanged)
    sessionCookiesOf(browser).listeners.set(browserSession, onCookieChanged)
  }
  if (!networkHookSessions(browser).has(browserSession)) {
    networkHookSessions(browser).add(browserSession)
    const requestTab = (details: { webContentsId?: number }): BrowserTab | undefined => {
      const tabId = details.webContentsId ? browser.webContentsToTab.get(details.webContentsId) : undefined
      return tabId ? findTab(browser, tabId) : undefined
    }
    // The record of the request's latest address. A redirect starts a record of its own, as the debugger keeps one
    // for each address a request goes to: web:<id> first, then web:<id>-1, web:<id>-2.
    const latestRecord = (tab: BrowserTab, id: number) => {
      const first = `web:${id}`
      for (let index = tab.networkRequests.length - 1; index >= 0; index -= 1) {
        const candidate = tab.networkRequests[index]!
        if (candidate.id === first || candidate.id.startsWith(`${first}-`)) return candidate
      }
      return undefined
    }
    // Requests are only watched, never held: a listener with a callback, such as onBeforeRequest, makes every request
    // of every tab wait for Hronaut's main process, which is busiest while many pages load at once. Chromium reports
    // each request as it is sent, again for each redirect, before it reports how it ended.
    browserSession.webRequest.onSendHeaders((details) => {
      // A tab whose debugger records its requests records them in more detail.
      const tab = requestTab(details)
      if (!tab || tab.networkDebuggerEnabled) return
      const latest = latestRecord(tab, details.id)
      if (latest && latest.completedAt === undefined) return
      const first = `web:${details.id}`
      const id = !latest ? first : `${first}-${latest.id === first ? 1 : Number(latest.id.slice(first.length + 1)) + 1}`
      tab.networkRequests.push({
        id,
        captureSequence: ++tab.networkCaptureSequence,
        observationGeneration: tab.observationGeneration,
        url: details.url,
        method: details.method,
        resourceType: details.resourceType,
        startedAt: new Date(details.timestamp).toISOString(),
        detailsAvailable: false
      })
      trimNetworkRequests(tab)
      browser.networkWaitController.notify(tab)
    })
    browserSession.webRequest.onBeforeRedirect((details) => {
      const tab = requestTab(details)
      const request = tab && latestRecord(tab, details.id)
      if (!tab || !request || request.completedAt !== undefined) return
      request.completedAt = new Date().toISOString()
      request.status = details.statusCode
      request.fromCache = details.fromCache
      request.responseSource = details.fromCache ? 'other-cache' : 'network'
      browser.networkWaitController.notify(tab)
    })
    browserSession.webRequest.onCompleted((details) => {
      const tab = requestTab(details)
      // What a page loads counts for whether it is private; its own document counts once it shows.
      if (tab && details.resourceType !== 'mainFrame') contentLoaded({ changed: () => certificatesChanged(browser, tab) }, tab, details.url)
      const request = tab && latestRecord(tab, details.id)
      if (!tab || !request || request.completedAt !== undefined) return
      request.completedAt = new Date().toISOString()
      request.status = details.statusCode
      request.fromCache = details.fromCache
      request.responseSource = details.fromCache ? 'other-cache' : 'network'
      browser.networkWaitController.notify(tab)
    })
    browserSession.webRequest.onErrorOccurred((details) => {
      const tab = requestTab(details)
      if (tab && details.resourceType === 'mainFrame') notePageRequestFailed(tab, details.url, details.method)
      // A request whose record was cleared, as at a navigation, stays cleared.
      const request = tab && latestRecord(tab, details.id)
      if (!tab || !request || request.completedAt !== undefined) return
      request.completedAt = new Date().toISOString()
      request.error = details.error
      browser.networkWaitController.notify(tab)
    })
  }

  browser.downloadController.attachSession(browserSession)
}
