import { boundedScreenshotSize, fullPageScreenshotBounds, type ScreenshotLayoutMetrics } from '../../../shared/screenshot.js'
import { snapshotDeltaInvalidationReason } from '../../../shared/snapshot-delta.js'
import type { Browser } from '../browser.js'
import { findTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { withDebugger } from '../debugger-lease/debugger-lease.js'
import { captureTabPage } from '../element-comments/comment-marks.js'
import { dismissAgentPointer } from '../agent-pointer/agent-pointer.js'
import { screenshotPixelRatio } from '../screenshots/screenshot-scale.js'
import { captureClip } from '../screenshots/screenshots.js'

const MAX_WIDTH = 1_920
/** The height of one part, small enough that comparing it does not hold the app up. */
const PART_HEIGHT = 2_000
/** The tallest page compared: past it the rest is left out and the report says so. */
const MAX_HEIGHT = 40_000

export interface FullPageCapture {
  capturedAt: string
  url: string
  /** The whole page's size in image pixels, before the part past the limit is left out. */
  width: number
  pageHeight: number
  /** How many image pixels one unit of the page's layout takes. */
  scale: number
  images: Buffer[]
}

/** Captures the tab's whole page as PNGs of at most 2,000 pixels each from its top, at most 1,920 pixels wide. */
export async function captureFullPage(browser: Browser, tab: BrowserTab, settleMs: number): Promise<FullPageCapture> {
  const context = browser.snapshotDeltaContext(tab)
  const assertCurrent = (): void => {
    if (findTab(browser, tab.id) !== tab || tab.webContents.isDestroyed()
      || snapshotDeltaInvalidationReason(context, browser.snapshotDeltaContext(tab))) {
      throw new Error('The page changed while the visual capture was pending. Capture it again.')
    }
  }
  return captureTabPage(browser, tab, async () => {
    const { webContents } = tab
    await dismissAgentPointer(webContents)
    if (settleMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, settleMs))
    assertCurrent()
    return withDebugger(browser, webContents, async () => {
      const bounds = async () => {
        const metrics = await webContents.debugger.sendCommand('Page.getLayoutMetrics') as ScreenshotLayoutMetrics
        return fullPageScreenshotBounds(metrics, webContents.getZoomFactor())
      }
      const page = await bounds()
      const pixelRatio = screenshotPixelRatio(browser, tab)
      const size = boundedScreenshotSize(page.width * pixelRatio, page.height * pixelRatio, MAX_WIDTH)
      const scale = pixelRatio * size.scale
      const images: Buffer[] = []
      for (let top = 0; top < Math.min(size.height, MAX_HEIGHT); top += PART_HEIGHT) {
        const height = Math.min(PART_HEIGHT, size.height - top, MAX_HEIGHT - top)
        const clip = { x: page.x, y: page.y + top / scale, width: page.width, height: height / scale, scale: size.scale }
        images.push(Buffer.from(await captureClip(webContents, clip, 'png', 100), 'base64'))
        assertCurrent()
      }
      const after = await bounds()
      if (after.width !== page.width || after.height !== page.height) {
        throw new Error('The page changed its size while it was captured, such as by loading more content. Capture it again once it is complete.')
      }
      return {
        capturedAt: new Date().toISOString(), url: webContents.getURL() || tab.url,
        width: size.width, pageHeight: size.height, scale, images
      }
    })
  }, 'surface')
}
