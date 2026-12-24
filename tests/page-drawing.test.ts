import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => {
  const windows: PageWindow[] = []
  class PageWindow {
    destroyed = false
    readonly contentView = contentView()
    constructor(readonly options: Record<string, unknown>) { windows.push(this) }
    private closed: (() => void) | undefined
    once(_event: 'closed', listener: () => void): void { this.closed = listener }
    destroy(): void { this.destroyed = true; this.closed?.() }
  }
  /** Like Electron's, a view added to one window leaves the one it was in. */
  const owners = new Map<unknown, { children: unknown[] }>()
  function contentView() {
    const content = {
      children: [] as unknown[],
      addChildView(view: unknown, index?: number) {
        owners.get(view)?.children.splice(owners.get(view)!.children.indexOf(view), 1)
        owners.set(view, content)
        content.children.splice(index ?? content.children.length, 0, view)
      },
      removeChildView(view: unknown) {
        if (!content.children.includes(view)) return
        content.children.splice(content.children.indexOf(view), 1)
        owners.delete(view)
      }
    }
    return content
  }
  return { PageWindow, windows, contentView }
})
vi.mock('electron', () => ({ BaseWindow: electron.PageWindow }))
type Listener = { frame(): void; stopped(reason: string): void }
/** The page's readers, as the screencast that several features share keeps them. */
const screencast = vi.hoisted(() => ({ readers: new Map<unknown, Set<Listener>>(), started: 0 }))
vi.mock('../src/main/browser/page-screencast/page-screencast.js', () => ({
  subscribePageScreencast: async (_browser: unknown, webContents: unknown, _settings: unknown, listener: Listener) => {
    const readers = screencast.readers.get(webContents) ?? new Set<Listener>()
    screencast.readers.set(webContents, readers.add(listener))
    screencast.started += 1
    return () => { readers.delete(listener) }
  }
}))

import type { Browser } from '../src/main/browser/browser.js'
import type { BrowserTab } from '../src/main/browser/browser-tab.js'
import { drawPageDuringCall } from '../src/main/browser/page-drawing/agent-call-drawing.js'
import {
  AGENT_DRAWING_LINGER_MS,
  disposePageDrawing,
  forgetPageDrawing,
  keepPageDrawn,
  pageDrawnOutOfSight,
  pageTakesNativeInput,
  reconcilePageDrawing,
  whenPagePresents
} from '../src/main/browser/page-drawing/page-drawing.js'

function fakeTab(id: string) {
  const webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    setBackgroundThrottling: vi.fn()
  })
  const readers = () => screencast.readers.get(webContents) ?? new Set<Listener>()
  const page = {
    readers,
    frame: () => { for (const reader of readers()) reader.frame() },
    endScreencast: () => { for (const reader of readers()) { readers().delete(reader); reader.stopped('debugger-detached') } }
  }
  const view = { id: `${id}-view`, setVisible: vi.fn(), getVisible: () => true }
  const tab = { id, view, webContents, sleeping: false, pageLifecycleState: 'active' } as unknown as BrowserTab
  return { tab, page, webContents }
}

/** A window that shows one tab, with another behind it. */
function fixture() {
  const front = fakeTab('front')
  const behind = fakeTab('behind')
  const shown = { visible: true, minimized: false }
  const window = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    isVisible: () => shown.visible,
    isMinimized: () => shown.minimized,
    getNormalBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    contentView: electron.contentView()
  })
  window.contentView.addChildView(front.tab.view)
  const browser = {
    destroyed: false,
    window,
    tabs: new Map([[front.tab.id, front.tab], [behind.tab.id, behind.tab]]),
    activeTabId: front.tab.id as string | null,
    splitView: null,
    browserContentOccluded: false,
    splitViewContains: () => false,
    layout: vi.fn()
  }
  const toTray = (): void => { shown.visible = false; window.emit('hide') }
  const fromTray = (): void => { shown.visible = true; window.emit('show') }
  return { browser: browser as unknown as Browser & { activeTabId: string | null }, window, front, behind, shown, toTray, fromTray }
}

const openWindows = () => electron.windows.filter((window) => !window.destroyed)

describe('drawing pages out of sight', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    electron.windows.length = 0
  })
  afterEach(() => { vi.useRealTimers() })

  it('draws a page behind the shown one in a window that is never shown, until it is let go', async () => {
    const { browser, behind } = fixture()
    const release = keepPageDrawn(browser, behind.tab)

    expect(electron.windows).toHaveLength(1)
    expect(electron.windows[0]!.options).toMatchObject({ show: false, width: 1440, height: 900, focusable: false, skipTaskbar: true })
    expect(electron.windows[0]!.contentView.children).toEqual([behind.tab.view])
    // Chromium looks at whether the page shows only as the setting changes.
    expect(behind.webContents.setBackgroundThrottling.mock.calls).toEqual([[true], [false]])
    expect(behind.page.readers().size).toBe(1)

    release()
    release()
    expect(openWindows()).toHaveLength(0)
    expect(behind.webContents.setBackgroundThrottling).toHaveBeenLastCalledWith(true)
    // Also when the screencast had not started yet.
    await vi.advanceTimersByTimeAsync(0)
    expect(behind.page.readers().size).toBe(0)
  })

  it('has the page count as shown again each time it goes somewhere, until it is let go', () => {
    const { browser, behind } = fixture()
    const release = keepPageDrawn(browser, behind.tab)
    behind.webContents.setBackgroundThrottling.mockClear()
    // Another site, or a page after a crash, has a new renderer, which would draw nothing. Playwright's focus emulation
    // hides that from the integration tests.
    behind.webContents.emit('did-navigate')
    expect(behind.webContents.setBackgroundThrottling.mock.calls).toEqual([[true], [false]])

    release()
    behind.webContents.emit('did-navigate')
    expect(behind.webContents.setBackgroundThrottling).toHaveBeenLastCalledWith(true)
    expect(behind.webContents.listenerCount('did-navigate')).toBe(0)
  })

  it('gives the page a new window as it goes somewhere on macOS, where a captured page would draw slowly', () => {
    vi.stubGlobal('process', Object.create(process, { platform: { value: 'darwin' } }))
    const { browser, behind } = fixture()
    const release = keepPageDrawn(browser, behind.tab)
    behind.webContents.emit('did-navigate')
    expect(electron.windows.map((window) => window.destroyed)).toEqual([true, false])
    expect(electron.windows[1]!.contentView.children).toEqual([behind.tab.view])

    // The first window going was closed by the move, not by quitting, so the next page still gets one.
    release()
    expect(openWindows()).toHaveLength(0)
    keepPageDrawn(browser, behind.tab)
    expect(openWindows()).toHaveLength(1)
    vi.unstubAllGlobals()
  })

  it('leaves a page alone once quitting closed its window, and opens no other', async () => {
    const { browser, behind } = fixture()
    keepPageDrawn(browser, behind.tab)
    await vi.advanceTimersByTimeAsync(0)
    electron.windows[0]!.destroy()
    expect(behind.page.readers().size).toBe(0)

    // The shell still lays out while the main window closes after it.
    reconcilePageDrawing(browser)
    keepPageDrawn(browser, behind.tab)()
    expect(electron.windows).toHaveLength(1)
  })

  it('closes the windows of pages with the main window, for which quitting would wait', () => {
    const { browser, window, behind } = fixture()
    keepPageDrawn(browser, behind.tab)
    window.emit('closed')
    expect(openWindows()).toHaveLength(0)
    keepPageDrawn(browser, behind.tab)
    expect(electron.windows).toHaveLength(1)
  })

  it('takes the frames again with the next call once the screencast ended', () => {
    const { browser, behind } = fixture()
    keepPageDrawn(browser, behind.tab)
    const started = screencast.started
    behind.page.endScreencast()
    expect(behind.page.readers().size).toBe(0)
    keepPageDrawn(browser, behind.tab)
    keepPageDrawn(browser, behind.tab)
    expect(behind.page.readers().size).toBe(1)
    expect(screencast.started).toBe(started + 1)
    expect(electron.windows).toHaveLength(1)
  })

  it('leaves a page the window shows where it is', () => {
    const { browser, front } = fixture()
    keepPageDrawn(browser, front.tab)()
    expect(electron.windows).toHaveLength(0)
    expect(front.webContents.setBackgroundThrottling).not.toHaveBeenCalled()
  })

  it('goes on drawing the shown page while the window is in the tray, and gives it back as the window shows', () => {
    const { browser, window, front, toTray, fromTray } = fixture()
    const toast = { id: 'toast' }
    window.contentView.addChildView(toast)
    keepPageDrawn(browser, front.tab)

    toTray()
    expect(openWindows()).toHaveLength(1)
    expect(window.contentView.children).toEqual([toast])

    fromTray()
    expect(openWindows()).toHaveLength(0)
    expect(window.contentView.children).toEqual([front.tab.view, toast])
    expect(browser.layout).toHaveBeenCalled()

    toTray()
    expect(openWindows()).toHaveLength(1)
  })

  it('draws a page again that selecting its tab moved into the window in the tray', () => {
    const { browser, window, behind, toTray } = fixture()
    toTray()
    keepPageDrawn(browser, behind.tab)
    browser.activeTabId = behind.tab.id
    window.contentView.addChildView(behind.tab.view)
    reconcilePageDrawing(browser)

    expect(openWindows()).toHaveLength(1)
    expect(openWindows()[0]!.contentView.children).toEqual([behind.tab.view])
  })

  it('draws each page in a window of its own', () => {
    const { browser, front, behind, toTray } = fixture()
    toTray()
    keepPageDrawn(browser, front.tab)
    keepPageDrawn(browser, behind.tab)
    expect(openWindows().map((window) => window.contentView.children)).toEqual([[front.tab.view], [behind.tab.view]])
  })

  it('does not draw a sleeping tab or a frozen page', () => {
    const { browser, behind } = fixture()
    behind.tab.sleeping = true
    keepPageDrawn(browser, behind.tab)()
    behind.tab.sleeping = false
    behind.tab.pageLifecycleState = 'frozen'
    keepPageDrawn(browser, behind.tab)()
    expect(electron.windows).toHaveLength(0)
  })

  it('tells who waits once the page presents a frame', () => {
    const { browser, behind } = fixture()
    keepPageDrawn(browser, behind.tab)
    const presented = vi.fn()
    const stopped = vi.fn()
    whenPagePresents(browser, behind.tab, presented)
    whenPagePresents(browser, behind.tab, stopped)()
    expect(presented).not.toHaveBeenCalled()

    behind.page.frame()
    behind.page.frame()
    expect(presented).toHaveBeenCalledOnce()
    expect(stopped).not.toHaveBeenCalled()
    whenPagePresents(browser, behind.tab, stopped)
    expect(stopped).toHaveBeenCalledOnce()
  })

  it('stops drawing the page of a tab that closes, and every page as the browser stops', () => {
    const { browser, front, behind, toTray } = fixture()
    toTray()
    const release = keepPageDrawn(browser, front.tab, 1_000)
    keepPageDrawn(browser, behind.tab)
    forgetPageDrawing(browser, front.tab)
    expect(openWindows()).toHaveLength(1)
    disposePageDrawing(browser)
    expect(openWindows()).toHaveLength(0)
    release()
    vi.runAllTimers()
    expect(electron.windows).toHaveLength(2)
  })

  it('draws a page through an agent\'s calls and a moment after the last', () => {
    const { browser, behind } = fixture()
    const call = (activityId: string, phase: 'started' | 'finished') => drawPageDuringCall(browser, behind.tab, { activityId, phase } as never)
    call('first', 'started')
    call('second', 'started')
    call('first', 'finished')
    vi.advanceTimersByTime(AGENT_DRAWING_LINGER_MS)
    expect(pageDrawnOutOfSight(browser, behind.tab)).toBe(true)

    call('second', 'finished')
    vi.advanceTimersByTime(AGENT_DRAWING_LINGER_MS - 1)
    call('third', 'started')
    call('third', 'finished')
    vi.advanceTimersByTime(AGENT_DRAWING_LINGER_MS - 1)
    expect(pageDrawnOutOfSight(browser, behind.tab)).toBe(true)
    expect(electron.windows).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(pageDrawnOutOfSight(browser, behind.tab)).toBe(false)
  })

  it('takes native input for the uncovered shown page, and in the tray for a page drawn for its agent', () => {
    const { browser, front, behind, shown, toTray } = fixture()
    keepPageDrawn(browser, behind.tab)
    expect(pageTakesNativeInput(browser, front.tab)).toBe(true)
    expect(pageTakesNativeInput(browser, behind.tab)).toBe(false)
    browser.browserContentOccluded = true
    expect(pageTakesNativeInput(browser, front.tab)).toBe(false)

    toTray()
    expect(pageTakesNativeInput(browser, behind.tab)).toBe(true)
    expect(pageTakesNativeInput(browser, front.tab)).toBe(false)
    shown.visible = true
    shown.minimized = true
    expect(pageTakesNativeInput(browser, behind.tab)).toBe(true)
  })
})
