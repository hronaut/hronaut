import { z } from 'zod'
import { closedTabWaitResult, errorResult, textResult, toolDescription } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext } from '../tool-context.js'
import { waitForCondition, type WaitCondition } from '../wait-condition.js'

const inputSchema = {
  tabId: tabIdSchema.optional(),
  text: z.union([
    z.string().min(1).max(1_000),
    z.array(z.string().min(1).max(1_000)).min(1).max(20)
  ]).optional()
    .describe('Until this text, or any of up to 20, is visible. Give one condition: text, textGone, ref, selector or urlPattern.'),
  textGone: z.string().min(1).max(1_000).optional()
    .describe('Until this text is gone.'),
  ref: z.string().min(1).max(100).optional()
    .describe('Until this element is in the given state.'),
  selector: z.string().min(1).max(2_000).optional()
    .describe('As ref, by CSS selector.'),
  state: z.enum(['attached', 'detached', 'visible', 'hidden']).optional()
    .describe('For ref or selector; default visible.'),
  urlPattern: z.string().trim().min(1).max(2_048).optional()
    .describe('Until the full page URL matches this wildcard pattern, route changes in the page included.'),
  timeoutMs: z.number().int().min(1).max(60_000).optional()
}

export function registerBrowserWait(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_wait',
    {
      description: toolDescription('browser_wait'),
      inputSchema
    },
    tabTool('browser_wait', async ({ tabId, timeoutMs, ...condition }: WaitCondition & { tabId?: string; timeoutMs?: number }) => {
      try {
        const { met, detail } = await waitForCondition(manager, condition, tabId, timeoutMs)
        return met ? textResult(detail) : errorResult(new Error(detail))
      } catch (error) {
        const closedTabResult = closedTabWaitResult(error)
        if (closedTabResult) return closedTabResult
        throw error
      }
    }),
    { waitsOnTab: true }
  )
}
