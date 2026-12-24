import type { WebContents } from 'electron'
import { pageScript } from '../../../shared/page-script.js'
import { assertClickTargetEnabled, assertClickTargetUncovered } from '../input-targets/target-checks.js'
import { targetPointScript } from '../page-scripts.js'
import { targetElementInPage, type ActionTarget } from '../page-scripts/target-action.page.js'
import { coveringElementInPage } from '../press-target.page.js'
import { targetDocument } from './page-frames.js'
import { targetCoveredInPage } from './page-frames.page.js'

export interface TargetPoint { x: number; y: number; tag: string }

/** Where the target is in the tab's page for real input, once it is scrolled into view, also when it is in a frame. */
export async function targetPoint(webContents: WebContents, target: ActionTarget): Promise<TargetPoint> {
  const page = targetDocument(webContents, target)
  const point = await page.run(targetPointScript(page.target), false) as TargetPoint
  if (!page.framed) return point
  const placed = await page.place(point)
  assertClickTargetUncovered(placed)
  await page.drawn()
  return { x: placed.x, y: placed.y, tag: String(point.tag).slice(0, 40) }
}

/** As targetPoint, for a real press of a control in a frame: refused when it is disabled or something covers it. */
export async function pressableFramePoint(webContents: WebContents, target: ActionTarget): Promise<TargetPoint> {
  const page = targetDocument(webContents, target)
  assertClickTargetEnabled(await page.run(targetPointScript(page.target, { rejectNativeDisabled: true }), false))
  assertClickTargetUncovered(await page.run(pageScript(targetCoveredInPage, page.target, targetElementInPage, coveringElementInPage), false))
  return targetPoint(webContents, target)
}
