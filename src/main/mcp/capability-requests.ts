import type { Browser } from '../browser/browser.js'
import { getMcpGroupState } from '../browser/workspace-scope/workspace-scope.js'
import { mcpCapabilityAction, mcpCapabilityOperationClass } from './capability-classification.js'
import type { McpCapabilityProfile, McpCapabilityRequest } from './capability-profile-store.js'
import type { ToolCallSettlement, ToolOptions } from './tools/tool-context.js'

/** What a call asks of a capability profile: its tool, action, workspace and every website its arguments or its page name. */
export function createCapabilityRequests(
  manager: Browser,
  pageOriginsOf: (toolName: string) => ToolOptions<ToolCallSettlement | undefined>['pageOrigins']
) {
  return (
    name: string,
    input: Record<string, unknown>,
    target?: { workspaceId: string; tabId?: string; origins?: string[] }
  ): McpCapabilityRequest => {
    const origins: string[] = [...(target?.origins ?? [])]
    for (const key of ['url', 'origin', 'expectedOrigin', 'targetUrl'] as const) {
      if (typeof input[key] === 'string') origins.push(input[key])
    }
    if (Array.isArray(input.origins)) {
      origins.push(...input.origins.filter((origin): origin is string => typeof origin === 'string'))
    }
    const workspaceId = target?.workspaceId
      ?? (typeof input.workspaceId === 'string' ? input.workspaceId : undefined)
    const pageOrigins = pageOriginsOf(name)
    if (workspaceId && pageOrigins !== 'none') {
      try {
        const state = getMcpGroupState(manager, workspaceId)
        const tabId = target?.tabId
          ?? (typeof input.tabId === 'string' ? input.tabId : state.activeTabId)
        if (pageOrigins === 'all-tabs') origins.push(...state.tabs.map(tab => tab.url))
        else {
          const tab = state.tabs.find(candidate => candidate.id === tabId)
          if (tab) origins.push(tab.url)
        }
      } catch {
        // Workspace ownership and availability are checked by the tool itself.
      }
    }
    return {
      toolName: name,
      ...(mcpCapabilityAction(name, input) ? { action: mcpCapabilityAction(name, input) } : {}),
      operationClass: mcpCapabilityOperationClass(name, input),
      ...(workspaceId ? { workspaceId } : {}),
      ...(origins.length ? { origins: [...new Set(origins)] } : {}),
      arguments: input
    }
  }
}

/** Whether a profile limited to some websites lets a call reach this address. */
export function capabilityAllowsUrl(profile: McpCapabilityProfile | undefined, url: string): boolean {
  if (!profile?.origins) return true
  try {
    const parsed = new URL(url)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && profile.origins.includes(parsed.origin)
  } catch {
    return false
  }
}
