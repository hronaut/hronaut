export interface BoundedScreenshotSize {
  width: number
  height: number
  scale: number
}

export function boundedScreenshotSize(
  width: number,
  height: number,
  maxWidth?: number,
  maxHeight?: number
): BoundedScreenshotSize {
  const safeWidth = Math.max(1, width)
  const safeHeight = Math.max(1, height)
  const scale = Math.min(
    1,
    maxWidth === undefined ? 1 : maxWidth / safeWidth,
    maxHeight === undefined ? 1 : maxHeight / safeHeight
  )
  return {
    width: Math.max(1, Math.floor(safeWidth * scale)),
    height: Math.max(1, Math.floor(safeHeight * scale)),
    scale
  }
}

export interface ScreenshotLayoutMetrics {
  cssContentSize?: { x?: number; y?: number; width: number; height: number }
  contentSize?: { x?: number; y?: number; width: number; height: number }
  cssVisualViewport?: { zoom?: number }
}

/** Convert a page CSS rectangle to the DIP units expected by CDP capture. */
export function cssScreenshotBounds(
  rectangle: { x?: number; y?: number; width: number; height: number },
  zoom = 1
): { x: number; y: number; width: number; height: number } {
  const bounds = {
    x: (rectangle.x ?? 0) * zoom,
    y: (rectangle.y ?? 0) * zoom,
    width: rectangle.width * zoom,
    height: rectangle.height * zoom
  }
  if (!Number.isFinite(zoom) || zoom <= 0 || !Object.values(bounds).every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) {
    throw new Error('Could not determine a finite screenshot area')
  }
  return bounds
}

/** Page.captureScreenshot clips use DIP, not the CSS units of cssContentSize. */
export function fullPageScreenshotBounds(metrics: ScreenshotLayoutMetrics, nativeZoom = 1): {
  x: number; y: number; width: number; height: number
} {
  const content = metrics.cssContentSize ?? metrics.contentSize
  if (!content) throw new Error('Could not determine the full-page screenshot size')
  const zoom = metrics.cssContentSize ? metrics.cssVisualViewport?.zoom ?? nativeZoom : 1
  return cssScreenshotBounds(content, zoom)
}

/**
 * The most pixels a side of an image a vision model takes: Claude refuses a larger one. A JPEG holds 65,535 at most, and
 * Chromium answers a taller one with no image at all.
 */
export const MAX_MODEL_IMAGE_EDGE = 8_000
export const MAX_JPEG_EDGE = 65_535

/** One part of a full-page screenshot too tall for one image, counted from the top of the page from 1. */
export interface FullPagePart {
  part: number
  parts: number
  /** The part of the page it shows, in the units of the given bounds. */
  y: number
  height: number
}

/**
 * The asked part of a full page whose image would be `pixelHeight` tall, or undefined when it fits one image. Each part
 * is as tall as an image may be, the last one shorter.
 */
export function fullPagePart(bounds: { y: number; height: number }, pixelHeight: number, part = 1): FullPagePart | undefined {
  const parts = Math.max(1, Math.ceil(pixelHeight / MAX_MODEL_IMAGE_EDGE))
  if (part > parts) throw new Error(`The page has ${parts} ${parts === 1 ? 'part' : 'parts'} at this size; ask for a part from 1 to ${parts}`)
  if (parts === 1) return undefined
  const height = bounds.height * MAX_MODEL_IMAGE_EDGE / pixelHeight
  const top = height * (part - 1)
  return { part, parts, y: bounds.y + top, height: Math.min(height, bounds.height - top) }
}
