import { nativeImage, type NativeImage, type WebContents } from 'electron'

/**
 * Makes a page's captures count in pixels. From Electron 46 a capture carries the display's scale: at 200% its size,
 * crop and resize are in half as many units as it has pixels, while its bitmap and encoded bytes still hold every
 * pixel. Hronaut measures, crops and encodes captures in pixels, so each one is passed on at scale 1. Electron 45
 * captures are already that, and so is any capture on a display at 100%.
 */
export function captureInPixels(page: Pick<WebContents, 'capturePage'>): void {
  const capturePage = page.capturePage.bind(page)
  page.capturePage = async (...args: Parameters<typeof capturePage>) => imageInPixels(await capturePage(...args))
}

export function imageInPixels(image: NativeImage): NativeImage {
  if (image.isEmpty()) return image
  const scaleFactor = Math.max(...image.getScaleFactors())
  if (scaleFactor === 1) return image
  const bitmap = image.toBitmap({ scaleFactor })
  const size = pixelSize(bitmap.length / 4, image.getSize(), scaleFactor)
    ?? nativeImage.createFromBuffer(image.toPNG({ scaleFactor })).getSize()
  return nativeImage.createFromBitmap(bitmap, { ...size, scaleFactor: 1 })
}

/**
 * The width and height of a bitmap with this many pixels, whose size in scaled units lost up to a unit to rounding.
 * Undefined when more than one size fits, as 100 by 101 and 101 by 100 can at 175%.
 */
export function pixelSize(
  pixels: number, scaled: { width: number; height: number }, scaleFactor: number
): { width: number; height: number } | undefined {
  const fits = (length: number, scaledLength: number): boolean => Math.abs(length / scaleFactor - scaledLength) < 1
  const sizes: { width: number; height: number }[] = []
  for (let width = Math.max(1, Math.floor((scaled.width - 1) * scaleFactor)); width <= (scaled.width + 1) * scaleFactor; width += 1) {
    const height = pixels / width
    if (Number.isInteger(height) && fits(width, scaled.width) && fits(height, scaled.height)) sizes.push({ width, height })
  }
  return sizes.length === 1 ? sizes[0] : undefined
}
