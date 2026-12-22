import { randomUUID } from 'node:crypto'
import { agentStepAddress } from '../../shared/agent-steps.js'
import type { Browser } from '../browser/browser.js'
import { agentStepName } from '../browser/page-snapshots/page-snapshots.js'
import { webAddress } from '../browser/url.js'
import type { AgentCall } from './agent-presence.js'
import type { ToolCallSettlement, ToolOptions } from './tools/tool-context.js'

interface AgentCallTrackerOptions {
  manager: Browser
  onAgentCall?: (call: AgentCall, workspaceId: string) => void
  /** What the tool says its call acts on. */
  stepTarget(name: string, input: Record<string, unknown>): ReturnType<NonNullable<ToolOptions<ToolCallSettlement | undefined>['stepTarget']>> | undefined
  /** Whether this client may use the open workspace. */
  isActiveWorkspace(workspaceId: string): boolean
}

/** Runs a tool call and tells the shell when it started and how it ended, as a step of the agent that made it. */
export function createAgentCallTracker({ manager, onAgentCall, stepTarget, isActiveWorkspace }: AgentCallTrackerOptions) {
  // What a call acts on, for the shell's plain-words steps only: the name Hronaut's own snapshot of the page
  // showed for the control it names by ref, or the host and path of a page it opens. Never a selector,
  // typed text, query or anything the agent wrote, and a lookup that fails never fails the call.
  const agentCallTarget = (name: string, input: Record<string, unknown>, workspaceId: string): string | undefined => {
    try {
      const target = stepTarget(name, input)
      if (!target) return undefined
      if ('url' in target) {
        // Search terms name no page: the search engine is the user's, so the step keeps its general phrase.
        const address = typeof target.url === 'string' && target.url.trim() ? webAddress(target.url) : undefined
        return address ? agentStepAddress(address) : undefined
      }
      if (typeof target.ref !== 'string') return undefined
      return agentStepName(manager, workspaceId, typeof input.tabId === 'string' ? input.tabId : undefined, target.ref)
    } catch {
      return undefined
    }
  }
  // Each call in a workspace this client may use shows it in that workspace's
  // toolbar, whatever the tool; a refused call shows no one.
  const startAgentCall = (name: string, input: unknown): ((failed: boolean) => void) | undefined => {
    if (!onAgentCall || !input || typeof input !== 'object' || Array.isArray(input)) return undefined
    const { workspaceId, tabId } = input as { workspaceId?: unknown; tabId?: unknown }
    if (typeof workspaceId !== 'string' || !isActiveWorkspace(workspaceId) || !manager.isWorkspaceAgentAccessible(workspaceId)) return undefined
    const target = agentCallTarget(name, input as Record<string, unknown>, workspaceId)
    const call = {
      activityId: randomUUID(), toolName: name, source: 'call' as const,
      ...(typeof tabId === 'string' ? { tabId } : {}), ...(target ? { target } : {})
    }
    onAgentCall({ ...call, phase: 'started', occurredAt: Date.now() }, workspaceId)
    return (failed) => onAgentCall({ ...call, phase: failed ? 'failed' : 'finished', occurredAt: Date.now() }, workspaceId)
  }
  return async <R>(name: string, input: unknown, run: () => Promise<R>): Promise<R> => {
    const finish = startAgentCall(name, input)
    if (!finish) return run()
    let failed = true
    try {
      const result = await run()
      failed = (result as { isError?: unknown } | undefined)?.isError === true
      return result
    } finally {
      finish(failed)
    }
  }
}
