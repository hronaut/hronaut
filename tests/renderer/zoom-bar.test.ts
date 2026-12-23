import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ZoomBar from '../../src/renderer/src/features/zoom/ZoomBar.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserState, BrowserTabState, HronautApi } from '../../src/shared/types.js'

function tab(id: string, overrides: Partial<BrowserTabState> = {}): BrowserTabState {
  return {
    id,
    title: `Page ${id}`,
    url: `https://example.test/${id}`,
    loading: false,
    navigationGeneration: 0,
    canGoBack: false,
    canGoForward: false,
    active: true,
    pinned: false,
    sleeping: false,
    humanInteractionLocked: false,
    preserveDiagnosticLogs: false,
    zoomPercent: 100,
    audible: false,
    muted: false,
    devToolsOpen: false,
    ...overrides
  }
}

function browserState(activeTab: BrowserTabState): BrowserState {
  return {
    revision: 1,
    tabs: [activeTab],
    closedTabs: [],
    activeTabId: activeTab.id,
    allHumanInteractionLocked: false,
    mcpUrl: 'http://127.0.0.1:47891/mcp',
    profilePath: '/tmp/hronaut-test',
    mcpTabGroups: [],
    savedTabGroups: []
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function renderBar(options: {
  activeTab?: BrowserTabState
  open?: boolean
  setZoom?: Pick<HronautApi, 'setZoom'>['setZoom']
} = {}) {
  const activeTab = options.activeTab ?? tab('first')
  const state = browserState(activeTab)
  const browser = {
    setZoom: vi.fn(options.setZoom ?? (async () => state))
  }
  const acceptState = vi.fn(async (next: Promise<BrowserState> | BrowserState) => { await next })
  const updateOpen = vi.fn()
  const view = render(ZoomBar, {
    global: { plugins: [createHronautI18n('en-US')] },
    props: {
      open: options.open ?? true,
      activeTab,
      browser,
      acceptState,
      formatPercent: (value: number) => `${value}%`,
      'onUpdate:open': updateOpen
    }
  })
  return { view, browser, acceptState, activeTab, state, updateOpen }
}

describe('ZoomBar', () => {
  it('serializes zoom changes and accepts the authoritative browser state', async () => {
    const pending = deferred<BrowserState>()
    const rendered = renderBar({ setZoom: () => pending.promise })
    const user = userEvent.setup()
    const controls = screen.getByRole('group', { name: 'Page zoom controls' })

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))

    expect(rendered.browser.setZoom).toHaveBeenCalledWith({ tabId: 'first', action: 'in' })
    expect(rendered.acceptState).toHaveBeenCalledWith(pending.promise)
    expect(controls).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(rendered.browser.setZoom).toHaveBeenCalledTimes(1)

    pending.resolve(rendered.state)
    await vi.waitFor(() => expect(controls).toHaveAttribute('aria-busy', 'false'))
  })

  it('reports rejected zoom operations without leaving the controls busy', async () => {
    const failure = new Error('tab disappeared')
    const rendered = renderBar({ setZoom: async () => { throw failure } })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))

    await vi.waitFor(() => expect(rendered.view.emitted().error).toEqual([[failure]]))
    expect(screen.getByRole('group', { name: 'Page zoom controls' })).toHaveAttribute('aria-busy', 'false')
  })

  it('keeps zoom available on another tab and ignores completion of the previous tab request', async () => {
    const first = deferred<BrowserState>()
    const second = deferred<BrowserState>()
    const rendered = renderBar({ setZoom: () => first.promise })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Zoom in' }))

    await rendered.view.rerender({ activeTab: tab('second'), open: false })
    await rendered.view.rerender({ open: true })
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled()
    rendered.browser.setZoom.mockReturnValueOnce(second.promise)
    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(rendered.browser.setZoom).toHaveBeenLastCalledWith({ tabId: 'second', action: 'in' })

    first.reject(new Error('previous tab disappeared'))
    await first.promise.catch(() => undefined)
    await flushPromises()
    expect(rendered.view.emitted().error).toBeUndefined()
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled()

    const currentFailure = new Error('current zoom failed')
    second.reject(currentFailure)
    await vi.waitFor(() => expect(rendered.view.emitted().error).toEqual([[currentFailure]]))
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled()
  })

  it('closes Zoom itself on Escape typed in the bar, before the shell\'s Escape order sees it', () => {
    const { view } = renderBar()
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })

    screen.getByRole('button', { name: 'Zoom in' }).dispatchEvent(escape)

    expect(escape.defaultPrevented).toBe(true)
    expect(view.emitted()['update:open']?.at(-1)).toEqual([false])
  })

  it('leaves Zoom open on an Escape that a control in the bar already handled', () => {
    const { view } = renderBar()
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    escape.preventDefault()

    screen.getByRole('button', { name: 'Zoom in' }).dispatchEvent(escape)

    expect(view.emitted()['update:open']).toBeUndefined()
  })

  it('closes stale controls when the active tab changes or becomes Home', async () => {
    const changed = renderBar()

    await changed.view.rerender({ activeTab: tab('second') })
    expect(changed.view.emitted()['update:open']?.at(-1)).toEqual([false])

    const home = renderBar()
    await home.view.rerender({ activeTab: tab('first', { url: 'hronaut://home/' }) })
    expect(home.view.emitted()['update:open']?.at(-1)).toEqual([false])
  })

  // The zoom keys and the View menu's zoom come here. Home keeps its zoom, as it does under the wheel: zoomed, its keys
  // could not have put it back.
  it('leaves Home at its zoom when a key or the View menu asks to zoom the page in view', async () => {
    const home = tab('home', { url: 'hronaut://home/' })
    const website = tab('website')
    const browser = { setZoom: vi.fn(async () => browserState(website)) }
    const bar = mount(ZoomBar, {
      global: { plugins: [createHronautI18n('en-US')] },
      props: { open: false, activeTab: home, browser, acceptState: vi.fn(async () => undefined), formatPercent: (value: number) => `${value}%` }
    })
    const zoom = (action: 'in' | 'out' | 'reset') => (bar.vm as unknown as { setZoom(action: 'in' | 'out' | 'reset'): Promise<void> }).setZoom(action)
    for (const action of ['in', 'out', 'reset'] as const) await zoom(action)
    expect(browser.setZoom).not.toHaveBeenCalled()
    await bar.setProps({ activeTab: website })
    await zoom('in')
    expect(browser.setZoom).toHaveBeenCalledExactlyOnceWith({ tabId: 'website', action: 'in' })
    bar.unmount()
  })

  it('allows increasing the previous 400 percent maximum and decreasing the previous 50 percent minimum, as Chrome does', () => {
    const previousMaximum = renderBar({ activeTab: tab('previous-maximum', { zoomPercent: 400 }) })
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled()
    previousMaximum.view.unmount()
    renderBar({ activeTab: tab('previous-minimum', { zoomPercent: 50 }) })
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeEnabled()
  })

  it('respects page zoom limits and clears open state on unmount', () => {
    const minimum = renderBar({ activeTab: tab('minimum', { zoomPercent: 25 }) })
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
    minimum.view.unmount()
    expect(minimum.updateOpen).toHaveBeenLastCalledWith(false)

    renderBar({ activeTab: tab('maximum', { zoomPercent: 500 }) })
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  })
})
