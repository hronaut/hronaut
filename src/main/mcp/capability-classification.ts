// What an MCP tool call does, from its tool's definition: the one answer that capability profiles, write leases,
// continuity, audit receipts and the report of an interrupted call all use.
import type { McpCapabilityOperationClass } from './capability-profile-contracts.js'
import { toolDefinition } from './tool-catalog.js'
import type { ToolDefinition } from './tools/tool-definition.js'

export function mcpCapabilityAction(toolName: string, input: Record<string, unknown>): string | undefined {
  return typeof input.action === 'string' ? input.action : toolDefinition(toolName).actionWithoutName?.(input)
}

export function mcpCapabilityOperationClass(toolName: string, input: Record<string, unknown>): McpCapabilityOperationClass {
  const { access, actionAccess } = toolDefinition(toolName)
  const action = mcpCapabilityAction(toolName, input)
  // The action is the caller's text, so only the definition's own entries count, never a name every object has.
  return action !== undefined && actionAccess && Object.hasOwn(actionAccess, action) ? actionAccess[action]! : access
}

/** The actions of a tool that only read, when the tool has others that change something. */
export function readActionsOf({ actionAccess = {} }: ToolDefinition): string[] {
  return Object.keys(actionAccess).filter(action => actionAccess[action] === 'read')
}
