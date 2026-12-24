import { VIDEO_LIMITS, type EncodedVideoFrame } from '../../../shared/video.js'
import { captureStableVideoImage } from '../video-capture.js'
import { LocalizedError } from '../../localized-error.js'
import type { VideoCapture, VideoCaptureResult, VideoCaptureSizes } from '../video-recorder.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { findTab } from '../browser-core.js'
import { keepPageDrawn, pageDrawnOutOfSight, pageShownInWindow } from '../page-drawing/page-drawing.js'
import { withRenderableTab } from '../renderable-tab/renderable-tab.js'
import { openVideoEncoderWindow, type VideoEncoderWindow } from './video-encoder-window.js'

/** Until a page's frames arrive it is copied, which costs the main process ~30 ms, so not more often. */
const COPY_INTERVAL_MS = 1000 / 12

/** Frames that could not start or that ended are asked for again after this. */
const LISTEN_RETRY_MS = 1000

const COPY_JPEG_QUALITY = 95

interface PageSize { width: number; height: number }

const even = (value: number): number => Math.max(2, Math.floor(value / 2) * 2)

/** The size of frames for a picture this large: at most the recording's limits, never larger than the picture. */
function frameSize(width: number, height: number): PageSize {
  const scale = Math.min(1, VIDEO_LIMITS.width / width, VIDEO_LIMITS.height / height)
  return { width: even(width * scale), height: even(height * scale) }
}

/**
 * The frames of one recording. A hidden page of Hronaut's receives the tab's frames from Chromium as they are drawn and
 * encodes them, so the main process only collects encoded bytes. A tab behind another one or in the tray is kept drawn
 * out of sight meanwhile. The page is copied for its first frame and while no frames arrive. A sample with nothing newly
 * drawn repeats the last frame; one whose frame was drawn for a page still loading or replaced has none, so a long
 * load pauses the recording as a gap. Frames come only while the tab stays awake, running and not covered by
 * Hronaut's own overlays, at its origin, in its workspace and at its first viewport size.
 */
export function videoCaptureSource(browser: Browser, tab: BrowserTab, origin: string, workspaceId: string | undefined): VideoCapture {
  // The size of the page's view while it is drawn, the copied image's size, and the size of the recording's frames, each
  // fixed by its first frame and kept across a pause, so a resume checks against the sizes it started with.
  const sizes: VideoCaptureSizes = {}
  let encoder: VideoEncoderWindow | undefined
  let released = false
  let letPageRest: (() => void) | undefined
  let begun = false
  let frames: 'off' | 'starting' | 'on' = 'off'
  let framesFailedAt = -Infinity
  // The document generation shown to the encoder, and since when its page is loaded and drawn: older frames may show
  // the page before it.
  let settled: { generation: number; drawn: ReturnType<typeof drawnIn>; at: number } | undefined
  // The document generation the last frame showed, so a repeat never stands in for another document's page.
  let shownGeneration: number | undefined
  // A frame the recording did not get leaves the next ones undecodable, so the next one starts anew.
  let needsKey = true
  let copiedAt = 0
  let lastCopyAt = -Infinity
  let lastCopyEmpty = false

  const checkTab = (message: string): void => {
    if (browser.destroyed || findTab(browser, tab.id) !== tab || tab.mcpGroupId !== workspaceId || tab.webContents.isDestroyed()) {
      throw new LocalizedError('video.errors.tabUnavailable')
    }
    if (!/^https?:/.test(tab.url) || new URL(tab.url).origin !== origin || tab.sleeping || tab.pageLifecycleState !== 'active'
      || tab.webContents.isCrashed() || (browser.browserContentOccluded && pageShownInWindow(browser, tab))) {
      throw new Error(message)
    }
  }
  const sameSize = (fixed: PageSize | undefined, { width, height }: PageSize): PageSize => {
    if (fixed && (width !== fixed.width || height !== fixed.height)) throw new Error('Restore the original viewport size before resuming')
    return fixed ?? { width, height }
  }
  /** Where the page is drawn now; undefined while it moves between the two windows or a tab just opened has no view yet. */
  const drawnIn = (): 'window' | 'out-of-sight' | undefined => {
    if (pageDrawnOutOfSight(browser, tab)) return 'out-of-sight'
    return pageShownInWindow(browser, tab) && tab.view.getVisible() ? 'window' : undefined
  }
  const current = (generation: number): boolean => generation === tab.navigationGeneration && !tab.webContents.isLoadingMainFrame()
  // The last frame again, while it still shows the page: not before the first frame, or once another document replaced it.
  const repeat = (): VideoCaptureResult => shownGeneration === tab.navigationGeneration ? 'unchanged' : null
  const took = (frame: EncodedVideoFrame, generation: number): VideoCaptureResult => {
    checkTab('The tab changed during capture')
    if (!current(generation)) return null
    needsKey = false
    shownGeneration = generation
    return { data: Buffer.from(frame.data, 'base64'), key: frame.key, codec: frame.codec, ...sizes.frame! }
  }

  const open = (): VideoEncoderWindow => {
    if (released) throw new Error('The recording no longer captures')
    return encoder ??= openVideoEncoderWindow(tab.webContents)
  }
  // Asks for the tab's frames without waiting: until they arrive the tab is copied, so a busy page never stalls a sample.
  const listen = (window: VideoEncoderWindow): void => {
    if (frames !== 'off' || performance.now() - framesFailedAt < LISTEN_RETRY_MS) return
    frames = 'starting'
    window.listen().then(() => { frames = 'on' }, () => {
      frames = 'off'
      framesFailedAt = performance.now()
    })
  }

  const byCopy = async (window: VideoEncoderWindow): Promise<VideoCaptureResult> => {
    // Between copies the last frame repeats, unless the last copy found the page loading or replaced.
    if (performance.now() - lastCopyAt < COPY_INTERVAL_MS) return lastCopyEmpty ? null : repeat()
    lastCopyAt = performance.now()
    const startedAt = Date.now()
    const generation = tab.navigationGeneration
    const image = await captureStableVideoImage(
      () => withRenderableTab(browser, tab, () => tab.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true })),
      () => tab.navigationGeneration,
      () => tab.webContents.isLoadingMainFrame()
    )
    checkTab('The tab changed during capture')
    lastCopyEmpty = !image
    if (!image) return null
    const size = image.getSize()
    sizes.copy = sameSize(sizes.copy, size)
    sizes.frame ??= frameSize(size.width, size.height)
    if (!begun) {
      await window.begin(sizes.frame.width, sizes.frame.height)
      begun = true
    }
    const picture = size.width === sizes.frame.width && size.height === sizes.frame.height ? image : image.resize({ ...sizes.frame, quality: 'best' })
    const key = needsKey
    needsKey = true
    const frame = await window.picture(`data:image/jpeg;base64,${picture.toJPEG(COPY_JPEG_QUALITY).toString('base64')}`, key)
    copiedAt = startedAt
    return took(frame, generation)
  }

  const capture: VideoCapture = async () => {
    checkTab('Keep the recording tab awake and uncovered at its original origin')
    const generation = tab.navigationGeneration
    if (tab.webContents.isLoadingMainFrame()) {
      settled = undefined
      return null
    }
    const drawn = drawnIn()
    if (settled?.generation !== generation || settled.drawn !== drawn) settled = { generation, drawn, at: Date.now() }
    if (drawn) sizes.view = sameSize(sizes.view, tab.view.getBounds())
    const window = open()
    if (drawn && begun) listen(window)
    if (!drawn || !begun || frames !== 'on') return byCopy(window)
    const key = needsKey
    needsKey = true
    const frame = await window.take(Math.max(settled.at, copiedAt), shownGeneration === generation, key)
    if (frame && frame !== 'ended') return took(frame, generation)
    needsKey = key
    if (frame === 'ended') {
      frames = 'off'
      framesFailedAt = performance.now()
      return byCopy(window)
    }
    // A document that drew no frame of its own since it loaded is copied, so the page it replaced is not repeated.
    return shownGeneration === generation && current(generation) ? repeat() : byCopy(window)
  }
  capture.prepare = async () => {
    const window = open()
    // Drawn for as long as it is recorded, also behind another tab and while Hronaut is in the tray.
    letPageRest ??= keepPageDrawn(browser, tab)
    await window.ready
  }
  capture.release = () => {
    released = true
    letPageRest?.()
    encoder?.close()
    encoder = undefined
  }
  capture.sizes = sizes
  // A resume's capture checks the page against the sizes the recording started with.
  capture.continueFrom = previous => { Object.assign(sizes, previous.sizes) }
  return capture
}
