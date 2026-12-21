import type { WebContents } from 'electron'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { withDebugger } from '../debugger-lease/debugger-lease.js'

/**
 * What Chromium's own WebMCP domain adds to what a page's document.modelContext answers: which tools are HTML forms,
 * where a script registered a tool, and the outcome of each call with the error the tool threw, which the page's
 * executeTool() reduces to a bare UnknownError. Each use is best effort: with Developer Tools open, or a Chromium
 * without the domain, the page's own answers stand alone.
 */

/** How long a call's outcome may trail the page's answer, as the debugger's events and the page's answer race. */
const OUTCOME_GRACE_MS = 250
/** The most stack frames of a tool's error a result repeats. */
const MAX_ERROR_FRAMES = 5

/** A tool as the WebMCP domain lists it, with what a listing adds to the page's descriptor. */
export interface WebMcpCdpTool {
  name: string
  frameId: string
  /** The tool is an HTML form (declarative WebMCP), not a script's registerTool(). */
  declarative: boolean
  /** A form tool submits itself once filled, which may navigate the page. */
  autosubmit?: boolean
  /** Where a script registered the tool: the script's origin and path with its 1-based line and column. */
  registeredAt?: string
}

/** One call as the WebMCP domain saw it. */
export interface WebMcpCdpOutcome {
  invocationId: string
  status: 'Completed' | 'Error' | 'Canceled' | string
  /** The tool's error: its first line, then up to five frames as origin and path with line and column. */
  error?: string
  errorStack?: string[]
}

/** Follows the calls of one tool while a call runs, for the outcome the page's answer does not give. */
export interface WebMcpCallObserver {
  /** The outcome of the call of the named tool in the frame, waiting briefly when the page answered first. */
  outcome(toolName: string, frameId: string | undefined): Promise<WebMcpCdpOutcome | undefined>
  /** Asks Chromium to cancel the observed call that has no outcome yet, and reports whether it was asked. */
  cancelPending(toolName: string): Promise<boolean>
  /**
   * Asks Chromium to cancel the tool's call once the signal aborts, also when the page only starts the tool after that.
   * Resolves once that was asked for; never when the signal does not abort.
   */
  cancelOnAbort(toolName: string, signal: AbortSignal): Promise<void>
  stop(): void
}

/**
 * Lists the page's tools as the WebMCP domain has them. Turning the domain off and on again makes Chromium report
 * every tool registered now, so the listing reflects the current document. Undefined when the domain is unavailable.
 */
export async function listWebMcpCdpTools(browser: Browser, tab: BrowserTab): Promise<WebMcpCdpTool[] | undefined> {
  const contents = tab.webContents
  const tools: WebMcpCdpTool[] = []
  const message = (_event: unknown, method: string, params: unknown, sessionId?: string): void => {
    if (sessionId || method !== 'WebMCP.toolsAdded') return
    for (const tool of (params as { tools?: unknown[] } | undefined)?.tools ?? []) {
      const parsed = cdpTool(tool)
      if (parsed) tools.push(parsed)
    }
  }
  try {
    return await withDebugger(browser, contents, async () => {
      contents.debugger.on('message', message)
      try {
        await contents.debugger.sendCommand('WebMCP.disable').catch(() => undefined)
        await contents.debugger.sendCommand('WebMCP.enable')
        // Chromium reports the tools before it answers; a turn lets every event dispatch.
        await new Promise(resolve => setImmediate(resolve))
        return tools
      } finally {
        contents.debugger.removeListener('message', message)
      }
    })
  } catch {
    return undefined
  }
}

/** Starts following the page's tool calls through the WebMCP domain, or undefined when it is unavailable. */
export async function observeWebMcpCalls(browser: Browser, tab: BrowserTab): Promise<WebMcpCallObserver | undefined> {
  const contents: WebContents = tab.webContents
  const invoked: { invocationId: string; toolName: string; frameId: string }[] = []
  const responded = new Map<string, WebMcpCdpOutcome>()
  const waiters = new Set<() => void>()
  const message = (_event: unknown, method: string, params: unknown, sessionId?: string): void => {
    if (sessionId) return
    const details = params as Record<string, unknown> | undefined
    if (method === 'WebMCP.toolInvoked' && typeof details?.invocationId === 'string' && typeof details.toolName === 'string') {
      invoked.push({ invocationId: details.invocationId, toolName: details.toolName, frameId: String(details.frameId ?? '') })
    } else if (method === 'WebMCP.toolResponded' && typeof details?.invocationId === 'string') {
      responded.set(details.invocationId, cdpOutcome(details))
    } else {
      return
    }
    for (const wake of waiters) wake()
  }
  try {
    await withDebugger(browser, contents, async () => { await contents.debugger.sendCommand('WebMCP.enable') })
  } catch {
    return undefined
  }
  if (contents.isDestroyed()) return undefined
  contents.debugger.on('message', message)
  const find = (toolName: string, frameId: string | undefined): WebMcpCdpOutcome | undefined => {
    const call = invoked.findLast(entry => entry.toolName === toolName && (!frameId || entry.frameId === frameId))
    return call ? responded.get(call.invocationId) : undefined
  }
  let stopped = false
  const cancelPending = async (toolName: string): Promise<boolean> => {
    const call = invoked.findLast(entry => entry.toolName === toolName && !responded.has(entry.invocationId))
    if (!call || contents.isDestroyed()) return false
    try {
      await withDebugger(browser, contents, async () => {
        await contents.debugger.sendCommand('WebMCP.cancelInvocation', { invocationId: call.invocationId })
      })
      return true
    } catch {
      return false
    }
  }
  return {
    async outcome(toolName, frameId) {
      const deadline = Date.now() + OUTCOME_GRACE_MS
      let found = find(toolName, frameId)
      while (!found && Date.now() < deadline) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(done, Math.max(1, deadline - Date.now()))
          function done(): void { clearTimeout(timer); waiters.delete(done); resolve() }
          waiters.add(done)
        })
        found = find(toolName, frameId)
      }
      return found
    },
    cancelPending,
    cancelOnAbort(toolName, signal) {
      return new Promise<void>((resolve) => {
        const attempt = (): void => {
          if (!signal.aborted || stopped) return
          if (!invoked.some(entry => entry.toolName === toolName && !responded.has(entry.invocationId))) return
          waiters.delete(attempt)
          signal.removeEventListener('abort', attempt)
          void cancelPending(toolName).then(() => { resolve() })
        }
        // A tool the page has not started yet wakes this through its toolInvoked event.
        waiters.add(attempt)
        signal.addEventListener('abort', attempt)
        attempt()
      })
    },
    stop() {
      stopped = true
      if (!contents.isDestroyed()) contents.debugger.removeListener('message', message)
      for (const wake of waiters) wake()
    }
  }
}

function cdpTool(value: unknown): WebMcpCdpTool | undefined {
  if (!value || typeof value !== 'object') return undefined
  const tool = value as Record<string, unknown>
  if (typeof tool.name !== 'string' || typeof tool.frameId !== 'string') return undefined
  const annotations = tool.annotations && typeof tool.annotations === 'object' ? tool.annotations as Record<string, unknown> : {}
  const frame = (tool.stackTrace as { callFrames?: unknown[] } | undefined)?.callFrames?.[0]
  const registeredAt = frame ? scriptPosition(frame) : undefined
  return {
    name: tool.name,
    frameId: tool.frameId,
    declarative: typeof tool.backendNodeId === 'number',
    ...(annotations.autosubmit === true ? { autosubmit: true } : {}),
    ...(registeredAt ? { registeredAt } : {})
  }
}

function cdpOutcome(details: Record<string, unknown>): WebMcpCdpOutcome {
  const status = typeof details.status === 'string' ? details.status : 'Unknown'
  const exception = details.exception as { description?: unknown } | undefined
  const description = typeof exception?.description === 'string' ? exception.description : undefined
  const errorText = typeof details.errorText === 'string' && details.errorText ? details.errorText : undefined
  const lines = (description ?? errorText ?? '').split('\n')
  const stack = lines.slice(1).flatMap(line => {
    const position = stackLinePosition(line)
    return position ? [position] : []
  }).slice(0, MAX_ERROR_FRAMES)
  return {
    invocationId: String(details.invocationId),
    status,
    ...(lines[0] ? { error: lines[0].slice(0, 500) } : {}),
    ...(stack.length ? { errorStack: stack } : {})
  }
}

/** A V8 stack line as its function name and script position, with only the script's origin and path. */
function stackLinePosition(line: string): string | undefined {
  const match = /^\s*at (?:(.{1,160}?) \()?(https?:\/\/[^\s)]+?):(\d+):(\d+)\)?\s*$/u.exec(line)
  if (!match) return undefined
  const address = originAndPath(match[2]!)
  if (!address) return undefined
  return `${match[1] ? `${match[1]} ` : ''}${address}:${match[3]}:${match[4]}`
}

function scriptPosition(frame: unknown): string | undefined {
  const call = frame as { url?: unknown; lineNumber?: unknown; columnNumber?: unknown }
  if (typeof call.url !== 'string' || typeof call.lineNumber !== 'number') return undefined
  const address = originAndPath(call.url)
  if (!address) return undefined
  // The protocol counts lines and columns from 0.
  return `${address}:${call.lineNumber + 1}${typeof call.columnNumber === 'number' ? `:${call.columnNumber + 1}` : ''}`
}

/** An HTTP(S) address as its origin and path, without credentials, query or fragment. */
function originAndPath(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    return `${parsed.origin}${parsed.pathname}`.slice(0, 500)
  } catch {
    return undefined
  }
}
