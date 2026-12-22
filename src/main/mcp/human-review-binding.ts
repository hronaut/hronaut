import { createHash, randomUUID } from 'node:crypto'
import type { Browser } from '../browser/browser.js'
import { getMcpGroupState } from '../browser/workspace-scope/workspace-scope.js'
import type { HumanWaitingReviewBinding } from './human-waiting-service.js'
import { humanWaitingArtifactHash } from './human-waiting-store.js'

/**
 * Ties a call that carries a human review to what the person reviewed: this client session, the tool with the same
 * arguments, and the tab as it was, by its website, navigation and the person's own input.
 */
export function createHumanReviewBinding(manager: Browser) {
  const humanReviewSessionBinding = createHash('sha256')
    .update('hronaut-human-review-session-v1\0')
    .update(randomUUID())
    .digest('hex')
  const argumentNormalizers = new Map<string, (args: Record<string, unknown>) => Record<string, unknown>>()
  const reviewedActionArguments = (input: Record<string, unknown>, toolName?: string): Record<string, unknown> => {
    const { reviewId: _reviewId, reviewRevision: _reviewRevision, ...arguments_ } = input
    const normalize = toolName === undefined ? undefined : argumentNormalizers.get(toolName)
    return normalize ? normalize(arguments_) : arguments_
  }
  const reviewBinding = (name: string, input: Record<string, unknown>): HumanWaitingReviewBinding | undefined => {
    if (typeof input.reviewId !== 'string' || typeof input.reviewRevision !== 'string') return undefined
    const workspaceId = input.workspaceId
    if (typeof workspaceId !== 'string') return undefined
    const state = getMcpGroupState(manager, workspaceId)
    const tabId = typeof input.tabId === 'string' ? input.tabId : state.activeTabId ?? undefined
    const tab = tabId ? state.tabs.find(candidate => candidate.id === tabId) : undefined
    let origin: string | undefined
    if (tab) {
      try {
        const url = new URL(tab.url)
        origin = url.origin === 'null' ? url.protocol : url.origin
      } catch { /* A malformed current URL cannot match a persisted reviewed origin. */ }
    }
    return {
      id: input.reviewId,
      revision: input.reviewRevision,
      toolName: name,
      artifactHash: humanWaitingArtifactHash(name, reviewedActionArguments(input, name)),
      sessionBinding: humanReviewSessionBinding,
      ...(origin ? { origin } : {}),
      ...(tab ? {
        tabId: tab.id,
        navigationGeneration: tab.navigationGeneration,
        humanInputGeneration: tab.humanInteractionGeneration ?? 0,
        browserSessionGeneration: tab.browserSessionGeneration ?? 0
      } : {})
    }
  }
  return { humanReviewSessionBinding, argumentNormalizers, reviewedActionArguments, reviewBinding }
}
