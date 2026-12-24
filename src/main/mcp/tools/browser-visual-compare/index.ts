import { z } from 'zod'
import type {
  BrowserSavedVisualBaseline, BrowserSavedVisualCompareReport, BrowserVisualCompareReport, BrowserVisualSnapshot
} from '../../../../shared/types.js'
import { titleWithoutUrlDetail, urlWithoutDetail } from '../../../../shared/url-detail.js'
import { toolDescription, urlDetailOmitted } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext } from '../tool-context.js'
import { savedVisualCompare } from '../../../browser/visual-compare/saved-visual-compare.js'
import { visualCompare } from '../../../browser/visual-compare/visual-compare.js'
import { tabBelongsToMcpGroup } from '../../../browser/workspace-scope/workspace-scope.js'
import { cssStatePreviewMarker } from '../../../browser/css-state-preview/browser-css-state-preview.js'

const inputSchema = {
  tabId: tabIdSchema.optional(),
  action: z.enum(['get', 'set-baseline', 'compare', 'clear', 'list']).default('get'),
  name: z.string().trim().min(1).max(100).optional().describe('Keeps the baseline on disk under this name'),
  fullPage: z.boolean().optional().describe('With set-baseline and name: the whole page'),
  threshold: z.number().int().min(0).max(255).optional(),
  settleMs: z.number().int().min(0).max(2_000).optional(),
  clip: z.strictObject({
    x: z.number().finite().min(0), y: z.number().finite().min(0),
    width: z.number().finite().positive(), height: z.number().finite().positive()
  }).optional()
}

export function registerBrowserVisualCompare(context: McpToolContext): void {
  const { client, manager, registerWorkspaceTool, requireActiveCapabilityDispatch, requireAgentWorkspace, tabTool, workspaceAuthorizationError, workspaceLeases } = context
  registerWorkspaceTool(
    'browser_visual_compare',
    {
      description: toolDescription('browser_visual_compare'),
      inputSchema
    },
    tabTool('browser_visual_compare', async ({
      tabId,
      action,
      name,
      fullPage,
      threshold,
      settleMs,
      clip
    }: {
      tabId?: string
      action: 'get' | 'set-baseline' | 'compare' | 'clear' | 'list'
      name?: string
      fullPage?: boolean
      threshold?: number
      settleMs?: number
      clip?: { x: number; y: number; width: number; height: number }
    }, call) => {
      const validateCapture = (): void => {
        if (call.signal?.aborted) throw new Error('Visual comparison was cancelled')
        call.requireCurrentControl()
        call.requireCurrentHumanInput()
        requireActiveCapabilityDispatch('browser_visual_compare', call.input)
        requireAgentWorkspace(call.workspaceId)
        if (call.writeLeaseGeneration) workspaceLeases.require(call.workspaceId, client.id, call.writeLeaseGeneration)
        if (call.tabId && !tabBelongsToMcpGroup(manager, call.workspaceId, call.tabId)) throw workspaceAuthorizationError()
      }
      const captures = action === 'set-baseline' || action === 'compare'
      const previewBefore = captures ? cssStatePreviewMarker(manager, tabId) : undefined
      if (name || action === 'list') {
        const saved = await savedVisualCompare(manager, call.workspaceId, { tabId, action, name, fullPage, threshold, settleMs, clip }, validateCapture)
        const cssStatePreview = captures ? previewBefore ?? cssStatePreviewMarker(manager, tabId) : undefined
        const report = urlDetailOmitted(manager) ? savedReportWithoutUrlDetail(saved.report) : saved.report
        return {
          content: [
            { type: 'text', text: JSON.stringify(cssStatePreview ? { ...report, cssStatePreview } : report, null, 2) },
            ...saved.diffPngs.map(png => ({ type: 'image' as const, data: png.toString('base64'), mimeType: 'image/png' as const }))
          ]
        }
      }
      if (fullPage) throw new Error('A whole-page baseline is kept on disk; provide its name')
      const result = await visualCompare(manager, { tabId, action, threshold, settleMs, clip }, validateCapture)
      const cssStatePreview = captures ? previewBefore ?? cssStatePreviewMarker(manager, tabId) : undefined
      const report = urlDetailOmitted(manager) ? reportWithoutUrlDetail(result.report) : result.report
      return {
        content: [
          { type: 'text', text: JSON.stringify(cssStatePreview ? { ...report, cssStatePreview } : report, null, 2) },
          ...(result.diffPng ? [{ type: 'image' as const, data: result.diffPng.toString('base64'), mimeType: 'image/png' as const }] : [])
        ]
      }
    })
  )
}

/**
 * The report as agents read it when the person chose to keep URL query strings and fragments from them: the page's
 * address and those of both captures as origin and path, and a title that shows the address shortened the same way.
 */
function reportWithoutUrlDetail(report: BrowserVisualCompareReport): BrowserVisualCompareReport & { urlDetail: 'omitted' } {
  const capture = (snapshot?: BrowserVisualSnapshot) => snapshot && { ...snapshot, url: urlWithoutDetail(snapshot.url) }
  return {
    ...report,
    title: titleWithoutUrlDetail(report.title, report.url),
    url: urlWithoutDetail(report.url),
    ...(report.baseline ? { baseline: capture(report.baseline) } : {}),
    ...(report.current ? { current: capture(report.current) } : {}),
    urlDetail: 'omitted'
  }
}

function savedReportWithoutUrlDetail(report: BrowserSavedVisualCompareReport): BrowserSavedVisualCompareReport & { urlDetail: 'omitted' } {
  const shortened = (saved: BrowserSavedVisualBaseline) => ({ ...saved, url: urlWithoutDetail(saved.url) })
  return {
    ...report,
    ...(report.baselines ? { baselines: report.baselines.map(shortened) } : {}),
    ...(report.baseline ? { baseline: shortened(report.baseline) } : {}),
    ...(report.current ? { current: shortened(report.current) } : {}),
    urlDetail: 'omitted'
  }
}
