import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { AGENT_AVATAR_VISIBLE_LIMIT, type AgentPresence } from '../../../../shared/agent-presence.js'
import type { UserAttentionRequest } from '../../../../shared/types.js'
import { keyedPinnedWorkspaces } from '../../../../shared/workspace-shortcuts.js'
import { attentionReasonText } from '../agents/agent-attention-reason.js'
import type { StripTab, StripWorkspace } from '../tabs/useTabStripModel.js'

interface WorkspaceHeaderTextOptions {
  tabs: Readonly<Ref<readonly StripTab[]>>
  workspaces: Readonly<Ref<readonly StripWorkspace[]>>
  userAttention(): UserAttentionRequest | null | undefined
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
  const attentionLine = computed(() => {
    const request = options.userAttention()
    return request
      ? t('shell.tabs.agentAttentionReason', { reason: attentionReasonText(t, request.reason, request.humanWaitingDecisionId !== undefined) })
      : ''
  })

  // A request names its tab when it has one; that tab's workspace is the one
  // waiting, even when the person has folded it or moved to another workspace.
  function workspaceNeedsYou(groupId: string): boolean {
    const request = options.userAttention()
    if (!request) return false
    if (request.tabId) return options.tabs.value.some((tab) => tab.id === request.tabId && tab.mcpGroupId === groupId)
    return request.workspaceId === groupId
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
    const reason = workspaceNeedsYou(workspace.id) ? attentionLine.value : ''
    const key = pinnedWorkspaceKeys.value.get(workspace.id)
    const pinned = workspace.pinnedAt ? (key ? t('shell.tabs.pinnedWorkspaceKey', { key }) : t('shell.tabs.pinnedWorkspace')) : ''
    return [reason, pinned, tabGroupAgentsDescription(workspace.id), workspace.description].filter(Boolean).join('\n\n') || undefined
  }

  return { attentionLine, workspaceNeedsYou, tabGroupLabelName, tabGroupLabelDescription }
}
