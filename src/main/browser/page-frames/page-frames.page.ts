import type { CoveringElement, CoveringElementOf } from '../press-target.page.js'
import type { ActionTarget } from '../page-scripts/target-action.page.js'

/** Where a point of the document in a frame is in the page around the frame, and what covers it there. */
export type FramePoint = { x: number; y: number } & Partial<CoveringElement>

/**
 * Runs in the page around a frame: where a point of the frame's document is in this page, and what lies over the frame
 * there. Without a point it scrolls the frame into view first and gives the frame's own place. Null when the ref no
 * longer names a frame.
 */
export function framePointInPage(
  frame: ActionTarget,
  point: { x: number; y: number } | null,
  elementOf: (target: ActionTarget) => Element | null,
  coveringElement: CoveringElementOf
): FramePoint | null {
  const element = elementOf(frame)
  if (!(element instanceof HTMLElement) || !element.matches('iframe,frame')) return null
  if (!point) element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  const rect = element.getBoundingClientRect()
  const style = getComputedStyle(element)
  const scaleX = element.offsetWidth ? rect.width / element.offsetWidth : 1
  const scaleY = element.offsetHeight ? rect.height / element.offsetHeight : 1
  const x = rect.left + (element.clientLeft + parseFloat(style.paddingLeft) + (point?.x ?? 0)) * scaleX
  const y = rect.top + (element.clientTop + parseFloat(style.paddingTop) + (point?.y ?? 0)) * scaleY
  if (!point) return { x, y }
  let hit = document.elementFromPoint(x, y)
  for (let depth = 0; hit?.shadowRoot && depth < 64; depth++) {
    const inner = hit.shadowRoot.elementFromPoint(x, y)
    if (!inner || inner === hit) break
    hit = inner
  }
  if (!hit || hit === element) return { x, y }
  // The name of what covers the frame comes from the shared check, which looks at more of the frame than this point.
  return { x, y, coveredBy: coveringElement(element)?.coveredBy ?? hit.tagName.toLowerCase().slice(0, 40) }
}

/** Runs in the document of the target: what covers it there, or null. */
export function targetCoveredInPage(
  target: ActionTarget,
  elementOf: (target: ActionTarget) => Element | null,
  coveringElement: CoveringElementOf
): CoveringElement | null {
  const element = elementOf(target)
  return element && coveringElement(element)
}

/** Runs in a page: waits until what it scrolled to is drawn, or for `limitMs` where the page draws nothing. */
export function drawnInPage(limitMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, limitMs)
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}
