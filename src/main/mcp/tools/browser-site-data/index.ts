import { z } from 'zod'
import type { SiteDataType } from '../../server.js'
import { textResult } from '../../tool-results.js'
import type { McpToolContext } from '../tool-context.js'

const inputSchema = {
  action: z.enum(['inspect', 'clear', 'load-state']).default('inspect'),
  origin: z.string().trim().min(1).describe('Explicit HTTP or HTTPS website origin or URL.'),
  dataTypes: z.array(z.enum(['cookies-and-storage', 'cache', 'history'])).max(3).optional()
    .describe('Required for clear. Cookies and storage may sign the user out; open pages are not reloaded.'),
  path: z.string().min(1).max(4_096).optional()
    .describe('Required for load-state: absolute path of a JSON file saved by Playwright storageState.')
}

export function registerBrowserSiteData(context: McpToolContext): void {
  const { registerWorkspaceTool, siteData, tool } = context
  registerWorkspaceTool(
    'browser_site_data',
    { inputSchema },
    tool(async ({ workspaceId, action, origin, dataTypes, path }: {
      workspaceId?: string
      action: 'inspect' | 'clear' | 'load-state'
      origin: string
      dataTypes?: SiteDataType[]
      path?: string
    }) => {
      if (action === 'inspect') return textResult(await siteData.inspect(workspaceId!, origin))
      if (action === 'load-state') {
        if (!path) throw new TypeError('path must name the storage state file to load')
        return textResult(await siteData.loadState(workspaceId!, origin, path))
      }
      if (!dataTypes?.length) throw new TypeError('dataTypes must select at least one category to clear')
      return textResult(await siteData.clear(workspaceId!, origin, [...new Set(dataTypes)]))
    }),
    { tabTarget: 'none' }
  )
}
