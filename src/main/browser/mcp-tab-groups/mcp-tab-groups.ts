import type { BrowserTabGroupState } from '../../../shared/types.js'
import type { BrowserTabGroupColor } from '../../../shared/tab-groups.js'
import { normalizeWorkspaceDescription } from '../../../shared/workspace-description.js'
import { givenWorkspaceName } from '../../../shared/plain-workspace-name.js'
import { LocalizedError } from '../../localized-error.js'
import { retireNetworkPriorityObservations } from '../network-recording.js'
import type { Browser } from '../browser.js'
import { assertWorkspaceIdle } from '../workspace-operations/workspace-operations.js'
import { publishChange } from '../browser-state/browser-state.js'

/** The error for a workspace that is gone. Its message tells agents how to find one; a person reads that it is gone. */
export function unknownWorkspace(groupId: string): LocalizedError {
  return new LocalizedError('appErrors.workspace.unavailable', undefined, {
    message: `Unknown workspace: ${groupId}. List workspaces with browser_workspaces or create one first.`
  })
}

/** The longest workspace name, in characters after trimming and normalization. */
const MAX_WORKSPACE_NAME_LENGTH = 80

/**
 * A workspace name as `givenWorkspaceName` makes it, one line without invisible formatting or unassigned code points;
 * refuses an empty or overlong one.
 */
export function normalizedWorkspaceName(name: string): string {
  const normalized = givenWorkspaceName(name)
  if (!normalized) throw new LocalizedError('appErrors.workspace.nameEmpty')
  if (normalized.length > MAX_WORKSPACE_NAME_LENGTH) {
    throw new LocalizedError('appErrors.workspace.nameTooLong', { max: MAX_WORKSPACE_NAME_LENGTH })
  }
  return normalized
}

/** Every open workspace as the browser state publishes it, with its tab count. */
export function listMcpTabGroups(browser: Browser): BrowserTabGroupState[] {
  return [...browser.mcpTabGroups.values()].map((group) => ({
    id: group.id,
    name: group.name,
    description: group.description,
    color: group.color,
    createdAt: group.createdAt,
    lastUsedAt: group.lastUsedAt,
    activeTabId: group.activeTabId,
    tabCount: [...browser.tabs.values()].filter((tab) => tab.mcpGroupId === group.id).length,
    hiddenFromSidebar: group.hiddenFromSidebar === true,
    deletionProtected: group.deletionProtected === true,
    agentAccess: group.agentAccess !== false,
    contextClass: group.contextClass,
    storageOriginCount: group.origins.length,
    navigationPolicy: {
      mode: group.navigationPolicy.mode,
      rules: [...group.navigationPolicy.rules]
    },
    ...(group.pinnedAt ? { pinnedAt: group.pinnedAt } : {})
  }))
}

/** Renames an open workspace. */
export function renameMcpTabGroup(browser: Browser, groupId: string, name: string, allowDuplicateName = false): BrowserTabGroupState {
  return updateMcpTabGroup(browser, groupId, { name }, allowDuplicateName)
}

/**
 * Changes an open workspace's name, description, color, agent access, sidebar
 * visibility or deletion protection while no other operation changes it. A
 * change of agent access also retires its tabs' pending visual comparisons and
 * network priority observations.
 */
export function updateMcpTabGroup(
  browser: Browser,
  groupId: string,
  updates: { name?: string; description?: string; color?: BrowserTabGroupColor; agentAccess?: boolean; hiddenFromSidebar?: boolean; deletionProtected?: boolean },
  allowDuplicateName = false
): BrowserTabGroupState {
  if (updates.name === undefined && updates.description === undefined && updates.color === undefined && updates.agentAccess === undefined && updates.hiddenFromSidebar === undefined && updates.deletionProtected === undefined) throw new TypeError('A workspace change is required.')
  const group = browser.mcpTabGroups.get(groupId)
  if (!group) throw unknownWorkspace(groupId)
  assertWorkspaceIdle(browser, groupId)
  if (updates.name !== undefined) {
    const name = normalizedWorkspaceName(updates.name)
    if (name !== group.name) assertWorkspaceNameAvailable(browser, name, group.id, undefined, allowDuplicateName)
    group.name = name
  }
  if (updates.description !== undefined) group.description = normalizeWorkspaceDescription(updates.description)
  if (updates.color !== undefined) group.color = updates.color
  if (updates.agentAccess !== undefined) {
    if ((group.agentAccess !== false) !== updates.agentAccess) {
      browser.inspectionPermissions.set(group, (browser.inspectionPermissions.get(group) ?? 0) + 1)
      // A permission round-trip must not let an older image commit afterward.
      for (const tab of browser.tabs.values()) if (tab.mcpGroupId === groupId) {
        tab.visualComparisonGeneration += 1
        retireNetworkPriorityObservations(tab)
      }
    }
    group.agentAccess = updates.agentAccess
  }
  if (updates.hiddenFromSidebar !== undefined) group.hiddenFromSidebar = updates.hiddenFromSidebar
  if (updates.deletionProtected !== undefined) group.deletionProtected = updates.deletionProtected
  group.lastUsedAt = new Date().toISOString()
  publishChange(browser)
  return listMcpTabGroups(browser).find((candidate) => candidate.id === groupId)!
}

/** An open workspace as the browser state publishes it; throws for an unknown one. */
export function requireMcpTabGroup(browser: Browser, groupId: string): BrowserTabGroupState {
  const group = browser.mcpTabGroups.get(groupId)
  if (!group) throw unknownWorkspace(groupId)
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    color: group.color,
    createdAt: group.createdAt,
    lastUsedAt: group.lastUsedAt,
    activeTabId: group.activeTabId,
    tabCount: [...browser.tabs.values()].filter((tab) => tab.mcpGroupId === group.id).length,
    hiddenFromSidebar: group.hiddenFromSidebar === true,
    deletionProtected: group.deletionProtected === true,
    agentAccess: group.agentAccess !== false,
    contextClass: group.contextClass,
    storageOriginCount: group.origins.length,
    navigationPolicy: {
      mode: group.navigationPolicy.mode,
      rules: [...group.navigationPolicy.rules]
    },
    ...(group.pinnedAt ? { pinnedAt: group.pinnedAt } : {})
  }
}

function workspaceNameKey(name: string): string {
  return name.trim().normalize('NFKC').toLowerCase()
}

/** Refuses a workspace name another open or archived workspace has, ignoring case, unless duplicates are allowed. */
export function assertWorkspaceNameAvailable(
  browser: Browser,
  name: string,
  excludeActiveWorkspaceId?: string,
  excludeSavedWorkspaceId?: string,
  allowDuplicateName = false
): void {
  const key = workspaceNameKey(name)
  if (allowDuplicateName) return
  const activeCollision = [...browser.mcpTabGroups.values()].find((workspace) => (
    workspace.id !== excludeActiveWorkspaceId && workspaceNameKey(workspace.name) === key
  ))
  const savedCollision = [...browser.savedTabGroups.values()].find((workspace) => (
    workspace.id !== excludeSavedWorkspaceId && workspaceNameKey(workspace.name) === key
  ))
  const collision = activeCollision ?? savedCollision
  if (collision) throw new LocalizedError('appErrors.workspace.nameTaken', { name })
}
