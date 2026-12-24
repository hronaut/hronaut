import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { AGENT_AVATAR_VISIBLE_LIMIT, type AgentPresence } from '../../../../shared/agent-presence.js'
import { attentionWorkspaceId } from '../../../../shared/attention-requests.js'
import type { UserAttentionRequest } from '../../../../shared/types.js'
import { keyedPinnedWorkspaces } from '../../../../shared/workspace-shortcuts.js'
import { attentionReasonText } from '../agents/agent-attention-reason.js'
import type { StripTab, StripWorkspace } from '../tabs/useTabStripModel.js'

interface WorkspaceHeaderTextOptions {
  tabs: Readonly<Ref<readonly StripTab[]>>
  workspaces: Readonly<Ref<readonly StripWorkspace[]>>
  attentionRequests(): readonly UserAttentionRequest[]
  isCollapsed(workspaceId: string): boolean
  tabCount(workspaceId: string): number
  agents(workspaceId: string): ReadonlyArray<Pick<AgentPresence, 'name' | 'state'>>
  platform(): string | undefined
  formatNumber(value: number): string
}

const AGENT_STATE_KEYS: Record<AgentPresence['state'], string> = { idle: 'idle', working: 'working', 'needs-you': 'needsYou' }

/** What a workspace's header in the tab strip says to tooltips and screen readers: its tabs, key, agents and who needs you. */
export function useWorkspaceHeaderText(options: WorkspaceHeaderTextOptions) {
  const { t } = useI18n({ useScope: 'global' })

  // Why the agent needs you, as the tab and workspace tooltips say it.
  function attentionLine(request: UserAttentionRequest): string {
    return t('shell.tabs.agentAttentionReason', { reason: attentionReasonText(t, request.reason, request.humanWaitingDecisionId !== undefined) })
  }

  /** What agents wait for on this tab, a line for each request; undefined when none does. */
  function tabAttention(tabId: string): string | undefined {
    return options.attentionRequests().filter((request) => request.tabId === tabId).map(attentionLine).join('\n') || undefined
  }

  // The requests of each workspace, also while the person has folded it or is in another one.
  const waiting = computed(() => {
    const requests = new Map<string | undefined, UserAttentionRequest[]>()
    for (const request of options.attentionRequests()) {
      const workspaceId = attentionWorkspaceId(request, options.tabs.value)
      requests.set(workspaceId, [...(requests.get(workspaceId) ?? []), request])
    }
    return requests
  })

  function workspaceNeedsYou(groupId: string): boolean {
    return waiting.value.has(groupId)
  }

  function tabGroupLabelName(workspace: StripWorkspace): string {
    const count = options.tabCount(workspace.id)
    const key = options.isCollapsed(workspace.id) ? 'runtime.tabs.expandAria' : 'runtime.tabs.collapseAria'
    const name = t(key, { name: workspace.name, count: options.formatNumber(count) }, count)
    return workspaceNeedsYou(workspace.id) ? `${name}, ${t('shell.tabs.needsYou')}` : name
  }

  function tabGroupAgentsDescription(workspaceId: string): string {
    const agents = options.agents(workspaceId)
    if (!agents.length) return ''
    const names = agents.slice(0, AGENT_AVATAR_VISIBLE_LIMIT).map((agent) => t('shell.tabs.groupAgent', {
      name: agent.name || t('shell.agents.unnamed'),
      state: t(`shell.agentCard.states.${AGENT_STATE_KEYS[agent.state]}`)
    }))
    // The rest are counted, as the avatars do.
    if (agents.length > AGENT_AVATAR_VISIBLE_LIMIT) names.push(`+${options.formatNumber(agents.length - AGENT_AVATAR_VISIBLE_LIMIT)}`)
    return t('shell.tabs.groupAgents', { agents: names.join(', ') })
  }

  // The first nine pinned workspaces in the rail have a key each: Alt with their number, Control on macOS.
  const pinnedWorkspaceKeys = computed(() => {
    const modifier = options.platform() === 'darwin' ? 'Control' : 'Alt'
    return new Map(keyedPinnedWorkspaces(options.workspaces.value).map((group, index) => [group.id, `${modifier}+${index + 1}`]))
  })

  function tabGroupLabelDescription(workspace: StripWorkspace): string | undefined {
    const reason = waiting.value.get(workspace.id)?.map(attentionLine).join('\n')
    const key = pinnedWorkspaceKeys.value.get(workspace.id)
    const pinned = workspace.pinnedAt ? (key ? t('shell.tabs.pinnedWorkspaceKey', { key }) : t('shell.tabs.pinnedWorkspace')) : ''
    return [reason, pinned, tabGroupAgentsDescription(workspace.id), workspace.description].filter(Boolean).join('\n\n') || undefined
  }

  return { tabAttention, workspaceNeedsYou, tabGroupLabelName, tabGroupLabelDescription }
}
