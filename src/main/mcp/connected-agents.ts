import type { AgentPresence } from '../../shared/agent-presence.js'
import { strongerAgentState, type ConnectedAgent } from '../../shared/agent-status.js'
import type { HomeWorkspaceActivity } from '../../shared/home.js'
import { agentColorIndex, agentInitials } from '../../shared/agent-identity.js'
import { sanitizeAgentName } from './agent-presence.js'
import type { McpClientActivity } from './http-server.js'

/**
 * Each connected agent once, from the sessions that count as connected, by their presence key, and the agents seen in
 * each open workspace. An agent still waiting for you stays although its session is gone.
 */
export function connectedAgents(
  sessions: ReadonlyArray<{ key: string; client: McpClientActivity }>,
  presence: Record<string, AgentPresence[]>
): ConnectedAgent[] {
  const seen = new Map<string, { state: ConnectedAgent['state']; avatar: AgentPresence; workspaceIds: string[] }>()
  for (const [workspaceId, agents] of Object.entries(presence)) {
    for (const agent of agents) {
      const known = seen.get(agent.clientKey)
      // Only the workspaces where it has its strongest state, which Home names under that state.
      if (known && agent.state === known.state) known.workspaceIds.push(workspaceId)
      else if (!known || strongerAgentState(known.state, agent.state) !== known.state) {
        seen.set(agent.clientKey, { state: agent.state, avatar: known?.avatar ?? agent, workspaceIds: [workspaceId] })
      }
    }
  }
  const agents: ConnectedAgent[] = []
  for (const { key, client } of sessions) {
    if (!client.initializedAt) continue
    const known = seen.get(key)
    const name = known?.avatar.name ?? sanitizeAgentName(client.name)
    agents.push({
      key,
      name,
      initial: known?.avatar.initial ?? agentInitials(name),
      colorIndex: known?.avatar.colorIndex ?? agentColorIndex(name),
      state: known?.state ?? 'idle',
      workspaceIds: known?.workspaceIds ?? [],
      ...(client.version ? { version: client.version } : {}),
      connectedAt: client.initializedAt
    })
  }
  const listed = new Set(agents.map((agent) => agent.key))
  for (const [key, { state, avatar, workspaceIds }] of seen) {
    if (state === 'needs-you' && !listed.has(key)) {
      agents.push({ key, name: avatar.name, initial: avatar.initial, colorIndex: avatar.colorIndex, state, workspaceIds })
    }
  }
  return agents
}

/** What agents are doing in each open workspace they are in: the leading agent's state and step, and who is there. */
export function workspaceActivity(presence: Record<string, AgentPresence[]>): Record<string, HomeWorkspaceActivity> {
  const activity: Record<string, HomeWorkspaceActivity> = {}
  for (const [workspaceId, agents] of Object.entries(presence)) {
    const leading = agents[0]
    if (!leading) continue
    activity[workspaceId] = {
      state: leading.state,
      agentKeys: agents.map((agent) => agent.clientKey),
      step: leading.step,
      ...(leading.target ? { target: leading.target } : {})
    }
  }
  return activity
}
