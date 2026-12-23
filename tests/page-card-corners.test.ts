import { expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ session: {}, WebContentsView: class {}, nativeImage: {}, shell: {}, app: { getPath: () => '/tmp' } }))
// The prototype-built browser below stubs scheduleTabOverviewPreview and publishPageGeometry, with which laying out
// the pages asks for their overview previews and sends their cards to the shell.
vi.mock('../src/main/browser/tab-overview-previews/tab-overview-previews.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/tab-overview-previews/tab-overview-previews.js')>(),
  scheduleTabOverviewPreview: (browser: { scheduleTabOverviewPreview: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.scheduleTabOverviewPreview(...args)
}))
vi.mock('../src/main/browser/page-geometry/page-geometry.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-geometry/page-geometry.js')>(),
  publishPageGeometry: (browser: { publishPageGeometry: () => unknown }) => browser.publishPageGeometry()
}))
import { Browser } from '../src/main/browser/browser.js'
import { contentAreaOf } from '../src/main/browser/window-layout/content-area.js'
import { PAGE_CARD_GUTTER, PAGE_CARD_RADIUS, pageCardInsets } from '../src/shared/page-card.js'
import { getPageCards } from '../src/main/browser/page-geometry/page-geometry.js'
import { occludedGeometryOf } from '../src/main/browser/page-geometry/page-geometry.js'

// The fake browser stubs these, which are functions now; the mock reaches its stubs.
vi.mock('../src/main/browser/presented-view-visibility.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/presented-view-visibility.js')>(),
  reconcileTabPresentation: (browser: { reconcileTabPresentation: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.reconcileTabPresentation(...args)
}))

function pageView() {
  return { setBounds: vi.fn(), setVisible: vi.fn(), setBorderRadius: vi.fn(), getVisible: () => true }
}

function fixture(zoom: number, split = false) {
  const first = { id: 'first', view: pageView(), webContents: { isDestroyed: () => false } }
  const second = { id: 'second', view: pageView(), webContents: { isDestroyed: () => false } }
  const shell = { getZoomFactor: () => zoom, isDestroyed: () => false, send: vi.fn() }
  const manager = Object.assign(Object.create(Browser.prototype), {
    destroyed: false,
    options: {},
    window: {
      isDestroyed: () => false,
      getContentBounds: () => ({ x: 0, y: 0, width: 1440, height: 900 }),
      webContents: shell,
      contentView: { children: [first.view, second.view] }
    },
    tabs: new Map([[first.id, first], [second.id, second]]),
    activeTabId: first.id,
    splitView: split ? { firstTabId: first.id, secondTabId: second.id, orientation: 'vertical', ratio: 0.5 } : null,
    splitViewGeneration: 0,
    browserContentOccluded: false,
    toolbarHeight: 60,
    occlusionSnapshot: { reconcile: vi.fn(), holdingPages: false, active: false },
    splitDivider: { reconcile: vi.fn() },
    reconcileTabPresentation: vi.fn(),
    scheduleTabOverviewPreview: vi.fn(),
    publishPageGeometry: vi.fn()
  }) as Browser
  contentAreaOf(manager).insets = { top: 0, right: 10, bottom: 10, left: 280 }
  return { manager, first, second, shell }
}

it.each([[1, 12], [1.1, 13], [1.25, 15]])('rounds the page in view to the shell page card at %sx interface scale', (zoom, radius) => {
  const { manager, first, second } = fixture(zoom)
  manager.layout()
  expect(first.view.setBorderRadius).toHaveBeenCalledWith(radius)
  expect(Math.round(PAGE_CARD_RADIUS * zoom)).toBe(radius)
  // A tab out of view gets its corners when it is next laid out.
  expect(second.view.setBorderRadius).not.toHaveBeenCalled()
})

it('rounds both pages of a split view and repeats no native call while the radius stays', () => {
  const { manager, first, second, shell } = fixture(1, true)
  manager.layout()
  manager.layout()
  expect(first.view.setBorderRadius).toHaveBeenCalledOnce()
  expect(second.view.setBorderRadius).toHaveBeenCalledOnce()
  shell.getZoomFactor = () => 1.25
  manager.layout()
  expect(first.view.setBorderRadius).toHaveBeenLastCalledWith(15)
  expect(second.view.setBorderRadius).toHaveBeenLastCalledWith(15)
})

it('places a card under each pane in shell pixels, keeps it under a dialog only while the page picture shows, and drops it without a page', () => {
  const single = fixture(1.25)
  // 1440 x 900 window pixels at 1.25: the space below a 60 px toolbar, inside the rail and the gutters.
  expect(getPageCards(single.manager)).toEqual([{ x: 224, y: 48, width: 920, height: 664, tabId: 'first' }])

  const split = fixture(1, true).manager
  const [left, right] = getPageCards(split)
  // Each card names the tab whose page it holds, so the shell can light the one that needs you.
  expect(left).toMatchObject({ x: 280, y: 60, height: 830, tabId: 'first' })
  expect(right).toMatchObject({ tabId: 'second' })
  expect(right!.x - (left!.x + left!.width)).toBe(12)
  expect(right!.x + right!.width).toBe(1430)

  const internals = split as unknown as {
    browserContentOccluded: boolean; occlusionSnapshot: { active: boolean }; toolbarHeight: number; activeTabId?: string
    window: { contentView: { children: unknown[] } }; tabs: Map<string, { view: unknown }>
  }
  // A page out of the window, such as one closing behind its beforeunload check, leaves its card without a tab.
  internals.window.contentView.children = [internals.tabs.get('first')!.view]
  expect(getPageCards(split).map((card) => card.tabId)).toEqual(['first', undefined])
  internals.window.contentView.children = [internals.tabs.get('first')!.view, internals.tabs.get('second')!.view]
  internals.browserContentOccluded = true
  occludedGeometryOf(split).pageCards = [left!]
  expect(getPageCards(split)).toEqual([])
  // Under a dialog's picture of the page the card stays, naming no tab, so the edge light waits for the live page.
  internals.occlusionSnapshot.active = true
  expect(getPageCards(split)).toEqual([{ x: left!.x, y: left!.y, width: left!.width, height: left!.height }])

  internals.browserContentOccluded = false
  internals.toolbarHeight = 899
  expect(getPageCards(split)).toEqual([])
  internals.toolbarHeight = 60
  internals.activeTabId = undefined
  expect(getPageCards(split)).toEqual([])
})

it('leaves the gutter at the window edges and beside panels, and none beside the rail or under the toolbar', () => {
  const gutter = PAGE_CARD_GUTTER
  expect(pageCardInsets({ railWidth: 280, dock: 'bottom', dockSize: 0, sidePanelInset: 0 })).toEqual({ top: 0, right: gutter, bottom: gutter, left: 280 })
  expect(pageCardInsets({ railWidth: 0, dock: 'window', dockSize: 0, sidePanelInset: 0 })).toEqual({ top: 0, right: gutter, bottom: gutter, left: gutter })
  expect(pageCardInsets({ railWidth: 280, dock: 'left', dockSize: 400, sidePanelInset: 0 })).toEqual({ top: 0, right: gutter, bottom: gutter, left: 680 + gutter })
  expect(pageCardInsets({ railWidth: 0, dock: 'top', dockSize: 200, sidePanelInset: 0 })).toEqual({ top: 200 + gutter, right: gutter, bottom: gutter, left: gutter })
  expect(pageCardInsets({ railWidth: 0, dock: 'right', dockSize: 300, sidePanelInset: 360 })).toEqual({ top: 0, right: 360 + gutter, bottom: gutter, left: gutter })
})
