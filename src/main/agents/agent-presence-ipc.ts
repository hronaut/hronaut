import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import type { McpHttpServer } from '../mcp/server.js'
import {
  parseAgentStepHistoryRequest,
  type AgentPresenceSnapshot,
  type AgentStepHistoryEntry
} from '../../shared/agent-presence.js'
import { AGENT_PRESENCE_IPC } from '../../shared/ipc/agent-presence.js'

interface AgentPresenceIpcHost {
  /** Admits only the main window's shell document, not a detached panel window. */
  assertMainShellSender: SenderCheck
  /** The agents in each open workspace; the revision increases only when the list changes. */
  agentPresenceSnapshot(): AgentPresenceSnapshot
  mcpServer(): Pick<McpHttpServer, 'getAgentStepHistory'> | null
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerAgentPresenceIpc(ipcMain: Pick<TypedIpcMain, 'handle'>, host: AgentPresenceIpcHost): void {
  ipcMain.handle(AGENT_PRESENCE_IPC.get, host.assertMainShellSender, (): AgentPresenceSnapshot => {
    return host.agentPresenceSnapshot()
  })
  ipcMain.handle(AGENT_PRESENCE_IPC.steps, host.assertMainShellSender, (_event, value: unknown): AgentStepHistoryEntry[] | null => {
    const request = parseAgentStepHistoryRequest(value)
    return host.mcpServer()?.getAgentStepHistory(request.clientKey, request.workspaceId, request.known) ?? null
  })
}
