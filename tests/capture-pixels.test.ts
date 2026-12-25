import type { NativeImage } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => ({ createFromBitmap: vi.fn(), createFromBuffer: vi.fn() }))
vi.mock('electron', () => ({ nativeImage: electron }))

import { captureInPixels, imageInPixels, pixelSize } from '../src/main/browser/capture-pixels.js'

interface Capture { width: number; height: number; scaleFactor: number }

/** A capture as Electron 46 returns it: its size in scaled units, its bitmap in pixels. */
function captureOf({ width, height, scaleFactor }: Capture): NativeImage {
  return {
    isEmpty: () => width === 0,
    getScaleFactors: () => [scaleFactor],
    getSize: () => ({ width: Math.floor(width / scaleFactor), height: Math.floor(height / scaleFactor) }),
    toBitmap: () => Buffer.alloc(width * height * 4),
    toPNG: () => Buffer.from(JSON.stringify({ width, height }))
  } as unknown as NativeImage
}

beforeEach(() => {
  electron.createFromBitmap.mockReset().mockImplementation((_bitmap, options) => ({ options }))
  electron.createFromBuffer.mockReset().mockImplementation((png: Buffer) => ({ getSize: () => JSON.parse(png.toString()) as object }))
})

describe('captures in pixels', () => {
  it('leaves a capture at scale 1 and an empty one as they are', () => {
    for (const image of [captureOf({ width: 800, height: 600, scaleFactor: 1 }), captureOf({ width: 0, height: 0, scaleFactor: 2 })]) {
      expect(imageInPixels(image)).toBe(image)
    }
    expect(electron.createFromBitmap).not.toHaveBeenCalled()
  })

  it.each([
    { width: 1600, height: 1200, scaleFactor: 2 },
    { width: 1130, height: 820, scaleFactor: 1.25 },
    { width: 1353, height: 983, scaleFactor: 1.5 },
    { width: 1798, height: 1052, scaleFactor: 1.75 },
    { width: 2703, height: 1953, scaleFactor: 3 },
    { width: 2, height: 2, scaleFactor: 2 }
  ])('passes on every pixel of a $width by $height capture at scale $scaleFactor', (capture) => {
    imageInPixels(captureOf(capture))
    expect(electron.createFromBitmap).toHaveBeenCalledWith(expect.any(Buffer), { width: capture.width, height: capture.height, scaleFactor: 1 })
  })

  it('reads the size from the encoded image when rounding leaves two sizes that fit', () => {
    const capture = { width: 101, height: 100, scaleFactor: 1.75 }
    expect(pixelSize(101 * 100, { width: 57, height: 57 }, 1.75)).toBeUndefined()
    imageInPixels(captureOf(capture))
    expect(electron.createFromBuffer).toHaveBeenCalledOnce()
    expect(electron.createFromBitmap).toHaveBeenCalledWith(expect.any(Buffer), { width: 101, height: 100, scaleFactor: 1 })
  })

  it('wraps a page\'s capturePage, passing its arguments on', async () => {
    const capturePage = vi.fn(async () => captureOf({ width: 200, height: 100, scaleFactor: 2 }))
    const page = { capturePage } as unknown as Parameters<typeof captureInPixels>[0]
    captureInPixels(page)
    const rect = { x: 1, y: 2, width: 100, height: 50 }
    await expect(page.capturePage(rect, { stayHidden: true })).resolves.toEqual({ options: { width: 200, height: 100, scaleFactor: 1 } })
    expect(capturePage).toHaveBeenCalledWith(rect, { stayHidden: true })
  })
})
