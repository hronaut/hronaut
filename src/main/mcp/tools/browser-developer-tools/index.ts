import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { callDeveloperTool, listDeveloperTools } from '../../../browser/developer-tools/developer-tools.js'
import { toolDescription } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext } from '../tool-context.js'

// A page's tools and results are its own data, so the text is compact JSON: indenting it could multiply its size.
const compactTextResult = (value: Record<string, unknown>): CallToolResult =>
  ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value })

const NOT_FOUND_ADVICE: Record<string, string> = {
  TOOL_NOT_FOUND: 'The page has no such tool now. Use action list.',
  TOOL_AMBIGUOUS: 'Several groups have a tool of this name. Give group too.',
  ELEMENT_NOT_FOUND: 'Give the element as {"ref":"e12"} with a ref from a fresh browser_snapshot.'
}

export function registerBrowserDeveloperTools(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_developer_tools',
    {
      description: toolDescription('browser_developer_tools'),
      inputSchema: {
        action: z.enum(['list', 'call']).default('list'),
        tabId: tabIdSchema.optional(),
        toolName: z.string().min(1).max(128).optional().describe('Exact tool name from action=list; required for call.'),
        group: z.string().min(1).max(128).optional().describe('Group from action=list, needed only when several groups have a tool of that name.'),
        arguments: z.record(z.string(), z.unknown()).optional()
          .describe('JSON object for the tool. A parameter whose schema has x-mcp-type HTMLElement takes {"ref":"e12"} from browser_snapshot.'),
        timeoutMs: z.number().int().min(1).max(120_000).default(30_000).describe('How long to wait for the tool.')
      }
    },
    tabTool('browser_developer_tools', async ({ action, tabId, toolName, group, arguments: toolArguments, timeoutMs }: {
      action: 'list' | 'call'
      tabId?: string
      toolName?: string
      group?: string
      arguments?: Record<string, unknown>
      timeoutMs: number
    }, call) => {
      if (action === 'list') return compactTextResult(await listDeveloperTools(manager, tabId, call.signal))
      if (!toolName) throw new TypeError('toolName is required for a call')
      const input = toolArguments ?? {}
      if (JSON.stringify(input).length > 64_000) throw new TypeError('The arguments exceed the 64,000 character limit')
      const result = await callDeveloperTool(manager, {
        tabId, toolName, arguments: input, timeoutMs, ...(group ? { group } : {}), ...(call.signal ? { signal: call.signal } : {})
      })
      const advice = NOT_FOUND_ADVICE[String(result.status)]
      return { ...compactTextResult({ ...result, ...(advice ? { nextAction: advice } : {}) }), ...(result.status === 'TOOL_RETURNED' ? {} : { isError: true }) }
    }),
    { continuityInspection: input => input.action !== 'call' }
  )
}
