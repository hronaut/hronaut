import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { browserConsoleLevel, consoleMessageOccurrences } from '../../../shared/console-messages.js'
import { sanitizeConsoleMessage } from '../../../shared/debug-report.js'
import type { Browser } from '../browser.js'
import { findTab } from '../browser-core.js'
import type { BrowserConsoleMessageRecord } from './console-messages.js'

/** The most page errors one action's result names; the rest are only counted. */
const MAX_REPORTED_ERRORS = 5
/** The most characters of one error's message an action's result repeats. */
const MAX_MESSAGE_CHARS = 300

/** The tab's console as an action found it: each retained message with how many times it had occurred. */
export interface PageErrorMark {
  tabId: string
  occurrences: Map<BrowserConsoleMessageRecord, number>
}

/** One error the page raised while an action ran, as the action's result names it. */
export interface ActionPageError {
  kind: 'exception' | 'console-error'
  message: string
  /** The script it came from, as origin and path, with its 1-based line and column when known. */
  source?: string
  serviceWorker?: true
  occurrences?: number
}

/** Notes the tab's console before an action, so that its result can name the errors raised while it ran. */
export function markPageErrors(browser: Browser, tabId: string): PageErrorMark | undefined {
  const tab = retainedConsole(browser, tabId)
  if (!tab) return undefined
  return { tabId, occurrences: new Map(tab.consoleMessages.map(message => [message, consoleMessageOccurrences(message)])) }
}

/**
 * The uncaught exceptions and console errors the page, or its service worker, raised since the mark: new messages,
 * and earlier ones that occurred again. An exception the page handled later is left out.
 */
export function pageErrorsSince(browser: Browser, mark: PageErrorMark): { errors: ActionPageError[]; total: number } {
  const tab = retainedConsole(browser, mark.tabId)
  if (!tab) return { errors: [], total: 0 }
  const raised = tab.consoleMessages.flatMap((message) => {
    if (browserConsoleLevel(message.level) !== 'error' || message.handled) return []
    const occurrences = consoleMessageOccurrences(message) - (mark.occurrences.get(message) ?? 0)
    return occurrences > 0 ? [{ message, occurrences }] : []
  })
  const errors = raised.slice(-MAX_REPORTED_ERRORS).map(({ message, occurrences }): ActionPageError => {
    const safe = sanitizeConsoleMessage(message)
    const text = safe.message.length > MAX_MESSAGE_CHARS ? `${safe.message.slice(0, MAX_MESSAGE_CHARS)}…` : safe.message
    const position = safe.lineNumber > 0 ? `:${safe.lineNumber}${safe.columnNumber ? `:${safe.columnNumber}` : ''}` : ''
    return {
      kind: message.kind === 'exception' ? 'exception' : 'console-error',
      message: text,
      ...(safe.sourceId ? { source: `${withoutQuery(safe.sourceId)}${position}` } : {}),
      ...(message.serviceWorker ? { serviceWorker: true as const } : {}),
      ...(occurrences > 1 ? { occurrences } : {})
    }
  })
  return { errors, total: raised.reduce((sum, entry) => sum + entry.occurrences, 0) }
}

/**
 * Adds the page errors raised while an action ran to its result, as a note and as `pageErrors` in its structured
 * content, so that an agent sees a click that broke the page without reading the console. A result with none is
 * returned as it was.
 */
export function withActionPageErrors(browser: Browser, result: CallToolResult, mark: PageErrorMark | undefined): CallToolResult {
  if (!mark) return result
  const { errors, total } = pageErrorsSince(browser, mark)
  if (!total) return result
  const lines = errors.map((error) => {
    const label = error.kind === 'console-error' ? 'console.error: ' : /^uncaught/iu.test(error.message) ? '' : 'Uncaught '
    return `- ${error.serviceWorker ? '(service worker) ' : ''}${label}${error.message}${error.source ? ` at ${error.source}` : ''}`
      + `${error.occurrences ? ` (${error.occurrences} times)` : ''}`
  })
  const more = total > errors.reduce((sum, error) => sum + (error.occurrences ?? 1), 0) ? ' Older ones are in browser_console.' : ''
  const note = `The page raised ${total} error${total === 1 ? '' : 's'} while this action ran.${more}\n${lines.join('\n')}`
  const structured = result.structuredContent
  return {
    ...result,
    content: [...result.content, { type: 'text', text: note }],
    ...(structured && typeof structured === 'object' && !Array.isArray(structured)
      ? { structuredContent: { ...structured, pageErrors: { total, errors } } } : {})
  }
}

/** A script address without its query or fragment, which can carry tokens and say nothing about where the error is. */
function withoutQuery(address: string): string {
  return address.replace(/[?#].*$/su, '')
}

/** The tab's retained console, or undefined once the tab is gone or keeps none, as the shell's own tabs do not. */
function retainedConsole(browser: Browser, tabId: string): { consoleMessages: BrowserConsoleMessageRecord[] } | undefined {
  const tab = browser.tabs instanceof Map ? findTab(browser, tabId) : undefined
  return tab && Array.isArray(tab.consoleMessages) ? tab : undefined
}
