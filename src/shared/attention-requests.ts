import type { BrowserState, BrowserTabState, UserAttentionRequest } from './types.js'

type RequestPlace = Pick<UserAttentionRequest, 'tabId' | 'workspaceId'>

/** The workspace a request waits in: its tab's when it names one, even when that workspace is folded or out of view. */
export function attentionWorkspaceId(request: RequestPlace, tabs: readonly Pick<BrowserTabState, 'id' | 'mcpGroupId'>[]): string | undefined {
  return request.tabId ? tabs.find((tab) => tab.id === request.tabId)?.mcpGroupId : request.workspaceId
}

/**
 * The request to go to from the shell's "needs you": the oldest one, or, with one of them in view, the next one after
 * it, so that pressing again walks through all of them. `inView` when there is no other to go to.
 */
export function nextAttentionRequest<T extends RequestPlace>(
  requests: readonly T[],
  state: Pick<BrowserState, 'activeTabId' | 'tabs'>
): { request: T; inView: boolean } | undefined {
  const activeWorkspaceId = state.tabs.find((tab) => tab.id === state.activeTabId)?.mcpGroupId
  const inView = (request: T): boolean => request.tabId
    ? request.tabId === state.activeTabId
    : request.workspaceId !== undefined && request.workspaceId === activeWorkspaceId
  const current = requests.map(inView).lastIndexOf(true)
  const request = [...requests.slice(current + 1), ...requests.slice(0, current + 1)].find((candidate) => !inView(candidate))
  if (request) return { request, inView: false }
  return requests[0] && { request: requests[0], inView: true }
}
