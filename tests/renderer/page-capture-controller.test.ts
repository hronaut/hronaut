import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePageCaptureController } from '../../src/renderer/src/features/page-tools/usePageCaptureController.js'
import type {
  BrowserAreaCaptureResult,
  BrowserElementCaptureResult,
  BrowserElementSelection,
  BrowserPageCaptureResult,
  BrowserTabState
} from '../../src/shared/types.js'

function tab(url = 'https://example.test/start', id = 'tab-1'): BrowserTabState {
  return { id, title: 'Example', url } as BrowserTabState
}

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>((next) => { resolve = next })
  return { promise, resolve }
}

function createController() {
  const activeTab = ref<BrowserTabState | undefined>(tab())
  const browser = {
    pickElement: vi.fn(async (): Promise<BrowserElementSelection> => ({ canceled: false, copied: true })),
    pickCommentTarget: vi.fn(async () => ({ canceled: false })),
    captureElement: vi.fn(async (): Promise<BrowserElementCaptureResult> => ({ canceled: false, copied: true })),
    cancelElementPicker: vi.fn(async () => true),
    captureArea: vi.fn(async (): Promise<BrowserAreaCaptureResult> => ({ canceled: false, copied: true })),
    cancelAreaCapture: vi.fn(async () => true),
    capturePage: vi.fn(async (): Promise<BrowserPageCaptureResult> => ({ copied: true, width: 100, height: 80 }))
  }
  const onElementCopied = vi.fn()
  const onElementFailed = vi.fn()
  const onCommentTargetPicked = vi.fn()
  const onCaptureCopied = vi.fn()
  const onCaptureFailed = vi.fn(() => 'capture failed')
  const controller = usePageCaptureController({
    activeTab,
    browser,
    onElementCopied,
    onElementFailed,
    onCommentTargetPicked,
    onCaptureCopied,
    onCaptureFailed
  })
  return {
    activeTab,
    browser,
    controller,
    onElementCopied,
    onElementFailed,
    onCommentTargetPicked,
    onCaptureCopied,
    onCaptureFailed
  }
}

describe('page capture controller', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('hands a picked element to its comment without copying anything', async () => {
    const { browser, controller, onCommentTargetPicked, onElementCopied } = createController()
    await controller.toggleElementPicker('comment')
    expect(browser.pickCommentTarget).toHaveBeenCalledWith('tab-1')
    expect(onCommentTargetPicked).toHaveBeenCalledOnce()
    expect(onElementCopied).not.toHaveBeenCalled()
    expect(controller.elementState.value).toBe('idle')

    browser.pickCommentTarget.mockResolvedValueOnce({ canceled: true })
    await controller.toggleElementPicker('comment')
    expect(onCommentTargetPicked).toHaveBeenCalledOnce()
    controller.dispose()
  })

  it('does not let an old copied-state timer reset a newly started element picker', async () => {
    const pending = deferred<BrowserElementSelection>()
    const { browser, controller } = createController()

    await controller.toggleElementPicker()
    expect(controller.elementState.value).toBe('copied')

    browser.pickElement.mockImplementationOnce(() => pending.promise)
    const pickingAgain = controller.toggleElementPicker()
    expect(controller.elementState.value).toBe('picking')

    await vi.advanceTimersByTimeAsync(1_500)
    expect(controller.elementState.value).toBe('picking')

    pending.resolve({ canceled: true, copied: false })
    await pickingAgain
    expect(controller.elementState.value).toBe('idle')
    controller.dispose()
  })

  it('returns a canceled screenshot picker to the neutral context mode', async () => {
    const { browser, controller } = createController()
    browser.captureElement.mockResolvedValueOnce({ canceled: true, copied: false })

    await controller.toggleElementPicker('screenshot')

    expect(controller.elementState.value).toBe('idle')
    expect(controller.elementMode.value).toBe('context')
    controller.dispose()
  })

  it('cancels interactive capture and ignores late results when the active tab changes', async () => {
    const pendingElement = deferred<BrowserElementSelection>()
    const { activeTab, browser, controller, onElementCopied } = createController()
    browser.pickElement.mockImplementationOnce(() => pendingElement.promise)

    const picking = controller.toggleElementPicker()
    activeTab.value = tab('https://example.test/next', 'tab-2')
    await nextTick()

    expect(browser.cancelElementPicker).toHaveBeenCalledWith('tab-1')
    expect(controller.elementState.value).toBe('idle')

    pendingElement.resolve({ canceled: false, copied: true })
    await picking
    expect(controller.elementState.value).toBe('idle')
    expect(onElementCopied).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('accepts an area capture that finishes while its tab navigates', async () => {
    const pendingArea = deferred<BrowserAreaCaptureResult>()
    const { activeTab, browser, controller, onCaptureCopied } = createController()
    browser.captureArea.mockImplementationOnce(() => pendingArea.promise)

    const capturing = controller.toggleAreaCapture()
    activeTab.value = { ...tab('https://example.test/changed-during-selection'), navigationGeneration: 1, documentGeneration: 1 }
    await nextTick()
    pendingArea.resolve({ canceled: false, copied: true, width: 80, height: 40 })
    await capturing

    expect(browser.cancelAreaCapture).not.toHaveBeenCalled()
    expect(controller.captureState.value).toBe('copied')
    expect(onCaptureCopied).toHaveBeenCalledWith('area')
    controller.dispose()
  })

  it('keeps a new screenshot capture authoritative over an older reset timer', async () => {
    const pending = deferred<BrowserPageCaptureResult>()
    const { browser, controller, onCaptureCopied } = createController()

    await controller.toggleAreaCapture()
    expect(controller.captureState.value).toBe('copied')

    browser.capturePage.mockImplementationOnce(() => pending.promise)
    const capturing = controller.capturePage('full-page')
    expect(controller.captureState.value).toBe('capturing')

    await vi.advanceTimersByTimeAsync(2_400)
    expect(controller.captureState.value).toBe('capturing')

    pending.resolve({ copied: true, width: 120, height: 500 })
    await capturing
    expect(controller.captureState.value).toBe('copied')
    expect(onCaptureCopied).toHaveBeenLastCalledWith('full-page')
    controller.dispose()
  })

  it('does not start an element picker while a page screenshot is still capturing', async () => {
    const pending = deferred<BrowserPageCaptureResult>()
    const { browser, controller, onCaptureCopied } = createController()
    browser.capturePage.mockImplementationOnce(() => pending.promise)

    const capturing = controller.capturePage('full-page')
    expect(controller.captureState.value).toBe('capturing')

    await controller.toggleElementPicker('context')
    expect(browser.pickElement).not.toHaveBeenCalled()
    expect(controller.elementState.value).toBe('idle')

    pending.resolve({ copied: true, width: 120, height: 500 })
    await capturing
    expect(onCaptureCopied).toHaveBeenCalledWith('full-page')
    controller.dispose()
  })

  it.each(['area', 'page', 'cancel'] as const)(
    'keeps a newer %s action authoritative over a pending mode switch',
    async (action) => {
      const pendingPicker = deferred<BrowserElementSelection>()
      const pendingCancel = deferred<boolean>()
      const pendingArea = deferred<BrowserAreaCaptureResult>()
      const pendingPage = deferred<BrowserPageCaptureResult>()
      const { browser, controller } = createController()
      browser.pickElement.mockImplementationOnce(() => pendingPicker.promise)
      browser.cancelElementPicker.mockImplementationOnce(() => pendingCancel.promise)
      browser.captureArea.mockImplementationOnce(() => pendingArea.promise)
      browser.capturePage.mockImplementationOnce(() => pendingPage.promise)
      const picking = controller.toggleElementPicker()
      const switching = controller.toggleElementPicker('screenshot')
      const newer = action === 'area' ? controller.toggleAreaCapture()
        : action === 'page' ? controller.capturePage('viewport')
          : controller.cancelElementPicker()

      pendingCancel.resolve(true)
      await switching
      expect(browser.captureElement).not.toHaveBeenCalled()
      expect(browser.cancelAreaCapture).not.toHaveBeenCalled()
      expect(controller.captureState.value).toBe(action === 'area' ? 'picking' : action === 'page' ? 'capturing' : 'idle')
      pendingArea.resolve({ canceled: true, copied: false })
      pendingPage.resolve({ copied: true, width: 100, height: 80 })
      pendingPicker.resolve({ canceled: true, copied: false })
      await Promise.all([newer, picking])
      controller.dispose()
    }
  )

  it('starts the replacement capture after cancellation on the same tab', async () => {
    const pendingPicker = deferred<BrowserElementSelection>()
    const pendingCancel = deferred<boolean>()
    const { browser, controller } = createController()
    browser.pickElement.mockImplementationOnce(() => pendingPicker.promise)
    browser.cancelElementPicker.mockImplementationOnce(() => pendingCancel.promise)
    const picking = controller.toggleElementPicker()
    const switching = controller.toggleAreaCapture()
    expect(browser.captureArea).not.toHaveBeenCalled()
    pendingCancel.resolve(true)
    await switching
    expect(browser.captureArea).toHaveBeenCalledWith('tab-1')
    expect(controller.captureState.value).toBe('copied')
    pendingPicker.resolve({ canceled: true, copied: false })
    await picking
    controller.dispose()
  })

  it.each(['tab-change', 'dispose'] as const)(
    'does not restart capture after pending element cancellation and %s',
    async (change) => {
      for (const replacement of ['element', 'area', 'page'] as const) {
        const pendingPicker = deferred<BrowserElementSelection>()
        const pendingCancel = deferred<boolean>()
        const { activeTab, browser, controller } = createController()
        browser.pickElement.mockImplementationOnce(() => pendingPicker.promise)
        browser.cancelElementPicker.mockImplementationOnce(() => pendingCancel.promise)
        const picking = controller.toggleElementPicker()
        const switching = replacement === 'element'
          ? controller.toggleElementPicker('screenshot')
          : replacement === 'area'
            ? controller.toggleAreaCapture()
            : controller.capturePage('viewport')

        if (change === 'dispose') controller.dispose()
        else activeTab.value = tab('https://other.test/', 'tab-2')
        pendingCancel.resolve(true)
        await switching
        expect(browser.captureElement).not.toHaveBeenCalled()
        expect(browser.captureArea).not.toHaveBeenCalled()
        expect(browser.capturePage).not.toHaveBeenCalled()
        expect(controller.elementState.value).toBe('idle')
        expect(controller.captureState.value).toBe('idle')
        pendingPicker.resolve({ canceled: true, copied: false })
        await picking
        controller.dispose()
      }
    }
  )

  it.each(['element', 'page'] as const)(
    'does not start %s capture on another tab after pending area cancellation',
    async (replacement) => {
      const pendingPicker = deferred<BrowserAreaCaptureResult>()
      const pendingCancel = deferred<boolean>()
      const { activeTab, browser, controller } = createController()
      browser.captureArea.mockImplementationOnce(() => pendingPicker.promise)
      browser.cancelAreaCapture.mockImplementationOnce(() => pendingCancel.promise)
      const picking = controller.toggleAreaCapture()
      const switching = replacement === 'element'
        ? controller.toggleElementPicker()
        : controller.capturePage('full-page')
      activeTab.value = tab('https://other.test/', 'tab-2')
      pendingCancel.resolve(true)
      await switching
      expect(browser.pickElement).not.toHaveBeenCalled()
      expect(browser.capturePage).not.toHaveBeenCalled()
      pendingPicker.resolve({ canceled: true, copied: false })
      await picking
      controller.dispose()
    }
  )

  it('cancels a native area picker during disposal', async () => {
    const pending = deferred<BrowserAreaCaptureResult>()
    const { browser, controller } = createController()
    browser.captureArea.mockImplementationOnce(() => pending.promise)

    const capturing = controller.toggleAreaCapture()
    controller.dispose()
    expect(browser.cancelAreaCapture).toHaveBeenCalledWith('tab-1')

    pending.resolve({ canceled: false, copied: true })
    await capturing
    expect(controller.captureState.value).toBe('idle')
  })
})

it.each(['url', 'reload'] as const)('invalidates screenshot feedback on same-tab %s navigation', async change => {
  const { activeTab, browser, controller, onCaptureCopied } = createController()
  const pending = deferred<BrowserPageCaptureResult>()
  browser.capturePage.mockImplementationOnce(() => pending.promise)
  const capturing = controller.capturePage('viewport')
  expect(controller.captureState.value).toBe('capturing')
  activeTab.value = { ...activeTab.value!, ...(change === 'url'
    ? { url: 'https://example.test/next', navigationGeneration: 1, documentGeneration: 1 }
    : { navigationGeneration: 1, documentGeneration: 1 }) }
  expect(controller.captureState.value).toBe('idle')
  pending.resolve({ copied: true, width: 100, height: 80 })
  await capturing
  expect(onCaptureCopied).not.toHaveBeenCalled()
  expect(controller.captureState.value).toBe('idle')
  controller.dispose()
})

it('cancels a pending element picker when the same tab reloads', async () => {
  const { activeTab, browser, controller, onElementCopied, onCaptureCopied } = createController()
  const pending = deferred<BrowserElementSelection>()
  browser.pickElement.mockImplementationOnce(() => pending.promise)
  const picking = controller.toggleElementPicker()
  activeTab.value = { ...activeTab.value!, navigationGeneration: 1, documentGeneration: 1 }
  expect(browser.cancelElementPicker).toHaveBeenCalledWith('tab-1')
  pending.resolve({ copied: true, canceled: false })
  await picking
  expect(onElementCopied).not.toHaveBeenCalled()
  expect(onCaptureCopied).not.toHaveBeenCalled()
  expect(controller.elementState.value).toBe('idle')
  expect(controller.captureState.value).toBe('idle')
  controller.dispose()
})

// A change within the page cancelled the element picker, so on a site that moves its address to the section in view,
// scrolling to the element ended the pick.
it.each([
  ['the site moves its address to the section in view', { url: 'https://example.test/start#setup', navigationGeneration: 1 }],
  ['a route change by history.pushState', { url: 'https://example.test/start/profile', navigationGeneration: 1 }],
  ['history.replaceState keeps the address', { navigationGeneration: 1 }]
])('keeps the element picker and its result when %s', async (_name, changes) => {
  const { activeTab, browser, controller, onElementCopied } = createController()
  const pending = deferred<BrowserElementSelection>()
  browser.pickElement.mockImplementationOnce(() => pending.promise)
  const picking = controller.toggleElementPicker()
  activeTab.value = { ...activeTab.value!, ...changes }
  await nextTick()
  expect(browser.cancelElementPicker).not.toHaveBeenCalled()
  expect(controller.elementState.value).toBe('picking')
  pending.resolve({ copied: true, canceled: false })
  await picking
  expect(onElementCopied).toHaveBeenCalledOnce()
  controller.dispose()
})
