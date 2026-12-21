import { pageScript } from '../../../shared/page-script.js'
import type { Browser } from '../browser.js'
import { findTab, getTab } from '../browser-core.js'
import { targetElementInPage } from '../page-scripts/target-action.page.js'
import { developerToolsInPage, type DeveloperToolsRequest } from './developer-tools.page.js'

export const DEVELOPER_TOOL_LIMITS = {
  maxGroups: 16,
  maxTools: 64,
  maxNameChars: 128,
  maxDescriptionChars: 2_000,
  maxSchemaChars: 16_000,
  /** What all listed schemas together may take; a tool past it is listed without its schema. */
  maxListedSchemaChars: 100_000,
  maxErrorChars: 2_000,
  maxStringChars: 20_000,
  maxResultEntries: 1_000,
  maxResultDepth: 24,
  maxResultChars: 100_000
} as const

/** How long discovery may take, whose listeners normally answer at once. */
const LIST_TIMEOUT_MS = 5_000
/** A listing or result at its limits, with room for the escaping of a preview's own JSON. */
const MAX_ANSWER_CHARS = 700_000
const CALL_STATUSES = new Set(['TOOL_RETURNED', 'TOOL_ERROR', 'TOOL_NOT_FOUND', 'TOOL_AMBIGUOUS', 'ELEMENT_NOT_FOUND', 'RESULT_UNREADABLE'])
const NOT_DISPATCHED = new Set(['TOOL_NOT_FOUND', 'TOOL_AMBIGUOUS', 'ELEMENT_NOT_FOUND'])

/** The page's developer tools by group, as the page describes them. */
export type DeveloperToolList = {
  tabId: string
  groups: Array<{ name: string; description?: string; tools: Array<{ name: string; description: string; inputSchema?: unknown; inputSchemaOmitted?: true }> }>
  truncated?: boolean
  problems?: string[]
}

export type DeveloperToolCall = {
  tabId?: string
  group?: string
  toolName: string
  arguments: Record<string, unknown>
  timeoutMs: number
  signal?: AbortSignal
}

/** The JSON object the page function answered with, or undefined when the page made it something else. */
function answerOf(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'string' || value.length > MAX_ANSWER_CHARS) return undefined
  try {
    const parsed = JSON.parse(value) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}

type Ended = { ended: 'TIMEOUT' | 'CANCELLED' }

/** The page's answer, or why it was not waited for: the page's own timers cannot be relied on. */
async function pageAnswer(
  browser: Browser, tabId: string | undefined, request: DeveloperToolsRequest, timeoutMs: number, signal?: AbortSignal
): Promise<{ answer: unknown } | Ended> {
  const tab = getTab(browser, tabId)
  if (!/^https?:/i.test(tab.url)) throw new Error('Developer tools are read from top-level HTTP(S) pages only')
  const generation = tab.navigationGeneration
  const script = pageScript(developerToolsInPage, request, DEVELOPER_TOOL_LIMITS, targetElementInPage)
  let end: (value: Ended) => void = () => undefined
  const ended = new Promise<Ended>((resolve) => { end = resolve })
  const timer = setTimeout(() => { end({ ended: 'TIMEOUT' }) }, timeoutMs)
  const cancel = (): void => { end({ ended: 'CANCELLED' }) }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    if (signal?.aborted) return { ended: 'CANCELLED' }
    const outcome = await Promise.race([tab.webContents.executeJavaScript(script, false).then((answer: unknown) => ({ answer })), ended])
    if (findTab(browser, tab.id) !== tab || tab.navigationGeneration !== generation) {
      throw new Error('The page navigated while its developer tools ran. List them again.')
    }
    return outcome
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

/** Asks the tab's page which developer tools it has for debugging it. */
export async function listDeveloperTools(browser: Browser, tabId?: string, signal?: AbortSignal): Promise<DeveloperToolList> {
  const id = getTab(browser, tabId).id
  const outcome = await pageAnswer(browser, id, { mode: 'list' }, LIST_TIMEOUT_MS, signal)
  if ('ended' in outcome) {
    throw new Error(outcome.ended === 'CANCELLED' ? 'The listing was cancelled' : 'The page did not answer the discovery of its developer tools in time')
  }
  const listed = answerOf(outcome.answer)
  if (!listed || !Array.isArray(listed.groups)) throw new Error('The page returned no valid list of developer tools')
  const { groups, truncated, problems } = listed as Omit<DeveloperToolList, 'tabId'>
  return { tabId: id, groups, ...(truncated === true ? { truncated } : {}), ...(Array.isArray(problems) ? { problems } : {}) }
}

/**
 * Calls one of the page's developer tools and gives what it returned. A tool still running at its deadline, or when the
 * agent cancels, keeps running in the page, so its outcome is unknown.
 */
export async function callDeveloperTool(browser: Browser, call: DeveloperToolCall): Promise<Record<string, unknown>> {
  if (call.signal?.aborted) return { status: 'CANCELLED', dispatch: 'not-dispatched', retrySafe: true }
  const outcome = await pageAnswer(browser, call.tabId, {
    mode: 'call', toolName: call.toolName, input: call.arguments, ...(call.group === undefined ? {} : { group: call.group })
  }, call.timeoutMs, call.signal)
  if ('ended' in outcome) return { status: 'OUTCOME_UNKNOWN', reason: outcome.ended, dispatch: 'possibly-dispatched', retrySafe: false }
  const answer = answerOf(outcome.answer)
  if (!answer || !CALL_STATUSES.has(String(answer.status))) {
    return { status: 'RESULT_UNREADABLE', dispatch: 'possibly-dispatched', retrySafe: false }
  }
  const notDispatched = NOT_DISPATCHED.has(String(answer.status))
  return { ...answer, dispatch: notDispatched ? 'not-dispatched' : 'dispatched', retrySafe: notDispatched }
}
