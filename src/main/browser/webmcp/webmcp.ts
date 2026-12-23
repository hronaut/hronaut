import {
  WEBMCP_LIMITS,
  webMcpCallScript,
  webMcpDescriptorDigest,
  webMcpListScript,
  webMcpStatusScript,
  type WebMcpToolDescriptor
} from '../webmcp-bridge.js'
import { isLocalHost } from '../../../shared/address-security.js'
import type { Browser } from '../browser.js'
import { findTab, getTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { snapshotDetails } from '../page-snapshots/page-snapshots.js'
import { webMcpCallFromPage, webMcpListingFromPage, webMcpStatusFromPage } from './webmcp-page-answers.js'
import { listWebMcpCdpTools, observeWebMcpCalls, type WebMcpCallObserver, type WebMcpCdpTool } from './webmcp-cdp.js'
import { perBrowser } from '../per-browser.js'

const descriptorCaches = perBrowser(() => new Map<string, string>())

/** Whether the tab's top-level document exposes WebMCP, with the origin and navigation generation it was read from. */
export type WebMcpStatus = {
  supported: boolean
  reason?: string
  tabId: string
  origin: string
  navigationGeneration: number
}

/** The page's WebMCP tools and their descriptor's digest, or why it has none, with the origin and navigation generation they were read from. */
export type WebMcpToolList = {
  supported: boolean
  reason?: string
  status?: string
  tabId: string
  origin: string
  navigationGeneration: number
  descriptorDigest?: string
  tools?: WebMcpToolDescriptor[]
}

/** One call of a listed WebMCP tool, naming the origin, navigation generation and descriptor digest the agent listed it on. */
export type WebMcpToolCall = {
  tabId?: string
  expectedOrigin: string
  navigationGeneration: number
  descriptorDigest: string
  toolName: string
  /** The tool's frame as action=list gave it; absent for a tool of the top-level document. */
  frame?: string
  arguments: Record<string, unknown>
  /** Aborts when the agent cancels its call, which then cancels the page's tool. */
  signal?: AbortSignal
  /** The person approved this exact call in Hronaut, which a tool the page marks consequential needs. */
  approvedByPerson?: boolean
}

/** Reports whether the tab's top-level HTTP(S) document exposes WebMCP and its Permissions-Policy leaves it on. */
export async function webMcpStatus(browser: Browser, tabId?: string): Promise<WebMcpStatus> {
  const tab = getTab(browser, tabId)
  const origin = webMcpHttpOrigin(tab.url)
  const generation = tab.navigationGeneration
  if (!origin) {
    return {
      supported: false,
      reason: 'WebMCP is limited to top-level HTTP(S) documents',
      tabId: tab.id,
      origin: new URL(tab.url).protocol,
      navigationGeneration: generation
    }
  }
  const result = webMcpStatusFromPage(await tab.webContents.executeJavaScript(webMcpStatusScript(), false))
  requireUnchangedWebMcpTarget(browser, tab.id, tab, origin, generation)
  return {
    ...result,
    tabId: tab.id,
    origin,
    navigationGeneration: generation
  }
}

/** Lists the page's WebMCP tools and remembers their descriptor for later calls on the same document. */
export async function listWebMcpTools(browser: Browser, tabId?: string): Promise<WebMcpToolList> {
  const tab = getTab(browser, tabId)
  const origin = webMcpHttpOrigin(tab.url)
  const generation = tab.navigationGeneration
  if (!origin) return webMcpStatus(browser, tab.id)
  const result = webMcpListingFromPage(await tab.webContents.executeJavaScript(webMcpListScript(), false))
  requireUnchangedWebMcpTarget(browser, tab.id, tab, origin, generation)
  if (!result.listed) {
    return {
      supported: result.supported,
      reason: result.reason,
      ...(result.status ? { status: result.status } : {}),
      tabId: tab.id,
      origin,
      navigationGeneration: generation
    }
  }
  const descriptorDigest = webMcpDescriptorDigest(result.descriptorJson)
  const key = webMcpDescriptorKey(tab.id, origin, generation, descriptorDigest)
  descriptorCaches(browser).set(key, result.descriptorJson)
  while (descriptorCaches(browser).size > 128) {
    const oldest = descriptorCaches(browser).keys().next().value as string | undefined
    if (!oldest) break
    descriptorCaches(browser).delete(oldest)
  }
  // Which tools are forms and where scripts registered the others, from Chromium's WebMCP domain when it answers.
  const cdpTools = await listWebMcpCdpTools(browser, tab)
  requireUnchangedWebMcpTarget(browser, tab.id, tab, origin, generation)
  return {
    supported: true,
    tabId: tab.id,
    origin,
    navigationGeneration: generation,
    descriptorDigest,
    tools: cdpTools ? result.tools.map(tool => withCdpDetails(tool, cdpTools, tab.mainFrameId)) : result.tools
  }
}

/**
 * A listed tool with what the WebMCP domain adds about it, when exactly one of the domain's tools matches it: one of
 * the same name in the top-level document for a top-level tool, or in another frame for a frame's tool.
 */
function withCdpDetails(tool: WebMcpToolDescriptor, cdpTools: WebMcpCdpTool[], mainFrameId: string | undefined): WebMcpToolDescriptor {
  const matches = cdpTools.filter(candidate => candidate.name === tool.name
    && (!mainFrameId || (tool.frame ? candidate.frameId !== mainFrameId : candidate.frameId === mainFrameId)))
  if (matches.length !== 1) return tool
  const { declarative, autosubmit, registeredAt } = matches[0]!
  return {
    ...tool,
    ...(declarative ? { declarative: true as const } : {}),
    ...(autosubmit ? { autosubmit: true as const } : {}),
    ...(registeredAt ? { registeredAt } : {})
  }
}

/** Calls one listed WebMCP tool on the unchanged document and reports what changed while it ran. */
export async function callWebMcpTool(browser: Browser, input: WebMcpToolCall): Promise<Record<string, unknown>> {
  const tab = getTab(browser, input.tabId)
  const urlBefore = tab.url
  const origin = webMcpHttpOrigin(tab.url)
  if (!origin || origin !== input.expectedOrigin || tab.navigationGeneration !== input.navigationGeneration) {
    return {
      status: 'STALE_PRECONDITION', dispatch: 'not-dispatched', effects: 'none', retrySafe: true,
      reason: !origin || origin !== input.expectedOrigin ? 'ORIGIN_CHANGED' : 'NAVIGATION_CHANGED'
    }
  }
  const argumentsJson = JSON.stringify(input.arguments)
  if (argumentsJson.length > WEBMCP_LIMITS.maxArgumentsChars) throw new TypeError('WebMCP arguments exceed the 64,000 character limit')
  const descriptorJson = descriptorCaches(browser).get(webMcpDescriptorKey(
    tab.id, origin, input.navigationGeneration, input.descriptorDigest
  ))
  if (!descriptorJson) {
    return {
      status: 'STALE_DESCRIPTOR', dispatch: 'not-dispatched', effects: 'none', retrySafe: true,
      reason: 'The descriptor was not issued by this Hronaut runtime for the current page'
    }
  }
  const listedTool = (JSON.parse(descriptorJson) as WebMcpToolDescriptor[])
    .find(tool => tool.name === input.toolName && (tool.frame ?? '') === (input.frame ?? ''))
  // A page on this computer is the developer's own app under test, whose tools act on that app.
  if (listedTool?.annotations?.consequentialHint && !input.approvedByPerson && !isLocalHost(new URL(origin).hostname)) {
    return {
      status: 'PERSON_APPROVAL_REQUIRED', dispatch: 'not-dispatched', effects: 'none', retrySafe: true,
      reason: 'The website marks this tool as consequential, such as a purchase or a deletion. Ask the person with '
        + 'browser_human_waiting (action request, decision approve-action, review with toolName browser_webmcp and these exact arguments, tabId included), '
        + 'then repeat this call with the reviewId and reviewRevision they approved.'
    }
  }
  if (input.signal?.aborted) return cancelledBeforeDispatch()
  let result: Record<string, unknown>
  const observer = await observeWebMcpCalls(browser, tab)
  if (input.signal?.aborted) {
    observer?.stop()
    return cancelledBeforeDispatch()
  }
  if (input.signal) void observer?.cancelOnAbort(input.toolName, input.signal)
  try {
    result = webMcpCallFromPage(await tab.webContents.executeJavaScript(webMcpCallScript({
      descriptorJson,
      toolName: input.toolName,
      ...(input.frame ? { frame: input.frame } : {}),
      arguments: input.arguments
    }), false))
    if (observer) result = await withObservedOutcome(result, observer, input.toolName, input.frame ? undefined : tab.mainFrameId)
  } catch (error) {
    const current = findTab(browser, tab.id)
    const navigationChanged = !current || current !== tab || current.navigationGeneration !== input.navigationGeneration
      || webMcpHttpOrigin(current.url) !== origin
    return {
      status: navigationChanged ? 'OUTCOME_UNKNOWN' : 'WEBMCP_ERROR',
      dispatch: 'possibly-dispatched',
      effects: 'possible',
      retrySafe: false,
      reason: navigationChanged ? 'NAVIGATION_DURING_EXECUTION' : String(error).slice(0, 500)
    }
  } finally {
    observer?.stop()
  }
  const current = findTab(browser, tab.id)
  const currentOrigin = current ? webMcpHttpOrigin(current.url) : undefined
  const navigationChanged = !current || current !== tab || current.navigationGeneration !== input.navigationGeneration || currentOrigin !== origin
  const observation: Record<string, unknown> = {
    urlBefore,
    originBefore: origin,
    urlAfter: current?.url ?? null,
    originAfter: currentOrigin ?? null,
    navigationChanged,
    navigationGeneration: current?.navigationGeneration ?? null
  }
  if (!navigationChanged && current) {
    try {
      const snapshot = await snapshotDetails(browser, current.id, 8_000)
      observation.snapshot = { formatVersion: snapshot.formatVersion, text: snapshot.text }
    } catch (error) {
      observation.snapshot = { unavailable: true, reason: String(error).slice(0, 300) }
    }
  } else {
    observation.snapshot = { unavailable: true, reason: 'The top-level document changed during execution' }
  }
  return {
    ...result,
    ...(navigationChanged && result.status === 'TOOL_RETURNED'
      ? { status: 'OUTCOME_UNKNOWN', retrySafe: false } : {}),
    observation
  }
}

/**
 * The page's answer to a call with what Chromium saw of it: the error the tool threw, in place of the UnknownError
 * the page's executeTool() gives for every failure, and for a call past its deadline, whether its cancellation was
 * asked for.
 */
async function withObservedOutcome(
  result: Record<string, unknown>,
  observer: WebMcpCallObserver,
  toolName: string,
  frameId: string | undefined
): Promise<Record<string, unknown>> {
  if (result.status === 'OUTCOME_UNKNOWN' && result.reason === 'timeout') {
    return (await observer.cancelPending(toolName)) ? { ...result, cancellationRequested: true } : result
  }
  if (result.status !== 'TOOL_ERROR') return result
  const outcome = await observer.outcome(toolName, frameId)
  if (outcome?.status === 'Error') {
    return { ...result, ...(outcome.error ? { error: outcome.error } : {}), ...(outcome.errorStack ? { errorStack: outcome.errorStack } : {}) }
  }
  if (outcome?.status === 'Canceled') return { ...result, error: 'The call was cancelled' }
  return result
}

function cancelledBeforeDispatch(): Record<string, unknown> {
  return { status: 'CANCELLED', dispatch: 'not-dispatched', effects: 'none', retrySafe: true, reason: 'The call was cancelled' }
}

function webMcpHttpOrigin(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : undefined
  } catch {
    return undefined
  }
}

function webMcpDescriptorKey(tabId: string, origin: string, navigationGeneration: number, digest: string): string {
  return `${tabId}\0${origin}\0${navigationGeneration}\0${digest}`
}

function requireUnchangedWebMcpTarget(browser: Browser, tabId: string, expected: BrowserTab, origin: string, generation: number): void {
  const current = findTab(browser, tabId)
  if (!current || current !== expected || current.navigationGeneration !== generation || webMcpHttpOrigin(current.url) !== origin) {
    throw new Error('The top-level page changed while WebMCP tools were being inspected. List them again on the current page.')
  }
}
