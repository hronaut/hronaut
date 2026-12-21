import { z } from 'zod'
import { FRAME_OBSERVATION_LIMITS } from '../../../../shared/frame-observation.js'
import { frameObservationResult } from '../../frame-observation-result.js'
import { textResult, toolDescription } from '../../tool-results.js'
import { tabIdSchema, uuidArgumentSchema } from '../../tool-schemas.js'
import { pageObservationSettlement, type PageObservationSettlement } from '../page-observation-settlement.js'
import type { McpToolContext, WorkspaceToolCall } from '../tool-context.js'
import { frameObservationSettlement, type FrameObservationSettlement } from './frame-observation-settlement.js'
import { clearSnapshotBaseline, observationQuality, setSnapshotBaseline, snapshotDelta, snapshotDetails } from '../../../browser/page-snapshots/page-snapshots.js'
import { shadowSnapshot } from '../../../browser/shadow-snapshot/shadow-snapshot.js'

type SnapshotSettlement = FrameObservationSettlement | PageObservationSettlement

export function registerBrowserSnapshot(context: McpToolContext): void {
  const { manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_snapshot',
    {
      description: toolDescription('browser_snapshot'),
      inputSchema: {
        action: z.enum(['capture', 'set-baseline', 'delta', 'clear-baseline', 'assess-quality']).default('capture'),
        tabId: tabIdSchema.optional(),
        maxChars: z.number().int().min(1_000).max(100_000).optional()
          .describe('Size limit for capture or set-baseline.'),
        frameSelector: z.string().trim().min(1).max(512).optional().describe('Unique same-origin iframe directly in the page; capture only.'),
        rootSelector: z.string().trim().min(1).max(512).optional()
          .describe('Unique component to capture or use as the baseline; there is no whole-page fallback. delta reuses it.'),
        shadowHostSelector: z.string().trim().min(1).max(512).optional()
          .describe('Unique element with an open shadow root; capture only. Returns its text, nested open roots and slotted content, without refs. Not with the other options.'),
        baselineId: uuidArgumentSchema.optional()
          .describe('Baseline handle; required by delta.'),
        maxOutputChars: z.number().int().min(1_000).max(50_000).optional()
          .describe('Size limit for delta.'),
        advanceBaseline: z.boolean().optional()
          .describe('Make the new state the baseline after a complete delta; default true.'),
        expectedOrigin: z.string().trim().min(1).max(2_048).optional()
          .describe('Origin or URL the page must match; assess-quality only.'),
        expectedText: z.string().trim().min(1).max(256).optional()
          .describe('Text the page must show; checked by assess-quality, never returned.'),
        expectedSelector: z.string().trim().min(1).max(512).optional()
          .describe('Selector that must be visible; checked by assess-quality, never returned.')
      }
    },
    tabTool('browser_snapshot', async ({ action, tabId, maxChars, baselineId, maxOutputChars, advanceBaseline, expectedOrigin, expectedText, expectedSelector, rootSelector, frameSelector, shadowHostSelector }: {
      action: 'capture' | 'set-baseline' | 'delta' | 'clear-baseline' | 'assess-quality'
      tabId?: string
      maxChars?: number
      rootSelector?: string
      frameSelector?: string
      shadowHostSelector?: string
      baselineId?: string
      maxOutputChars?: number
      advanceBaseline?: boolean
      expectedOrigin?: string
      expectedText?: string
      expectedSelector?: string
    }, call: WorkspaceToolCall<SnapshotSettlement>) => {
      if (shadowHostSelector !== undefined) {
        if (action !== 'capture' || [rootSelector, frameSelector, baselineId, maxOutputChars, advanceBaseline, expectedOrigin, expectedText, expectedSelector].some(option => option !== undefined)) {
          throw new TypeError('shadowHostSelector is supported only for capture, without root, frame, baseline, delta or quality options')
        }
        const capture = await shadowSnapshot(manager, tabId, shadowHostSelector, maxChars)
        return { ...textResult(capture.text), structuredContent: { ...capture } }
      }
      if (frameSelector !== undefined) {
        const settlement = call.settlement
        if (!tabId || !('retain' in settlement)) throw new Error('Frame observation authority unavailable')
        const pending = await manager.frameObservation.capture(tabId, frameSelector, maxChars ?? FRAME_OBSERVATION_LIMITS.defaultChars, call.requireCurrentTarget)
        settlement.retain(pending)
        return frameObservationResult(pending.snapshot)
      }
      if (rootSelector !== undefined && action !== 'capture' && action !== 'set-baseline' && action !== 'delta') {
        throw new TypeError('rootSelector is supported only for capture, set-baseline and delta')
      }
      if (action === 'assess-quality') {
        const assessment = await observationQuality(manager, { tabId, expectedOrigin, expectedText, expectedSelector })
        return { ...textResult(assessment), structuredContent: { ...assessment } }
      }
      if (action === 'set-baseline') {
        const snapshot = await setSnapshotBaseline(manager, tabId, maxChars, rootSelector)
        return { ...textResult(snapshot.text), structuredContent: snapshot }
      }
      if (action === 'delta') {
        if (!baselineId) throw new TypeError('baselineId is required for a snapshot delta')
        const delta = await snapshotDelta(manager, { tabId, baselineId, rootSelector, maxOutputChars, advanceBaseline })
        return { content: [{ type: 'text', text: JSON.stringify(delta) }], structuredContent: delta }
      }
      if (action === 'clear-baseline') {
        const cleared = clearSnapshotBaseline(manager, tabId, baselineId)
        return { ...textResult(cleared), structuredContent: cleared }
      }
      const snapshot = rootSelector === undefined
        ? await snapshotDetails(manager, tabId, maxChars)
        : await snapshotDetails(manager, tabId, maxChars, rootSelector)
      return { ...textResult(snapshot.text), structuredContent: { ...snapshot } }
    }),
    {
      settlement: input => typeof input.frameSelector === 'string' ? frameObservationSettlement(input) : pageObservationSettlement(manager),
      recordsReadiness: input => typeof input.frameSelector !== 'string',
      preservesPresentation: input => typeof input.frameSelector === 'string',
      continuityInspection: () => true
    }
  )
}
