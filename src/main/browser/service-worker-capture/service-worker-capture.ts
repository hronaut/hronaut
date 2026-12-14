import type { WebContents } from 'electron'
import {
  normalizeRuntimeConsoleCall,
  normalizeRuntimeConsolePresentation,
  normalizeRuntimeException,
  type CdpRuntimeConsoleCall,
  type CdpRuntimeExceptionDetails
} from '../../../shared/console-exceptions.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { appendConsoleMessage } from '../console-messages/console-messages.js'
import { recordNetworkDebuggerMessage } from '../network-recording.js'

/**
 * The prefix of the request id a service worker's request is recorded under. Each worker is its own debugger session,
 * so its ids are only unique within it; the prefix names the session.
 */
const SERVICE_WORKER_REQUEST_PREFIX = 'sw:'

/** The filter that attaches the page's service workers, and only those, to its debugger session. */
export const SERVICE_WORKER_AUTO_ATTACH = {
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
  filter: [{ type: 'service_worker' }]
} as const

/** Each page's attached service worker sessions, by session id, with the worker's script address. */
const serviceWorkerSessions = new WeakMap<WebContents, Map<string, string>>()

/**
 * Attaches the page's service workers to its debugger session, so that the requests a worker makes itself and its
 * console messages are recorded with the page's. Chromium attaches the workers that serve the page, also later ones,
 * until the debugger leaves the page. A failure leaves the page's own capture as it was.
 */
export async function startServiceWorkerCapture(webContents: WebContents): Promise<void> {
  await webContents.debugger.sendCommand('Target.setAutoAttach', SERVICE_WORKER_AUTO_ATTACH).catch(() => undefined)
}

/**
 * Handles a debugger message that concerns the page's service workers: a worker attaching or detaching, or a
 * message from a worker's own session. Returns whether the message was one; any other session's message is
 * dropped, since nothing else in the tab reads messages of another target.
 */
export function handleServiceWorkerDebuggerMessage(
  browser: Browser,
  tab: BrowserTab,
  webContents: WebContents,
  method: string,
  params: unknown,
  sessionId: string | undefined
): boolean {
  if (!sessionId) {
    if (method === 'Target.attachedToTarget') {
      const details = params as { sessionId?: unknown; targetInfo?: { type?: unknown; url?: unknown } }
      if (details.targetInfo?.type !== 'service_worker' || typeof details.sessionId !== 'string') return true
      const sessions = serviceWorkerSessions.get(webContents) ?? new Map<string, string>()
      sessions.set(details.sessionId, typeof details.targetInfo.url === 'string' ? details.targetInfo.url : '')
      serviceWorkerSessions.set(webContents, sessions)
      // Commands wait until the event's dispatch has returned; the worker runs on meanwhile, as it was not paused.
      const attached = details.sessionId
      setImmediate(() => { void enableServiceWorkerSession(webContents, attached) })
      return true
    }
    if (method === 'Target.detachedFromTarget') {
      const detached = (params as { sessionId?: unknown }).sessionId
      if (typeof detached === 'string') serviceWorkerSessions.get(webContents)?.delete(detached)
      return true
    }
    return false
  }
  if (!serviceWorkerSessions.get(webContents)?.has(sessionId)) return true
  if (method.startsWith('Network.')) {
    const details = params as { requestId?: unknown } | undefined
    if (!details || typeof details.requestId !== 'string') return true
    const requestId = serviceWorkerRequestId(sessionId, details.requestId)
    recordNetworkDebuggerMessage(tab, method, { ...details, requestId })
    if (method === 'Network.requestWillBeSent' || method === 'Network.webSocketCreated') {
      const record = tab.networkRequests.findLast(candidate => candidate.cdpRequestId === requestId)
      if (record) record.serviceWorkerInitiated = true
    }
    browser.networkWaitController.notify(tab)
  } else if (method === 'Runtime.exceptionThrown') {
    const message = normalizeRuntimeException(params as { timestamp?: number; exceptionDetails?: CdpRuntimeExceptionDetails })
    if (message) appendConsoleMessage(tab, { ...message, serviceWorker: true }, 'runtime')
  } else if (method === 'Runtime.consoleAPICalled') {
    const call = params as CdpRuntimeConsoleCall
    const formatted = normalizeRuntimeConsolePresentation(call)
    const message = formatted?.match ?? normalizeRuntimeConsoleCall(call)
    // A worker's message has no Electron capture to wait for, so it is retained at once.
    if (message) {
      appendConsoleMessage(tab, {
        ...message,
        serviceWorker: true,
        ...(formatted ? { presentation: formatted.presentation } : {})
      }, 'runtime-console')
    }
  }
  return true
}

/** The debugger session and request id to ask Chromium about a recorded request, as for its response body. */
export function cdpRequestTarget(cdpRequestId: string): { requestId: string; sessionId?: string } {
  if (!cdpRequestId.startsWith(SERVICE_WORKER_REQUEST_PREFIX)) return { requestId: cdpRequestId }
  const rest = cdpRequestId.slice(SERVICE_WORKER_REQUEST_PREFIX.length)
  const separator = rest.indexOf(':')
  return separator < 0 ? { requestId: cdpRequestId } : { sessionId: rest.slice(0, separator), requestId: rest.slice(separator + 1) }
}

function serviceWorkerRequestId(sessionId: string, requestId: string): string {
  return `${SERVICE_WORKER_REQUEST_PREFIX}${sessionId}:${requestId}`
}

async function enableServiceWorkerSession(webContents: WebContents, sessionId: string): Promise<void> {
  if (webContents.isDestroyed() || !webContents.debugger.isAttached()) return
  // The same bounds as the page's own capture; a worker's request bodies are kept like a page's.
  await webContents.debugger.sendCommand('Network.enable', {
    maxTotalBufferSize: 4 * 1024 * 1024,
    maxResourceBufferSize: 2 * 1024 * 1024,
    maxPostDataSize: 64 * 1024
  }, sessionId).catch(() => undefined)
  if (webContents.isDestroyed() || !webContents.debugger.isAttached()) return
  await webContents.debugger.sendCommand('Runtime.enable', {}, sessionId).catch(() => undefined)
}
