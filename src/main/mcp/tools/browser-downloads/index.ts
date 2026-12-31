import { z } from 'zod'
import { textResult } from '../../tool-results.js'
import type { McpToolContext } from '../tool-context.js'

const inputSchema = {
  action: z.enum(['list', 'cancel', 'clear', 'pause', 'resume', 'retry']).optional(),
  downloadId: z.string().optional()
}

export function registerBrowserDownloads(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tool } = context
  registerWorkspaceTool(
    'browser_downloads',
    { inputSchema },
    tool(async ({ workspaceId, action, downloadId }: {
      workspaceId?: string
      action?: 'list' | 'cancel' | 'clear' | 'pause' | 'resume' | 'retry'
      downloadId?: string
    }) =>
      textResult(manager.downloadController.manageWorkspaceDownloads(workspaceId!, action ?? 'list', downloadId))
    ),
    { tabTarget: 'none' }
  )
}
