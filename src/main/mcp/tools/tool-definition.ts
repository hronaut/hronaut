import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import type { McpToolSet } from '../../../shared/mcp-tool-sets.js'
import type { McpCapabilityOperationClass } from '../capability-profile-contracts.js'

/** What a tool states about itself, in its folder's definition.ts, which runs nothing of the browser or the server. */
interface ToolDefinitionInput {
  name: string
  title: string
  category: 'Session' | 'Navigation' | 'Interaction' | 'Inspection' | 'Wallet'
  description: string
  /** The smallest tool set that has the tool; every larger one has it too. */
  toolSet: McpToolSet
  /**
   * What a call does, for capability profiles, write leases and how an interrupted call is reported: 'read' when the
   * tool changes nothing, which also makes it read-only to clients, or else the kind of change it makes.
   */
  access: McpCapabilityOperationClass
  /** The actions that do something else than `access` says, most often the ones that only read. */
  actionAccess?: Readonly<Record<string, McpCapabilityOperationClass>>
  /** The action a call that names none takes. */
  actionWithoutName?: (input: Record<string, unknown>) => string
  /** The tool may change or remove what is there, not only add to it. */
  destructive?: boolean
  /** Calling the tool again with the same input changes nothing more. */
  idempotent?: boolean
  /** Whether the tool deals with websites; it does unless this says false. */
  openWorld?: boolean
}

export interface ToolDefinition extends Pick<ToolDefinitionInput,
  'name' | 'title' | 'category' | 'description' | 'toolSet' | 'access' | 'actionAccess' | 'actionWithoutName'> {
  /** The hints clients get, from what the tool states. */
  annotations: Required<Pick<ToolAnnotations, 'readOnlyHint' | 'destructiveHint' | 'idempotentHint' | 'openWorldHint'>>
}

export function defineTool({ destructive = false, idempotent = false, openWorld = true, ...tool }: ToolDefinitionInput): ToolDefinition {
  const readOnlyHint = tool.access === 'read'
  return {
    ...tool,
    annotations: { readOnlyHint, destructiveHint: destructive, idempotentHint: readOnlyHint || idempotent, openWorldHint: openWorld }
  }
}
