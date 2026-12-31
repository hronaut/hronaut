import { z } from 'zod'
import { textResult, toolDescription } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext } from '../tool-context.js'
import { sequencedConsoleMessages } from '../../../browser/console-messages/console-messages.js'

const inputSchema = {
  tabId: tabIdSchema.optional(),
  level: z.enum(['debug', 'info', 'warning', 'error']).optional(),
  since: z.number().int().min(0).optional()
    .describe('Only entries with a higher sequence: those logged after, and those repeated since.'),
  limit: z.number().int().min(1).max(500).optional().describe('At most this many entries, the newest ones.'),
  clear: z.boolean().optional()
}

export function registerBrowserConsole(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_console',
    {
      description: toolDescription('browser_console'),
      inputSchema
    },
    tabTool('browser_console', async ({ tabId, level, since = 0, limit = 500, clear }: {
      tabId?: string; level?: string; since?: number; limit?: number; clear?: boolean
    }) => {
      const messages = sequencedConsoleMessages(manager, tabId, clear)
        .filter(message => message.sequence > since && (!level || message.level === level))
      return textResult(messages.slice(-limit))
    })
  )
}
