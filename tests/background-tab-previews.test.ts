import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Browser } from '../src/main/browser/browser.js'

// Home's Tabs view asks for pictures of the background tabs whose cards it shows, since a tab an agent opened in the
// background was never in view and had none.

const pictured = vi.hoisted(() => [] as string[])
vi.mock('../src/main/browser/element-comments/comment-marks.js', () => ({
  captureTabPage: async (_browser: unknown, _tab: unknown, capture: () => Promise<unknown>) => capture()
}))
vi.mock('../src/main/browser/home-tabs/home-tabs.js', () => ({
  shownTabIsHome: (browser: { activeTabId: string }) => browser.activeTabId === 'home'
}))
vi.mock('../src/main/browser/screenshots/image-encoder.js', () => ({ encodePreview: async () => undefined }))
vi.mock('../src/main/browser/tab-overview-previews/tab-overview-previews.js', () => ({
  tabOverviewPreviewSize: () => ({ maxWidth: 480, maxHeight: 300, quality: 65 }),
  keepBackgroundTabOverviewPreview: (_browser: unknown, tab: { id: string }) => { pictured.push(tab.id) }
}))
const { refreshBackgroundTabPreviews } = await import('../src/main/browser/tab-overview-previews/background-tab-previews.js')

interface TestTab {
  id: string
  url: string
  loading: boolean
  sleeping: boolean
  navigationGeneration: number
  agentCallStartedAt: number
  webContents: { capturePage: () => Promise<unknown> }
}

function fixture(...ids: string[]) {
  const tab = (id: string): TestTab => ({
    id, url: `https://${id}.test/`, loading: false, sleeping: false, navigationGeneration: 1, agentCallStartedAt: Number.NEGATIVE_INFINITY,
    webContents: Object.assign({
      isDestroyed: () => false, isCrashed: () => false, isLoadingMainFrame: () => false, getURL: () => `https://${id}.test/`,
      capturePage: async () => ({ isEmpty: () => false })
    })
  })
  const tabs = new Map(ids.map(id => [id, tab(id)]))
  const browser = {
    destroyed: false, activeTabId: 'home', tabs, mcpActivitiesByTab: new Map<string, Set<string>>(),
    window: { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false },
    splitViewContains: () => false, cssStatePreview: { active: () => false }
  }
  const refresh = async (...wanted: string[]) => {
    refreshBackgroundTabPreviews(browser as unknown as Browser, wanted)
    await vi.advanceTimersByTimeAsync(0)
    return pictured.splice(0)
  }
  return { browser, tabs, refresh }
}

describe('pictures of background tabs for the cards in view', () => {
  beforeEach(() => { vi.useFakeTimers(); pictured.length = 0 })
  afterEach(() => { vi.useRealTimers() })

  it('are taken in the order asked, and not again while they are new', async () => {
    const { refresh } = fixture('a', 'b')
    expect(await refresh('b', 'a')).toEqual(['b', 'a'])
    expect(await refresh('b', 'a')).toEqual([])
    await vi.advanceTimersByTimeAsync(30_000)
    expect(pictured).toEqual([])
    expect(await refresh('b', 'a')).toEqual(['b', 'a'])
  })

  it('are taken at once after a navigation', async () => {
    const { tabs, refresh } = fixture('a')
    await refresh('a')
    tabs.get('a')!.navigationGeneration = 2
    expect(await refresh('a')).toEqual(['a'])
  })

  it('show what an agent\'s last call left on the page, though nothing asks after it', async () => {
    const { tabs, refresh } = fixture('a')
    await refresh('a')
    await vi.advanceTimersByTimeAsync(1_000)
    tabs.get('a')!.agentCallStartedAt = performance.now()
    expect(await refresh('a')).toEqual([])
    await vi.advanceTimersByTimeAsync(4_100)
    expect(pictured.splice(0)).toEqual(['a'])
    await vi.advanceTimersByTimeAsync(60_000)
    expect(pictured).toEqual([])
  })

  it('leave out tabs that sleep, load, are in view or have an agent\'s call running', async () => {
    const { browser, tabs, refresh } = fixture('asleep', 'loading', 'busy', 'split', 'plain')
    tabs.get('asleep')!.sleeping = true
    tabs.get('loading')!.loading = true
    browser.mcpActivitiesByTab.set('busy', new Set(['call']))
    Object.assign(browser, { splitViewContains: (id: string) => id === 'split' })
    expect(await refresh('asleep', 'loading', 'busy', 'split', 'gone', 'plain')).toEqual(['plain'])
    // Left out is not tried: each is pictured as soon as it can be.
    tabs.get('loading')!.loading = false
    expect(await refresh('loading')).toEqual(['loading'])
  })

  it('stop once the person leaves Home', async () => {
    const { browser, tabs, refresh } = fixture('a', 'b')
    tabs.get('a')!.webContents.capturePage = async () => { browser.activeTabId = 'b'; return { isEmpty: () => false } }
    expect(await refresh('a', 'b')).toEqual(['a'])
    browser.activeTabId = 'home'
    browser.window.isVisible = () => false
    expect(await refresh('b')).toEqual([])
  })

  it('go on after a page that fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { tabs, refresh } = fixture('a', 'b')
    tabs.get('a')!.webContents.capturePage = async () => { throw new Error('no frame') }
    expect(await refresh('a', 'b')).toEqual(['b'])
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
