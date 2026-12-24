import { z } from 'zod'
import { toolDescription } from '../../tool-results.js'
import { tabIdSchema, uuidArgumentSchema } from '../../tool-schemas.js'
import type { McpToolContext, WorkspaceToolCall } from '../tool-context.js'
import { ScreenshotObservations } from './screenshot-observations.js'
import { screenshotSettlement, type ScreenshotSettlement } from './screenshot-settlement.js'
import { trackedViewportScreenshot } from '../../../browser/screenshot-observations/tracked-screenshot.js'
import { screenshot } from '../../../browser/screenshots/screenshots.js'
import { cssStatePreviewMarker } from '../../../browser/css-state-preview/browser-css-state-preview.js'
import { screenshotDetailSchema, screenshotEncoding, type ScreenshotDetail } from './screenshot-detail.js'

const inputSchema = {
  tabId: tabIdSchema.optional(),
  annotateRefs: z.array(z.string().regex(/^e[1-9]\d{0,5}$/)).min(1).max(50).optional(),
  fullPage: z.boolean().optional(),
  part: z.number().int().min(1).max(1_000).optional()
    .describe('Part of a tall fullPage, from 1.'),
  ref: z.string().optional(),
  selector: z.string().optional(),
  clip: z.strictObject({
    x: z.number().int().min(0).max(7680),
    y: z.number().int().min(0).max(7680),
    width: z.number().int().min(1).max(7680),
    height: z.number().int().min(1).max(7680)
  }).optional(),
  format: z.enum(['png', 'jpeg']).optional(),
  quality: z.number().int().min(1).max(100).optional(),
  maxWidth: z.number().int().min(64).max(7680).optional(),
  maxHeight: z.number().int().min(64).max(7680).optional(),
  omitBackground: z.boolean().optional()
    .describe('Transparent PNG of an element, clip or full page: leaves out the white behind the page. Backgrounds the page paints itself stay.'),
  detail: screenshotDetailSchema,
  trackChanges: z.boolean().optional()
    .describe('Plain viewport capture only: also return an observationId to pass as ifChangedSince later.'),
  ifChangedSince: uuidArgumentSchema.optional()
    .describe('Plain viewport capture only: an observationId from this session. Returns no image when the pixels match it.')
}

export function registerBrowserScreenshot(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  // Each MCP session gets its own server, so tracked screenshots never cross sessions.
  const observations = new ScreenshotObservations()
  registerWorkspaceTool(
    'browser_screenshot',
    {
      description: toolDescription('browser_screenshot'),
      inputSchema
    },
    tabTool('browser_screenshot', async (options: {
      annotateRefs?: string[]
      tabId?: string
      fullPage?: boolean
      part?: number
      ref?: string
      selector?: string
      clip?: { x: number; y: number; width: number; height: number }
      format?: 'png' | 'jpeg'
      quality?: number
      maxWidth?: number
      maxHeight?: number
      omitBackground?: boolean
      detail?: ScreenshotDetail
      trackChanges?: boolean
      ifChangedSince?: string
    }, call: WorkspaceToolCall<ScreenshotSettlement>) => {
      const { trackChanges, ifChangedSince, detail, ...requested } = options
      const captureOptions = { ...requested, ...screenshotEncoding(detail ?? 'compact', requested) }
      if (trackChanges || ifChangedSince !== undefined) {
        if (trackChanges === false || captureOptions.fullPage || captureOptions.part !== undefined || captureOptions.ref !== undefined || captureOptions.selector !== undefined || captureOptions.clip || captureOptions.annotateRefs || captureOptions.omitBackground) {
          throw new TypeError('trackChanges and ifChangedSince support plain viewport screenshots only; omit fullPage, ref, selector, clip, omitBackground and annotateRefs, and do not set trackChanges to false')
        }
        const { tabId, format, quality, maxWidth, maxHeight } = captureOptions
        const previewBefore = cssStatePreviewMarker(manager, tabId)
        const capture = await trackedViewportScreenshot(manager, { tabId, format, quality, maxWidth, maxHeight })
        const { report: observation, commit } = observations.observe(call.workspaceId, capture, ifChangedSince)
        call.settlement.retainObservation(commit)
        const cssStatePreview = previewBefore ?? cssStatePreviewMarker(manager, tabId)
        const note = observation.status === 'UNCHANGED'
          ? 'The viewport pixels match that observation, so no image is returned. This does not prove that the page or its state is unchanged, that nothing changed in between, that an action failed or succeeded, or that it may be repeated.'
          : undefined
        return { content: [
          { type: 'text' as const, text: JSON.stringify({ observation, width: capture.pixels.width, height: capture.pixels.height, ...(note ? { note } : {}) }) },
          ...(cssStatePreview ? [{ type: 'text' as const, text: JSON.stringify({ cssStatePreview, note: 'Captured while a forced CSS state was applied; this is not natural page state.' }) }] : []),
          ...(observation.status === 'UNCHANGED' ? [] : [{ type: 'image' as const, data: capture.data.toString('base64'), mimeType: capture.mimeType }])
        ] }
      }
      const previewBefore = cssStatePreviewMarker(manager, options.tabId)
      const image = await screenshot(manager, captureOptions.fullPage ? { part: 1, ...captureOptions } : captureOptions)
      const cssStatePreview = previewBefore ?? cssStatePreviewMarker(manager, options.tabId)
      return { content: [
        ...(image.annotations ? [{ type: 'text' as const, text: JSON.stringify(image.annotations) }] : []),
        ...(image.fullPagePart ? [{ type: 'text' as const, text: JSON.stringify(image.fullPagePart) }] : []),
        ...(cssStatePreview ? [{ type: 'text' as const, text: JSON.stringify({ cssStatePreview, note: 'Captured while a forced CSS state was applied; this is not natural page state.' }) }] : []),
        { type: 'image' as const, data: image.data.toString('base64'), mimeType: image.mimeType }
      ] }
    }),
    { settlement: () => screenshotSettlement(manager), continuityInspection: () => true, publicObserverAllowed: true }
  )
}
