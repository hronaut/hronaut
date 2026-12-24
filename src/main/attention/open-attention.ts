import type { Notification } from 'electron'
import type { BrowserState, UserAttentionInput, UserAttentionRequest } from '../../shared/types.js'

/** At most this many requests wait at once; one more takes the place of the oldest. */
export const OPEN_ATTENTION_LIMIT = 50

/** An agent's request still open for the user. */
export interface OpenAttention {
  readonly request: UserAttentionRequest
  /** Whether the user already responded with a click or key; it shows until it is answered or ends. */
  quiet: boolean
  /** The human-waiting decision it stands for, if any. */
  readonly decisionId: string | undefined
  /** The agent session that asked, if known. */
  readonly askedBy: string | undefined
  expiryTimer?: NodeJS.Timeout
  notification?: Notification
}

/**
 * The attention requests open for the user, created once by createRuntime. Each waits on its own: agents that ask at the
 * same time do not replace each other. The shell, the IPC handlers, agent presence and the MCP server read them when
 * they run, so they always see the current ones.
 */
export interface UserAttentionState {
  /** Oldest first. */
  readonly open: OpenAttention[]
}

/** A page the user clicked or typed in. */
export interface TouchedPage {
  tabId: string
  workspaceId: string | undefined
}

export function findAttention(state: UserAttentionState, id: string): OpenAttention | undefined {
  return state.open.find((open) => open.request.id === id)
}

/** The open request that stands for this human-waiting decision. */
export function findDecisionAttention(state: UserAttentionState, workspaceId: string, decisionId: string): OpenAttention | undefined {
  return state.open.find((open) => open.decisionId === decisionId && open.request.workspaceId === workspaceId)
}

/** The request as the shell shows it, marked when it belongs to a human-waiting decision. */
export function shellAttention(open: OpenAttention): UserAttentionRequest {
  return { ...open.request, ...(open.decisionId ? { humanWaitingDecisionId: open.decisionId } : {}) }
}

/**
 * The open request a new one takes the place of: what the same agent asked before about the same page, or about the
 * same workspace as a whole. A decision has its own answer, so it is never replaced and replaces nothing.
 */
export function replacedAttention(state: UserAttentionState, input: UserAttentionInput): OpenAttention | undefined {
  if (input.humanWaitingDecisionId) return undefined
  return state.open.find((open) => !open.decisionId && open.askedBy === input.askedBy
    && open.request.workspaceId === input.workspaceId && open.request.tabId === input.tabId)
}

/** The pages in view: the active tab and the one beside it in a split view. */
export function tabsInView(state: Pick<BrowserState, 'tabs' | 'activeTabId' | 'splitView'>): TouchedPage[] {
  const ids = state.splitView && [state.splitView.firstTabId, state.splitView.secondTabId].includes(state.activeTabId ?? '')
    ? [state.splitView.firstTabId, state.splitView.secondTabId]
    : [state.activeTabId]
  return state.tabs.filter((tab) => ids.includes(tab.id)).map((tab) => ({ tabId: tab.id, workspaceId: tab.mcpGroupId }))
}

/** Whether a request is about one of these pages, or names no page or workspace at all. */
export function attentionTouched(request: UserAttentionRequest, pages: readonly TouchedPage[]): boolean {
  if (request.tabId) return pages.some((page) => page.tabId === request.tabId)
  return !request.workspaceId || pages.some((page) => page.workspaceId === request.workspaceId)
}
