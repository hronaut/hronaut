import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { TAB_DISCOVERY_LIMITS, type TabDiscoverySearch, compactTabDiscovery } from '../../tab-discovery.js'
import { mcpWorkspaceTab, textResult, toolDescription, urlDetailOmitted } from '../../tool-results.js'
import type { McpToolContext, ToolCallSettlement } from '../tool-context.js'
import { getMcpDiscoveryTabs, getMcpGroupState } from '../../../browser/workspace-scope/workspace-scope.js'

// A search result is published only if the workspace, control and capability still hold when the call settles.
function tabDiscoverySettlement() {
  let publication: (() => void) | undefined
  return {
    prepare: call => {
      publication = () => {
        if (call.signal?.aborted) throw new Error('Tab discovery cancelled')
        call.requireCurrentTarget()
      }
    },
    publish: (result: CallToolResult): CallToolResult | undefined => {
      if (result.isError) return undefined
      if (!publication) throw new Error('Tab discovery publication guard is unavailable')
      publication()
      return result // No await after final workspace/control/capability checks.
    }
  } satisfies ToolCallSettlement
}

export function registerBrowserTabs(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tool } = context
  registerWorkspaceTool(
    'browser_tabs',
    { description: toolDescription('browser_tabs'), inputSchema: {
      search: z.object({
        query: z.string().max(TAB_DISCOVERY_LIMITS.queryChars).optional().describe('Terms separated by spaces; each must match the tab’s title or address, ignoring case. Empty lists all.'),
        limit: z.number().int().min(1).max(TAB_DISCOVERY_LIMITS.results).optional().describe('Default 10; output may stop earlier at its size limit.')
      }).strict().optional().describe('Return a compact list of live HTTP(S) tabs instead of the full state. Addresses omit credentials, fragments and recognized secrets; a title is empty until its page confirms it.')
    } },
    tool(async ({ workspaceId, search }: { workspaceId?: string; search?: TabDiscoverySearch }) => {
      const omitUrlDetail = urlDetailOmitted(manager)
      return textResult(search === undefined
        ? getMcpGroupState(manager, workspaceId!).tabs.map(tab => mcpWorkspaceTab(tab, omitUrlDetail))
        : compactTabDiscovery(getMcpDiscoveryTabs(manager, workspaceId!), search, omitUrlDetail))
    }),
    {
      settlement: input => input.search !== undefined ? tabDiscoverySettlement() : undefined,
      tabTarget: 'none',
      continuityInspection: () => true,
      pageOrigins: 'all-tabs'
    }
  )
}
