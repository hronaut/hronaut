import { z } from 'zod'
import { reconciliationRequestSchema, tabIdSchema } from '../../tool-schemas.js'

/** The fields browser_click takes besides the workspace and review fields every workspace tool adds. */
export const browserClickInputShape = {
  tabId: tabIdSchema.optional(),
  ref: z.string().optional(),
  selector: z.string().optional(),
  x: z.number().finite().min(0).max(100_000).optional()
    .describe('Viewport CSS pixels, with y and without ref or selector.'),
  y: z.number().finite().min(0).max(100_000).optional()
    ,
  button: z.enum(['left', 'right']).optional()
    .describe('right opens a page-authored context menu, on Linux only. Needs native=true, tabId and one ref or selector on the already active, visible, input-locked tab at default zoom; choosing an item is a separate call.'),
  doubleClick: z.boolean().optional()
    .describe('Two native clicks and a dblclick event.'),
  native: z.boolean().optional()
    .describe('Dispatch trusted native pointer and mouse events at one ref or selector. Use only when the default click does nothing.'),
  modifiers: z.array(z.enum(['Shift', 'Control', 'Meta', 'ControlOrMeta'])).min(1).max(3).optional()
    .describe('Keys held for this click, such as Shift to extend a selection or ControlOrMeta (Meta on macOS, else Control) to add to it or open a link in a background tab. Needs native=true and one ref or selector; not with doubleClick, button right or dialogs. Control is rejected on macOS. The page gets no key events.'),
  dialogAction: z.enum(['accept', 'dismiss']).optional(),
  promptText: z.string().max(4096).optional(),
  waitForRequestsMs: z.number().int().min(100).max(30_000).optional()
    .describe('After the click, wait at most this long until the requests that started since have ended, and return them as requestsAfterClick.'),
  reportChanges: z.boolean().optional()
    .describe('Return what a snapshot shows differently after the click as changesAfterClick, with refs for new controls. Not with button right.'),
  postcondition: z.object({
    expectedOrigin: z.string().max(2048).describe('Exact HTTP(S) origin after the click.'),
    accountSelector: z.string().trim().min(1).max(256).describe('Unique selector of the account marker.'),
    expectedAccount: z.string().trim().min(1).max(512).describe('Its exact text; kept out of receipts.'),
    stateSelector: z.string().trim().min(1).max(256).describe('Unique selector of the resulting state.'),
    expectedText: z.string().max(512).describe('Its exact text; kept out of receipts.'),
    timeoutMs: z.number().int().min(250).max(30_000).default(10_000),
    maxAttempts: z.number().int().min(1).max(5).default(4),
    initialDelayMs: z.number().int().min(50).max(5_000).default(250)
  }).strict().optional().describe('Read the result back after the click, with backoff and without clicking again. Needs an active action-receipt run.'),
  reconciliation: reconciliationRequestSchema.optional().describe('Check the record right before the click. Same target and desired state as postcondition; a missing, stale, ambiguous or already satisfied target prevents the click.')
}
