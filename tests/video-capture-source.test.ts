import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VideoCaptureResult } from '../src/main/browser/video-recorder.js'

const encoder = vi.hoisted(() => ({
  opened: 0, closed: 0, listens: 0, refuseListen: false,
  begun: undefined as { width: number; height: number } | undefined,
  /** When the tab's newest frame came, and whether it was taken. */
  drew: undefined as number | undefined,
  ended: false,
  requests: [] as { from: 'tab' | 'copy'; since?: number; still?: boolean; key: boolean }[]
}))
/** Whether the main window shows the tab, and how many recordings keep it drawn when it does not. */
const drawing = vi.hoisted(() => ({ shown: true, held: 0 }))

vi.mock('../src/main/browser/video-recording/video-encoder-window.js', () => ({
  openVideoEncoderWindow: () => {
    encoder.opened += 1
    return {
      ready: Promise.resolve(),
      begin: async (width: number, height: number) => { encoder.begun = { width, height } },
      listen: async () => {
        encoder.listens += 1
        if (encoder.refuseListen) throw new Error('Timeout starting video source')
      },
      take: async (since: number, still: boolean, key: boolean) => {
        encoder.requests.push({ from: 'tab', since, still, key })
        if (encoder.ended) return 'ended'
        if (encoder.drew === undefined || encoder.drew < since) return null
        encoder.drew = undefined
        return { data: Buffer.from('tab').toString('base64'), key, codec: 'vp8' }
      },
      picture: async (_url: string, key: boolean) => {
        encoder.requests.push({ from: 'copy', key })
        return { data: Buffer.from('copy').toString('base64'), key, codec: 'vp8' }
      },
      close: () => { encoder.closed += 1 }
    }
  }
}))
vi.mock('../src/main/browser/renderable-tab/renderable-tab.js', () => ({
  withRenderableTab: (_browser: unknown, _tab: unknown, operation: () => Promise<unknown>) => operation()
}))
vi.mock('../src/main/browser/page-drawing/page-drawing.js', () => ({
  keepPageDrawn: () => {
    drawing.held += 1
    return () => { drawing.held -= 1 }
  },
  pageDrawnOutOfSight: () => drawing.held > 0 && !drawing.shown,
  pageShownInWindow: () => drawing.shown
}))
vi.mock('../src/main/browser/browser-core.js', () => ({
  findTab: (browser: { tabs: Map<string, unknown> }, id: string) => browser.tabs.get(id)
}))

const { videoCaptureSource } = await import('../src/main/browser/video-recording/video-capture-source.js')

/** A shown, awake tab at https://a.test whose copies the test answers. */
function page() {
  const state = {
    loading: false, copies: 0,
    copySize: { width: 2400, height: 1200 }, bounds: { x: 0, y: 0, width: 1200, height: 600 }
  }
  const tab = {
    id: 'tab', url: 'https://a.test/', mcpGroupId: undefined, sleeping: false, pageLifecycleState: 'active', navigationGeneration: 1,
    view: { getVisible: () => true, getBounds: () => state.bounds },
    webContents: {
      isDestroyed: () => false,
      isCrashed: () => false,
      isLoadingMainFrame: () => state.loading,
      capturePage: async () => {
        state.copies += 1
        const image = { getSize: () => state.copySize, resize: () => image, toJPEG: () => Buffer.from('jpeg') }
        return image
      }
    }
  }
  const browser = {
    destroyed: false, browserContentOccluded: false,
    tabs: new Map([['tab', tab]])
  }
  return { state, tab, browser }
}

const shows = (result: VideoCaptureResult): string | null => result && result !== 'unchanged' ? Buffer.from(result.data).toString() : result

describe('video capture source', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'Date'] })
    Object.assign(encoder, { opened: 0, closed: 0, listens: 0, refuseListen: false, begun: undefined, drew: undefined, ended: false, requests: [] })
    Object.assign(drawing, { shown: true, held: 0 })
  })
  afterEach(() => { vi.useRealTimers() })

  const source = (fake: ReturnType<typeof page>) =>
    videoCaptureSource(fake.browser as never, fake.tab as never, 'https://a.test', undefined)
  /** A recording of a drawn tab whose own frames arrive. */
  const started = async (fake: ReturnType<typeof page>) => {
    const capture = source(fake)
    await capture.prepare!()
    expect(shows(await capture())).toBe('copy')
    vi.advanceTimersByTime(10)
    // Asks for the tab's frames, which are there from the next sample on.
    expect(await capture()).toBe('unchanged')
    vi.advanceTimersByTime(10)
    return capture
  }

  it('starts with a copy at the page\'s own size within the limits, then takes the frames Chromium draws', async () => {
    const fake = page()
    const capture = await started(fake)
    expect(encoder.begun).toEqual({ width: 1920, height: 960 })
    encoder.drew = Date.now()
    expect(await capture()).toMatchObject({ width: 1920, height: 960, codec: 'vp8', key: false })
    expect(await capture()).toBe('unchanged')
    expect(fake.state.copies).toBe(1)
    expect(encoder.opened).toBe(1)
    // Only the first frame has to stand alone.
    expect(encoder.requests.map(request => request.key)).toEqual([true, false, false])
  })

  it('copies a new document that drew nothing since it loaded instead of repeating the page it replaced', async () => {
    const fake = page()
    const capture = await started(fake)
    encoder.drew = Date.now()
    expect(shows(await capture())).toBe('tab')
    fake.tab.navigationGeneration = 2
    fake.state.loading = true
    expect(await capture()).toBeNull()
    // Drawn while the new page loads, so possibly still the old one.
    vi.advanceTimersByTime(50)
    encoder.drew = Date.now()
    expect(await capture()).toBeNull()
    vi.advanceTimersByTime(50)
    fake.state.loading = false
    expect(shows(await capture())).toBe('copy')
    // The copy shows the new document, so it repeats until the page draws again.
    expect(await capture()).toBe('unchanged')
    vi.advanceTimersByTime(10)
    encoder.drew = Date.now()
    expect(shows(await capture())).toBe('tab')
  })

  it('starts anew after a frame it encoded but could not keep, since the next ones would build on it', async () => {
    const fake = page()
    const capture = await started(fake)
    encoder.drew = Date.now()
    const taking = capture()
    fake.tab.navigationGeneration = 2
    expect(await taking).toBeNull()
    vi.advanceTimersByTime(100)
    encoder.drew = Date.now()
    expect(await capture()).toMatchObject({ key: true })
    expect(encoder.requests.at(-1)).toMatchObject({ from: 'tab', key: true })
  })

  it('keeps a tab nobody sees drawn while it is recorded, and takes only frames drawn since it moved', async () => {
    const fake = page()
    const capture = await started(fake)
    for (const shown of [false, true]) {
      encoder.drew = Date.now()
      vi.advanceTimersByTime(100)
      drawing.shown = shown
      expect(await capture()).toBe('unchanged')
      encoder.drew = Date.now()
      expect(shows(await capture())).toBe('tab')
    }
    expect(fake.state.copies).toBe(1)
    expect(drawing.held).toBe(1)
    capture.release?.()
    expect(drawing.held).toBe(0)
  })

  it('refuses a tab covered in the window, and goes on with one drawn out of sight', async () => {
    const fake = page()
    const capture = await started(fake)
    fake.browser.browserContentOccluded = true
    await expect(capture()).rejects.toThrow('uncovered')
    drawing.shown = false
    encoder.drew = Date.now()
    expect(shows(await capture())).toBe('tab')
  })

  it('goes on with copies when the tab\'s frames cannot start or end, and asks for them again later', async () => {
    const fake = page()
    encoder.refuseListen = true
    const capture = await started(fake)
    vi.advanceTimersByTime(100)
    expect(shows(await capture())).toBe('copy')
    expect(encoder.listens).toBe(1)
    encoder.refuseListen = false
    vi.advanceTimersByTime(1000)
    await capture()
    expect(encoder.listens).toBe(2)
    encoder.ended = true
    vi.advanceTimersByTime(100)
    expect(shows(await capture())).toBe('copy')
    vi.advanceTimersByTime(1000)
    await capture()
    expect(encoder.listens).toBe(3)
  })

  it('gives no frame between copies once a copy found the page loading', async () => {
    const fake = page()
    drawing.shown = false
    const capture = source(fake)
    expect(shows(await capture())).toBe('copy')
    vi.advanceTimersByTime(10)
    expect(await capture()).toBe('unchanged')
    vi.advanceTimersByTime(100)
    const copying = capture()
    fake.state.loading = true
    expect(await copying).toBeNull()
    vi.advanceTimersByTime(30)
    fake.state.loading = false
    // The copy that found the page loading was 30 ms ago, so this sample makes no copy and has no frame to repeat.
    expect(await capture()).toBeNull()
    expect(encoder.listens).toBe(0)
  })

  it('checks a resumed recording against the view and copy size it started with', async () => {
    const fake = page()
    const first = await started(fake)
    first.release?.()
    expect(encoder.closed).toBe(1)
    await expect(first()).rejects.toThrow()
    const resumed = source(fake)
    resumed.continueFrom?.(first)
    fake.state.bounds = { ...fake.state.bounds, width: 1000 }
    await expect(resumed()).rejects.toThrow('Restore the original viewport size before resuming')
    fake.state.bounds = { ...fake.state.bounds, width: 1200 }
    fake.state.copySize = { width: 1920, height: 1080 }
    await expect(resumed()).rejects.toThrow('Restore the original viewport size before resuming')
    fake.state.copySize = { width: 2400, height: 1200 }
    vi.advanceTimersByTime(100)
    expect(await resumed()).toMatchObject({ key: true, width: 1920, height: 960 })
  })
})
