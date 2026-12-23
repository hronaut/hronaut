import { z } from 'zod'
import { toolDescription } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext, WorkspaceToolCall } from '../tool-context.js'
import { newAgentTab } from '../../../browser/new-tabs/open-new-tab.js'
import { assertAgentMayOpen, navigatePage } from '../../../browser/page-navigation/page-navigation.js'
import { type PageRead, pageLoadResult, pageReadInputSchema, pageReadSettlement } from '../page-load-result.js'

const inputSchema = { url: z.string().min(1), tabId: tabIdSchema.optional(), ...pageReadInputSchema }

export function registerBrowserNavigate(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_navigate',
    {
      description: toolDescription('browser_navigate'),
      inputSchema
    },
    tabTool('browser_navigate', async ({ url, tabId, read, maxChars }: { url: string; tabId?: string; read?: PageRead; maxChars?: number },
      call: WorkspaceToolCall<unknown>) => {
      await navigatePage(manager, url, tabId)
      return pageLoadResult(context, call, { read, maxChars })
    }),
    {
      settlement: input => pageReadSettlement(manager, input),
      stepTarget: input => ({ url: input.url }),
      publicObserverAllowed: true,
      openMissingTab: async (input, workspaceId) => {
        // An address the workspace may not open is refused before a tab opens for it.
        assertAgentMayOpen(manager, workspaceId, String(input.url))
        let openedTabId: string | undefined
        await newAgentTab(manager, { mcpGroupId: workspaceId, focus: false }, (tabId) => { openedTabId = tabId })
        if (!openedTabId) throw new Error('The workspace has no tabs and one could not be opened. Open one with browser_new_tab.')
        return openedTabId
      }
    }
  )
}
