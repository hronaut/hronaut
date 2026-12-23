import { textResult, toolDescription } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext } from '../tool-context.js'
import { qualityAudit } from '../../../browser/page-audits/quality-audit.js'

const inputSchema = { tabId: tabIdSchema.optional() }

export function registerBrowserQualityAudit(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_quality_audit',
    {
      description: toolDescription('browser_quality_audit'),
      inputSchema
    },
    tabTool('browser_quality_audit', async ({ tabId }: { tabId?: string }) =>
      textResult(await qualityAudit(manager, tabId)))
  )
}
