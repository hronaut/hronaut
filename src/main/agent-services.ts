import { app } from 'electron'
import { join } from 'node:path'
import { McpCapabilityProfileStore } from './mcp/capability-profile-store.js'
import { AuditReceiptService } from './mcp/audit-receipt-service.js'
import { mcpToolCatalogForSet } from './mcp/server.js'
import type { McpActionTracker } from './mcp/action-tracker.js'
import type { WorkspaceNavigationDecision } from './browser/workspace-navigation-policy.js'
import type { HumanWaitingService } from './mcp/human-waiting-service.js'
import type { TaskRunService } from './mcp/task-run-service.js'
import type { UserAttentionState } from './attention/tray-attention.js'
import { humanWaitingDecisionOpen } from '../shared/human-waiting.js'
import type { BrowserWorkspaceNavigationAuditSource } from '../shared/types.js'

/** The services agents use beside the browser, which the MCP server, the settings and workspace IPC and shutdown read. */
export interface AgentServicesState {
  /** The capability profiles that limit what each agent may do. */
  capabilityProfiles: McpCapabilityProfileStore
  /** The receipts of what agents did in each workspace. */
  auditReceipts: AuditReceiptService
  /** The decisions agents wait on the person for. */
  humanWaiting: HumanWaitingService
  /** The task runs agents record. */
  taskRuns: TaskRunService
}

/** Reads the capability profiles, and loads the code of the decision and task run services, which open their files when used. */
export async function openAgentServices(): Promise<AgentServicesState> {
  const capabilityProfiles = new McpCapabilityProfileStore(join(app.getPath('userData'), 'mcp-capability-profiles.json'))
  const [{ HumanWaitingService }, { HumanWaitingPersistence }, { TaskRunService }, { TaskRunPersistence }] = await Promise.all([
    import('./mcp/human-waiting-service.js'),
    import('./mcp/human-waiting-persistence.js'),
    import('./mcp/task-run-service.js'),
    import('./mcp/task-run-persistence.js'),
    capabilityProfiles.load()
  ])
  return {
    capabilityProfiles,
    auditReceipts: new AuditReceiptService(
      join(app.getPath('userData'), 'audit-receipts'),
      new Set(mcpToolCatalogForSet('complete').filter(tool => tool.name.startsWith('browser_')).map(tool => tool.name))
    ),
    humanWaiting: new HumanWaitingService(new HumanWaitingPersistence(join(app.getPath('userData'), 'human-waiting.json'))),
    taskRuns: new TaskRunService(new TaskRunPersistence(join(app.getPath('userData'), 'task-runs.json')))
  }
}

interface AgentServicesHost {
  /** The opened services. */
  state: AgentServicesState
  /** The agent commands in flight, whose admitted dispatches a changed capability profile invalidates. */
  mcpActionTracker: Pick<McpActionTracker, 'invalidatePendingDispatches'>
  /** The attention request open for the person, which ends with the decision it stands for. */
  userAttention: Pick<UserAttentionState, 'request' | 'decisionId'>
  /** Ends the open attention request. */
  endUserAttention(options: { keepPending: boolean }): void
}

/**
 * What ties the agents' services to the rest of the app: a capability profile that changes invalidates the actions
 * waiting under it, a decision's attention request ends with the decision, each workspace's site access decisions go in
 * its audit receipts, and a closed workspace's receipts are finalized.
 */
export function createAgentServices(host: AgentServicesHost): {
  recordSiteAccess(workspaceId: string, decision: WorkspaceNavigationDecision, source: BrowserWorkspaceNavigationAuditSource): void
  finalizeWorkspaceReceipts(workspaceId: string): void
} {
  host.state.capabilityProfiles.followAuthority(() => host.mcpActionTracker.invalidatePendingDispatches())
  host.state.humanWaiting.onSaved((records) => {
    // A decision's request ends with the decision, however it ends.
    const decisionId = host.userAttention.decisionId
    if (!decisionId || !host.userAttention.request) return
    const record = records.find((candidate) => candidate.id === decisionId)
    if (!record || !humanWaitingDecisionOpen(record.state)) host.endUserAttention({ keepPending: true })
  })

  /** Records a workspace's site access decision in its audit receipts. */
  function recordSiteAccess(workspaceId: string, decision: WorkspaceNavigationDecision, source: BrowserWorkspaceNavigationAuditSource): void {
    host.state.auditReceipts.recordSiteAccess(workspaceId, decision, source)
  }

  /** Finalizes a closed workspace's audit receipts after the operation that closed it. */
  function finalizeWorkspaceReceipts(workspaceId: string): void {
    // Closing can itself be part of an active browser operation. Finalize
    // asynchronously so that operation can write its reserved outcome first.
    void Promise.resolve().then(() => host.state.auditReceipts.stop(workspaceId)).catch(() => {
      console.error('[audit] Failed to finalize receipts for a closed workspace.')
    })
  }

  return { recordSiteAccess, finalizeWorkspaceReceipts }
}
