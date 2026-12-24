import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ session: {}, WebContentsView: class {}, nativeImage: {}, shell: {}, app: { getPath: () => '/tmp' } }))
// The prototype-built browser below stubs scheduleTabOverviewPreview and publishPageGeometry, with which laying out
// the pages asks for their overview previews and sends their cards to the shell, and changed, getState and
// focusTabOrTrustedChrome, which selecting a tab publishes, returns and focuses through.
vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  publishChange: (browser: { changed: (persist?: boolean) => void }, persist?: boolean) => browser.changed(persist),
  browserState: (browser: { getState: () => unknown }) => browser.getState()
}))
vi.mock('../src/main/browser/trusted-chrome-focus/trusted-chrome-focus.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/trusted-chrome-focus/trusted-chrome-focus.js')>(),
  focusTabOrTrustedChrome: (browser: { focusTabOrTrustedChrome: (tab: unknown) => void }, tab: unknown) => browser.focusTabOrTrustedChrome(tab)
}))
vi.mock('../src/main/browser/tab-overview-previews/tab-overview-previews.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/tab-overview-previews/tab-overview-previews.js')>(),
  scheduleTabOverviewPreview: (browser: { scheduleTabOverviewPreview: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.scheduleTabOverviewPreview(...args)
}))
vi.mock('../src/main/browser/page-geometry/page-geometry.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-geometry/page-geometry.js')>(),
  publishPageGeometry: (browser: { publishPageGeometry: () => unknown }) => browser.publishPageGeometry()
}))
import { Browser } from '../src/main/browser/browser.js'
import { ISOLATED_WORLDS } from '../src/main/browser/isolated-worlds.js'
import { setEmulationViewSize } from '../src/main/browser/emulation/emulation-view-size.js'
import { withRenderableTab } from '../src/main/browser/renderable-tab/renderable-tab.js'
import { stageBeforeUnloadClose } from '../src/main/browser/tab-close/before-unload-staging.js'
import { createBrowserShortcutRouting } from '../src/main/browser-shortcut-routing.js'
import {
  attachPageFullscreenEvents,
  exitHiddenPageFullscreen,
  exitPageFullscreen,
  pageFullscreenShown,
  fullscreenOf,
  watchWindowFullScreen,
  windowFullScreenToSave
} from '../src/main/browser/page-fullscreen/page-fullscreen.js'
import { contentAreaOf, pageArea } from '../src/main/browser/window-layout/content-area.js'
import { getSplitDivider } from '../src/main/browser/window-layout/window-layout.js'

function pageView() {
  return { setBounds: vi.fn(), setVisible: vi.fn(), setBorderRadius: vi.fn(), getVisible: () => true, getBounds: () => ({ x: 280, y: 60, width: 1150, height: 830 }) }
}

/** A 1440 x 900 window with a 60 px toolbar, a 280 px rail and the gutters, as the page card tests use. */
function layoutFixture(split = false) {
  const first = { id: 'first', view: pageView(), sleeping: false, pageFullscreen: false, webContents: pageContents() }
  const second = { id: 'second', view: pageView(), sleeping: false, pageFullscreen: false, webContents: pageContents() }
  const children: unknown[] = split ? [first.view, second.view] : [first.view]
  const manager = Object.assign(Object.create(Browser.prototype), {
    destroyed: false,
    window: {
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false,
      isFullScreen: () => false,
      setFullScreen: vi.fn(),
      getContentBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      webContents: { getZoomFactor: () => 1, isDestroyed: () => false, send: vi.fn() },
      contentView: {
        children,
        addChildView: vi.fn((view: unknown) => { children.push(view) }),
        removeChildView: vi.fn((view: unknown) => { if (children.includes(view)) children.splice(children.indexOf(view), 1) })
      }
    },
    tabs: new Map([[first.id, first], [second.id, second]]),
    mcpTabGroups: new Map(),
    renderQueues: new Map(),
    activeTabId: first.id,
    splitView: split ? { firstTabId: first.id, secondTabId: second.id, orientation: 'vertical', ratio: 0.5 } : null,
    splitViewGeneration: 0,
    restingSplitViews: [],
    tabSelectionGeneration: 0,
    offscreenCaptureTabIds: new Set(),
    browserContentOccluded: false,
    allHumanInteractionLocked: false,
    toolbarHeight: 60,
    occlusionSnapshot: { reconcile: vi.fn(), holdingPages: false, active: false },
    splitDivider: { reconcile: vi.fn() },
    scheduleTabOverviewPreview: vi.fn(),
    publishPageGeometry: vi.fn(),
    focusTabOrTrustedChrome: vi.fn(),
    changed: vi.fn(),
    getState: () => ({}),
    options: { onPageFullscreenChanged: vi.fn() }
  }) as Browser
  contentAreaOf(manager).insets = { top: 0, right: 10, bottom: 10, left: 280 }
  return { manager, first, second }
}

function pageContents() {
  return Object.assign(new EventEmitter(), {
    isDestroyed: vi.fn(() => false),
    executeJavaScriptInIsolatedWorld: vi.fn(async () => true)
  })
}

function fullscreenFixture(options: { shown?: string[], windowFullScreen?: boolean } = {}) {
  const window = Object.assign(new EventEmitter(), {
    fullScreen: options.windowFullScreen ?? false,
    visible: true,
    minimized: false,
    contentView: { children: [] as unknown[] },
    webContents: { getZoomFactor: () => 1 },
    isDestroyed: () => false,
    getContentBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
    isFullScreen(): boolean { return this.fullScreen },
    isVisible(): boolean { return this.visible },
    isMinimized(): boolean { return this.minimized },
    setFullScreen: vi.fn(function (this: { fullScreen: boolean }, fullScreen: boolean) { this.fullScreen = fullScreen })
  })
  const tabs = new Map<string, {
    id: string
    pageFullscreen?: boolean
    pageFullscreenExitRequested?: boolean
    pageFullscreenRefused?: boolean
    webContents: ReturnType<typeof pageContents>
    view: ReturnType<typeof pageView>
  }>()
  for (const id of ['video', 'other']) tabs.set(id, { id, webContents: pageContents(), view: pageView() })
  const shown = new Set(options.shown ?? ['video'])
  const layout = vi.fn()
  const pageFullscreenChanged = vi.fn()
  const browser = {
    destroyed: false,
    window,
    tabs,
    activeTabId: null,
    // The tabs the window shows, each as a pane of a split view would be.
    splitViewContains: (tabId: string) => shown.has(tabId),
    offscreenCaptureTabIds: new Set(),
    // With the 1440 x 900 window, the page card is the 1150 x 830 space beside the rail and under the toolbar.
    toolbarHeight: 60,
    layout,
    options: { onPageFullscreenChanged: pageFullscreenChanged }
  } as unknown as Browser
  contentAreaOf(browser).insets = { top: 0, right: 10, bottom: 10, left: 280 }
  for (const tab of tabs.values()) attachPageFullscreenEvents(browser, tab as never, tab.webContents as never)
  watchWindowFullScreen(browser)
  // Tabs keep Electron from putting the window in full screen around a page's, so it only reports the page's.
  const enter = (id: string) => { tabs.get(id)!.webContents.emit('enter-html-full-screen') }
  return { window, tabs, shown, layout, pageFullscreenChanged, browser, enter, personFullScreen: () => fullscreenOf(browser).byPerson }
}

const nextTurn = () => new Promise((resolve) => setImmediate(resolve))

describe('page full screen layout', () => {
  it('gives the active page in full screen the whole window with square corners, then puts it back in its card', () => {
    const { manager, first } = layoutFixture()
    manager.layout()
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
    // It used to keep the page in its card beside the rail and under the toolbar while the window went full screen.
    first.pageFullscreen = true
    manager.layout()
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 1440, height: 900 })
    expect(first.view.setBorderRadius).toHaveBeenLastCalledWith(0)
    expect(pageArea(manager)).toEqual({ x: 0, y: 0, width: 1440, height: 900 })
    first.pageFullscreen = false
    manager.layout()
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
    expect(first.view.setBorderRadius).toHaveBeenLastCalledWith(12)
  })

  it('gives a split view pane in full screen the whole window and hides the other pane and the divider', () => {
    const { manager, first, second } = layoutFixture(true)
    second.pageFullscreen = true
    manager.layout()
    expect(second.view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 1440, height: 900 })
    expect(second.view.setVisible).toHaveBeenLastCalledWith(true)
    expect(first.view.setVisible).toHaveBeenLastCalledWith(false)
    expect(getSplitDivider(manager)).toBeNull()
    second.pageFullscreen = false
    manager.layout()
    expect(first.view.setVisible).toHaveBeenLastCalledWith(true)
    expect(second.view.setBounds).toHaveBeenLastCalledWith(expect.objectContaining({ x: expect.any(Number), y: 60, height: 830 }))
  })

  it('keeps the split view divider while the input of every tab is locked', () => {
    const { manager } = layoutFixture(true)
    manager.layout()
    manager.allHumanInteractionLocked = true
    expect(getSplitDivider(manager)).not.toBeNull()
  })

  it('asks a page in full screen the window no longer shows to leave it, once', () => {
    const { manager, first, second } = layoutFixture()
    second.pageFullscreen = true
    manager.layout()
    manager.layout()
    // A tab out of view never fills the window.
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
    expect(second.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    expect(second.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledWith(
      ISOLATED_WORLDS.pageFullscreen,
      [{ code: expect.stringContaining('document.exitFullscreen()') }]
    )
  })

  it('keeps a tab out of view at its page card\'s size while a shown page fills the window', () => {
    const { manager, first } = layoutFixture()
    const agent = { id: 'agent', view: pageView(), sleeping: false, pageFullscreen: false, emulationViewSize: undefined as { width: number; height: number } | undefined, webContents: pageContents() }
    const internals = manager as unknown as { tabs: Map<string, unknown> }
    internals.tabs.set(agent.id, agent)
    first.pageFullscreen = true
    manager.layout()
    // An agent resets the viewport of its tab in the background, which used to take the whole window's size.
    agent.emulationViewSize = { width: 800, height: 600 }
    setEmulationViewSize(manager, agent as never, undefined)
    expect(agent.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 1440, height: 900 })
  })

  it('has the tab rail opened over the page follow a page taking full screen', () => {
    const { manager, first } = layoutFixture()
    attachPageFullscreenEvents(manager, first as never, first.webContents as never)
    first.webContents.emit('enter-html-full-screen')
    expect((manager as unknown as { options: { onPageFullscreenChanged: () => void } }).options.onPageFullscreenChanged).toHaveBeenCalledOnce()
  })

  it('gives a page that leaves full screen after the person switched away from it its page card\'s size back', () => {
    const { manager, first, second } = layoutFixture()
    attachPageFullscreenEvents(manager, first as never, first.webContents as never)
    first.webContents.emit('enter-html-full-screen')
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 1440, height: 900 })
    manager.selectTab(second.id)
    expect(first.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    // Layout sizes only the tabs in view, so the page used to keep the whole window's size in the background.
    first.webContents.emit('leave-html-full-screen')
    expect(first.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
    expect(second.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
  })

  it('gives the tab shown while a closing page in full screen runs its beforeunload check the page card\'s size', () => {
    const { manager, first, second } = layoutFixture()
    first.pageFullscreen = true
    manager.layout()
    // The replacement used to take the whole window the closing page in full screen filled.
    const staged = stageBeforeUnloadClose(manager as never, first as never)
    expect(staged.targetDetached).toBe(true)
    expect(second.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
  })

  it('restores a tab out of view to its page card\'s size after a capture during which its viewport changed', async () => {
    const { manager, first } = layoutFixture()
    const agent = {
      id: 'agent', view: pageView(), sleeping: false, pageFullscreen: false,
      emulationViewSize: { width: 800, height: 600 } as { width: number; height: number } | undefined,
      webContents: Object.assign(pageContents(), { id: 7, isCrashed: () => false })
    }
    const internals = manager as unknown as { tabs: Map<string, unknown> }
    internals.tabs.set(agent.id, agent)
    first.pageFullscreen = true
    manager.layout()
    // An agent resets the viewport of its tab while a capture presents it offscreen; the restore used to take the whole window.
    await withRenderableTab(manager, agent as never, async () => { setEmulationViewSize(manager, agent as never, undefined) }, 'surface')
    expect(agent.view.setBounds).toHaveBeenLastCalledWith({ x: 280, y: 60, width: 1150, height: 830 })
  })

  it('asks the split view pane in full screen to leave it when the person selects the pane it hides', () => {
    const { manager, first, second } = layoutFixture(true)
    const internals = manager as unknown as { activeTabId: string; focusTabOrTrustedChrome: ReturnType<typeof vi.fn> }
    internals.activeTabId = second.id
    second.pageFullscreen = true
    manager.layout()
    expect(first.view.setVisible).toHaveBeenLastCalledWith(false)
    // A notification brings the hidden pane forward; it used to take keyboard focus behind the page in full screen.
    manager.selectTab(first.id)
    expect(internals.activeTabId).toBe(first.id)
    expect(internals.focusTabOrTrustedChrome).toHaveBeenCalledWith(first)
    expect(second.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    expect(second.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledWith(
      ISOLATED_WORLDS.pageFullscreen,
      [{ code: expect.stringContaining('document.exitFullscreen()') }]
    )
  })

  it('keeps the split view pane in full screen there when the person selects it', () => {
    const { manager, second } = layoutFixture(true)
    second.pageFullscreen = true
    manager.selectTab(second.id)
    expect(second.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
  })

  it('keeps Follow agents on a page in full screen the window shows', () => {
    const { manager, first, second } = layoutFixture()
    const shown = () => pageFullscreenShown(manager)
    expect(shown()).toBe(false)
    // A background tab in full screen is asked to leave it and does not hold Follow back.
    second.pageFullscreen = true
    expect(shown()).toBe(false)
    first.pageFullscreen = true
    expect(shown()).toBe(true)
  })
})

describe('page full screen lifecycle', () => {
  it('follows a page entering and leaving full screen and lays the pages out each time', () => {
    const { tabs, layout, enter } = fullscreenFixture()
    enter('video')
    expect(tabs.get('video')!.pageFullscreen).toBe(true)
    expect(layout).toHaveBeenCalledTimes(1)
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(tabs.get('video')!.pageFullscreen).toBe(false)
    expect(layout).toHaveBeenCalledTimes(2)
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
  })

  it('tells what the shell draws over the pages each time a page takes or leaves full screen, after laying them out', () => {
    // A window already in full screen reports nothing of the page's, and on Windows it reports before the page does.
    const { window, tabs, layout, pageFullscreenChanged } = fullscreenFixture({ windowFullScreen: true })
    pageFullscreenChanged.mockImplementation(() => expect(layout).toHaveBeenCalledTimes(pageFullscreenChanged.mock.calls.length))
    tabs.get('video')!.webContents.emit('enter-html-full-screen')
    expect(window.setFullScreen).not.toHaveBeenCalled()
    expect(pageFullscreenChanged).toHaveBeenCalledTimes(1)
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(pageFullscreenChanged).toHaveBeenCalledTimes(2)
    tabs.get('video')!.webContents.emit('enter-html-full-screen')
    tabs.get('video')!.webContents.emit('destroyed')
    expect(pageFullscreenChanged).toHaveBeenCalledTimes(4)
  })

  it('puts the window in full screen for a page it shows, and takes it out when the page leaves', () => {
    const { window, tabs, enter } = fullscreenFixture()
    enter('video')
    expect(window.setFullScreen.mock.calls).toEqual([[true]])
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.setFullScreen.mock.calls).toEqual([[true], [false]])
    expect(window.isFullScreen()).toBe(false)
  })

  it('keeps the window out of full screen for a page it does not show, and asks the page to leave it at once', () => {
    // Electron put the window in full screen for a page in any tab, so an agent's click on a video's full screen button
    // in a background tab put the person's window in full screen and back, on macOS with two animations.
    const { window, tabs, enter } = fullscreenFixture({ shown: ['other'] })
    enter('video')
    expect([tabs.get('video')!.pageFullscreen, tabs.get('video')!.pageFullscreenRefused]).toEqual([undefined, true])
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect([tabs.get('video')!.pageFullscreen, tabs.get('video')!.pageFullscreenRefused]).toEqual([false, false])
    expect(window.setFullScreen).not.toHaveBeenCalled()
    // The same for the page the window shows while the window is minimized or hidden, which Electron also showed.
    for (const state of [{ minimized: true }, { visible: false }]) {
      const fixture = fullscreenFixture()
      Object.assign(fixture.window, state)
      fixture.enter('video')
      expect(fixture.tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
      fixture.tabs.get('video')!.webContents.emit('leave-html-full-screen')
      expect(fixture.window.setFullScreen).not.toHaveBeenCalled()
    }
  })

  it('keeps a page refused the window\'s full screen in its page card once shown, and asks it to leave there', async () => {
    // Chromium gives a page out of view its full screen only once the page is shown, so it would then have filled the
    // window around the shell, which stays out of full screen.
    const { window, tabs, shown, enter, browser } = fullscreenFixture({ shown: ['other'] })
    const run = tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld
    // The page script gives up while the page out of view is not in full screen yet.
    run.mockResolvedValueOnce(false)
    enter('video')
    await nextTurn()
    shown.add('video')
    expect(pageFullscreenShown(browser)).toBe(false)
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledTimes(2)
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.setFullScreen).not.toHaveBeenCalled()
  })

  it('takes the window out of the full screen it took for a page even while the window still reports entering it', () => {
    // macOS changes full screen with an animation, and a page that leaves during it would leave the window in full
    // screen, showing no page; the change then waits for the animation.
    const { window, tabs, enter } = fullscreenFixture()
    window.setFullScreen.mockImplementation(() => undefined)
    enter('video')
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.setFullScreen.mock.calls).toEqual([[true], [false]])
  })

  it('leaves a window that was already in full screen as it is, also when it is not the person\'s', () => {
    // On macOS the person's own full screen reports itself only once its animation ends, by when a page may hold full
    // screen, so it is not counted as theirs; the window left full screen with the page.
    const { window, tabs, enter, browser } = fullscreenFixture({ windowFullScreen: true })
    fullscreenOf(browser).byPerson = false
    enter('video')
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.setFullScreen).not.toHaveBeenCalled()
  })

  it('refuses the window\'s full screen to the split view pane that the other pane\'s full screen hides', () => {
    // An agent's click in the hidden pane gave it full screen too, so the window stayed in full screen for that page
    // once the person left the other.
    const { window, tabs, enter } = fullscreenFixture({ shown: ['video', 'other'] })
    enter('video')
    enter('other')
    expect([tabs.get('other')!.pageFullscreen, tabs.get('other')!.pageFullscreenRefused]).toEqual([undefined, true])
    expect(tabs.get('other')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.setFullScreen.mock.calls).toEqual([[true], [false]])
  })

  it('asks a page refused full screen while the window was hidden again once the window shows', async () => {
    // The window showing again lays nothing out, and the page gets its full screen then, in its page card.
    const { window, tabs, enter } = fullscreenFixture()
    const run = tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld
    run.mockResolvedValueOnce(false)
    window.visible = false
    enter('video')
    await nextTurn()
    window.visible = true
    window.emit('show')
    expect(run).toHaveBeenCalledTimes(2)
    expect(window.setFullScreen).not.toHaveBeenCalled()
  })

  it('takes the window out of full screen when a page in full screen closes', async () => {
    // Electron never says a closed page left full screen, so the window stayed in full screen showing Home.
    const { window, tabs, enter, layout } = fullscreenFixture()
    enter('video')
    window.emit('enter-full-screen')
    await nextTurn()
    tabs.get('video')!.webContents.emit('destroyed')
    expect(window.setFullScreen).toHaveBeenLastCalledWith(false)
    expect(window.isFullScreen()).toBe(false)
    expect(tabs.get('video')!.pageFullscreen).toBe(false)
    expect(layout).toHaveBeenCalledTimes(2)
  })

  it('keeps the person\'s own full screen when a page in full screen closes', async () => {
    const { window, tabs, enter, personFullScreen } = fullscreenFixture({ windowFullScreen: true })
    expect(personFullScreen()).toBe(true)
    enter('video')
    tabs.get('video')!.webContents.emit('destroyed')
    expect(window.setFullScreen).not.toHaveBeenCalled()
    expect(window.isFullScreen()).toBe(true)
  })

  it('reads the window\'s full screen report on the next turn, so a page\'s full screen is never taken for the person\'s', async () => {
    const { window, tabs, personFullScreen } = fullscreenFixture()
    // The window reports the full screen Hronaut asks for a page after the page's report.
    tabs.get('video')!.webContents.emit('enter-html-full-screen')
    window.emit('enter-full-screen')
    await nextTurn()
    expect(personFullScreen()).toBe(false)
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.isFullScreen()).toBe(false)
    window.emit('leave-full-screen')
    await nextTurn()
    expect(personFullScreen()).toBe(false)
    // The person's own full screen, with no page holding it, is theirs.
    window.setFullScreen(true)
    window.emit('enter-full-screen')
    await nextTurn()
    expect(personFullScreen()).toBe(true)
  })

  it('forgets the person\'s full screen once they leave it while a page holds it', async () => {
    // The person's full screen was kept after they left it, so the window stayed in full screen when a later video closed.
    const { window, tabs, enter, personFullScreen } = fullscreenFixture({ windowFullScreen: true })
    enter('video')
    window.setFullScreen(false)
    window.emit('leave-full-screen')
    await nextTurn()
    expect(personFullScreen()).toBe(false)
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    enter('video')
    window.emit('enter-full-screen')
    await nextTurn()
    expect(personFullScreen()).toBe(false)
    tabs.get('video')!.webContents.emit('destroyed')
    expect(window.isFullScreen()).toBe(false)
  })

  it('asks again when a page did not leave full screen', async () => {
    const { tabs, enter, browser } = fullscreenFixture({ shown: ['other'] })
    const run = tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld
    run.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('The page navigated'))
    enter('video')
    // A request still running is not repeated.
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledTimes(1)
    await nextTurn()
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledTimes(2)
    await nextTurn()
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledTimes(3)
    // Once the page left, it is not asked again until it takes full screen again.
    await nextTurn()
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledTimes(3)
  })

  // Chromium gives a page out of view its full screen only once it is shown, which can be after the request running
  // then gave up, and no layout follows to ask again.
  it('asks a refused page the window started to show while it was asked to leave once more when it did not leave', async () => {
    const { window, tabs, shown, enter, browser } = fullscreenFixture({ shown: ['other'] })
    const run = tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld
    let giveUp!: (left: boolean) => void
    run.mockImplementationOnce(() => new Promise<boolean>((resolve) => { giveUp = resolve })).mockResolvedValueOnce(false)
    enter('video')
    shown.add('video')
    // The layout for the shown tab finds the request still running.
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledOnce()
    giveUp(false)
    await nextTurn()
    expect(run).toHaveBeenCalledTimes(2)
    // It is asked once more only, and the next layout asks again.
    await nextTurn()
    expect(run).toHaveBeenCalledTimes(2)
    exitHiddenPageFullscreen(browser)
    expect(run).toHaveBeenCalledTimes(3)
    await nextTurn()
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    expect(window.setFullScreen).not.toHaveBeenCalled()
  })

  it('does not ask a refused page again by itself while the window does not show it on screen or another page holds it', async () => {
    // Still out of view, shown in a window that is minimized or hidden, which asks again once it shows, or shown as the
    // split view pane the other pane's full screen hides, which the layout asks again once the other pane leaves.
    for (const state of [null, { minimized: true }, { visible: false }, 'other pane in full screen'] as const) {
      const { window, tabs, shown, enter } = fullscreenFixture({ shown: ['other'] })
      const run = tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld
      let giveUp!: (left: boolean) => void
      run.mockImplementationOnce(() => new Promise<boolean>((resolve) => { giveUp = resolve }))
      if (state === 'other pane in full screen') enter('other')
      enter('video')
      if (state) {
        shown.add('video')
        if (typeof state === 'object') Object.assign(window, state)
      }
      giveUp(false)
      await nextTurn()
      expect(run).toHaveBeenCalledOnce()
    }
  })

  it('asks the page to leave full screen when the person takes the window out of it', async () => {
    const { window, tabs, enter } = fullscreenFixture()
    enter('video')
    window.setFullScreen(false)
    window.emit('leave-full-screen')
    await nextTurn()
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
  })

  it('asks hidden pages in full screen to leave it once each, and saves the person\'s full screen while a page holds it', () => {
    const { tabs, shown, enter, browser } = fullscreenFixture()
    enter('video')
    expect(windowFullScreenToSave(browser)).toBe(false)
    shown.clear()
    shown.add('other')
    exitHiddenPageFullscreen(browser)
    exitHiddenPageFullscreen(browser)
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    expect(tabs.get('other')!.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
    // Taking full screen again asks again when it is hidden again.
    tabs.get('video')!.webContents.emit('leave-html-full-screen')
    shown.add('video')
    tabs.get('video')!.webContents.emit('enter-html-full-screen')
    shown.delete('video')
    exitHiddenPageFullscreen(browser)
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledTimes(2)
  })
})

describe('browser shortcuts from a page in full screen', () => {
  it('asks the page to leave full screen before the shell opens a control, but keeps it for zooming', () => {
    // Ctrl/Cmd+L focused the address field and opened its suggestions behind the page in full screen.
    const { tabs: pages, enter, browser } = fullscreenFixture()
    enter('video')
    const shell = { isDestroyed: () => false, focus: vi.fn(), send: vi.fn() }
    const { runPageShortcut } = createBrowserShortcutRouting({
      takeOvers: { available: () => undefined, takeOverFromPage: vi.fn() },
      tabs: () => browser,
      agentPresenceSnapshot: () => ({ workspaces: {} }) as never,
      mainWindowRefs: { window: { webContents: shell } as never }
    })
    runPageShortcut('zoom-in', { tabId: 'video', workspaceId: undefined })
    expect(pages.get('video')!.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
    runPageShortcut('focus-address', { tabId: 'video', workspaceId: undefined })
    expect(pages.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    expect(shell.send).toHaveBeenLastCalledWith('browser:shortcut-requested', 'focus-address')
  })

  it('asks the page in full screen the window shows to leave it', () => {
    const { tabs, enter, browser } = fullscreenFixture()
    exitPageFullscreen(browser)
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
    enter('video')
    exitPageFullscreen(browser)
    expect(tabs.get('video')!.webContents.executeJavaScriptInIsolatedWorld).toHaveBeenCalledOnce()
    expect(tabs.get('other')!.webContents.executeJavaScriptInIsolatedWorld).not.toHaveBeenCalled()
  })
})
