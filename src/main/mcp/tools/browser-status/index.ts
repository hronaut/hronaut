import { mcpWorkspaceState, textResult, urlDetailOmitted } from '../../tool-results.js'
import type { McpToolContext } from '../tool-context.js'
import { getMcpGroupState, tabBelongsToMcpGroup } from '../../../browser/workspace-scope/workspace-scope.js'

export function registerBrowserStatus(context: McpToolContext): void {
  const { getUserAttentions, manager, registerWorkspaceTool, tool } = context
  registerWorkspaceTool(
    'browser_status',
    { inputSchema: {} },
    tool(async ({ workspaceId }: { workspaceId?: string }) => {
      // The newest of the workspace's own requests; the ones of other workspaces stay unseen.
      const visibleAttention = getUserAttentions().findLast((attention) => (
        (attention.workspaceId === workspaceId
          && (attention.tabId === undefined || tabBelongsToMcpGroup(manager, workspaceId!, attention.tabId)))
        || (attention.workspaceId === undefined
          && attention.tabId !== undefined
          && tabBelongsToMcpGroup(manager, workspaceId!, attention.tabId))
      )) ?? null
      return textResult({ ...mcpWorkspaceState(getMcpGroupState(manager, workspaceId!), urlDetailOmitted(manager)), userAttention: visibleAttention })
    }),
    {
      recordsReadiness: () => true,
      tabTarget: 'none',
      continuityInspection: () => true,
      pageOrigins: 'all-tabs',
      whilePaused: () => 'needs-running-tab'
    }
  )
}
