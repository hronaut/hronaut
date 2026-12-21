import { isHronautHomeUrl } from '../../../../shared/home-url.js'
import { ref, watch, type Ref } from 'vue'
import type { HronautApi, BrowserTabState } from '../../../../shared/types.js'

type PageCaptureBrowserApi = Pick<
  HronautApi,
  'pickElement' | 'pickCommentTarget' | 'captureElement' | 'cancelElementPicker' | 'captureArea' | 'cancelAreaCapture' | 'capturePage'
>

type CopyingPickerMode = 'context' | 'screenshot'
/** What the picked element is for: context or a picture to copy, or a comment for the agent. */
export type ElementPickerMode = CopyingPickerMode | 'comment'
export type ElementPickerState = 'idle' | 'picking' | 'copied' | 'error'
export type ScreenshotCaptureMode = 'area' | 'viewport' | 'full-page'
export type ScreenshotCaptureState = 'idle' | 'picking' | 'capturing' | 'copied' | 'error'

export interface PageCaptureControllerOptions {
  activeTab: Readonly<Ref<BrowserTabState | undefined>>
  browser: PageCaptureBrowserApi
  onElementCopied: (mode: CopyingPickerMode) => void
  onElementFailed: (mode: ElementPickerMode, error: unknown) => void
  onCommentTargetPicked: () => void
  onCaptureCopied: (mode: ScreenshotCaptureMode) => void
  onCaptureFailed: (mode: ScreenshotCaptureMode, error: unknown) => string
}

interface PageRequest {
  generation: number
  tabId: string
}

export function usePageCaptureController(options: PageCaptureControllerOptions) {
  const elementState = ref<ElementPickerState>('idle')
  const elementMode = ref<ElementPickerMode>('context')
  const captureState = ref<ScreenshotCaptureState>('idle')
  const captureMode = ref<ScreenshotCaptureMode>('area')
  const captureError = ref('')
  let transitionGeneration = 0
  let elementGeneration = 0
  let captureGeneration = 0
  let elementTabId: string | undefined
  let captureTabId: string | undefined
  let elementResetTimer: number | undefined
  let captureResetTimer: number | undefined

  function activeWebsite(): BrowserTabState | null {
    const tab = options.activeTab.value
    return tab && !isHronautHomeUrl(tab.url) ? tab : null
  }

  function clearElementReset(): void {
    if (elementResetTimer !== undefined) window.clearTimeout(elementResetTimer)
    elementResetTimer = undefined
  }

  function clearCaptureReset(): void {
    if (captureResetTimer !== undefined) window.clearTimeout(captureResetTimer)
    captureResetTimer = undefined
  }

  function beginElement(): PageRequest | null {
    const tab = activeWebsite()
    if (!tab) return null
    clearElementReset()
    return { generation: ++elementGeneration, tabId: tab.id }
  }

  function beginCapture(): PageRequest | null {
    const tab = activeWebsite()
    if (!tab) return null
    clearCaptureReset()
    return { generation: ++captureGeneration, tabId: tab.id }
  }

  function elementRequestIsCurrent(request: PageRequest): boolean {
    const tab = options.activeTab.value
    return request.generation === elementGeneration
      && tab?.id === request.tabId
  }

  function captureRequestIsCurrent(request: PageRequest): boolean {
    const tab = options.activeTab.value
    return request.generation === captureGeneration
      && tab?.id === request.tabId
  }

  function resetElementState(): void {
    elementState.value = 'idle'
    elementMode.value = 'context'
  }

  function resetCaptureState(): void {
    captureState.value = 'idle'
    captureMode.value = 'area'
    captureError.value = ''
  }

  function resetElementSoon(request: PageRequest): void {
    clearElementReset()
    elementResetTimer = window.setTimeout(() => {
      if (!elementRequestIsCurrent(request)) return
      resetElementState()
      elementResetTimer = undefined
    }, 1_500)
  }

  function resetCaptureSoon(request: PageRequest): void {
    clearCaptureReset()
    captureResetTimer = window.setTimeout(() => {
      if (!captureRequestIsCurrent(request)) return
      resetCaptureState()
      captureResetTimer = undefined
    }, 2_400)
  }

  async function stopElementPicker(): Promise<void> {
    const tabId = elementTabId
    elementGeneration += 1
    elementTabId = undefined
    clearElementReset()
    resetElementState()
    if (tabId) await options.browser.cancelElementPicker(tabId).catch(() => false)
  }

  async function stopAreaCapture(): Promise<void> {
    const tabId = captureTabId
    captureGeneration += 1
    captureTabId = undefined
    clearCaptureReset()
    resetCaptureState()
    if (tabId) await options.browser.cancelAreaCapture(tabId).catch(() => false)
  }

  // Explicit cancellation supersedes pending transitions; internal cleanup does not.
  function cancelElementPicker(): Promise<void> {
    transitionGeneration += 1
    return stopElementPicker()
  }

  async function toggleElementPicker(mode: ElementPickerMode = 'context'): Promise<void> {
    const transition = ++transitionGeneration
    if (captureState.value === 'capturing') return
    if (elementState.value === 'picking') {
      const restartInAnotherMode = elementMode.value !== mode
      await stopElementPicker()
      if (transition !== transitionGeneration) return
      if (!restartInAnotherMode) return
    }
    if (captureState.value === 'picking') {
      await stopAreaCapture()
      if (transition !== transitionGeneration) return
    }
    const request = beginElement()
    if (!request) return
    elementTabId = request.tabId
    elementMode.value = mode
    elementState.value = 'picking'
    try {
      if (mode === 'comment') {
        const { canceled } = await options.browser.pickCommentTarget(request.tabId)
        if (!elementRequestIsCurrent(request)) return
        elementTabId = undefined
        resetElementState()
        if (!canceled) options.onCommentTargetPicked()
        return
      }
      const result = mode === 'screenshot'
        ? await options.browser.captureElement(request.tabId)
        : await options.browser.pickElement(request.tabId)
      if (!elementRequestIsCurrent(request)) return
      elementTabId = undefined
      if (!result.copied) {
        resetElementState()
        return
      }
      elementState.value = 'copied'
      options.onElementCopied(mode)
      resetElementSoon(request)
    } catch (error) {
      if (!elementRequestIsCurrent(request)) return
      elementTabId = undefined
      elementState.value = 'error'
      options.onElementFailed(mode, error)
      resetElementSoon(request)
    }
  }

  async function toggleAreaCapture(): Promise<void> {
    const transition = ++transitionGeneration
    if (captureState.value === 'picking') {
      await stopAreaCapture()
      return
    }
    if (captureState.value === 'capturing') return
    if (elementState.value === 'picking') {
      await stopElementPicker()
      if (transition !== transitionGeneration) return
    }
    const request = beginCapture()
    if (!request) return
    captureTabId = request.tabId
    captureMode.value = 'area'
    captureError.value = ''
    captureState.value = 'picking'
    try {
      const result = await options.browser.captureArea(request.tabId)
      if (!captureRequestIsCurrent(request)) return
      captureTabId = undefined
      if (!result.copied) {
        resetCaptureState()
        return
      }
      captureState.value = 'copied'
      options.onCaptureCopied('area')
      resetCaptureSoon(request)
    } catch (error) {
      if (!captureRequestIsCurrent(request)) return
      captureTabId = undefined
      captureState.value = 'error'
      captureError.value = options.onCaptureFailed('area', error)
      resetCaptureSoon(request)
    }
  }

  async function capturePage(mode: Exclude<ScreenshotCaptureMode, 'area'>): Promise<void> {
    const transition = ++transitionGeneration
    if (elementState.value === 'picking') {
      await stopElementPicker()
      if (transition !== transitionGeneration) return
    }
    if (captureState.value === 'picking') {
      await stopAreaCapture()
      if (transition !== transitionGeneration) return
    }
    if (captureState.value === 'capturing') return
    const request = beginCapture()
    if (!request) return
    captureTabId = request.tabId
    captureMode.value = mode
    captureError.value = ''
    captureState.value = 'capturing'
    try {
      const result = await options.browser.capturePage({ tabId: request.tabId, fullPage: mode === 'full-page' })
      if (!captureRequestIsCurrent(request)) return
      captureTabId = undefined
      captureState.value = result.copied ? 'copied' : 'idle'
      if (result.copied) {
        options.onCaptureCopied(mode)
        resetCaptureSoon(request)
      }
    } catch (error) {
      if (!captureRequestIsCurrent(request)) return
      captureTabId = undefined
      captureState.value = 'error'
      captureError.value = options.onCaptureFailed(mode, error)
      resetCaptureSoon(request)
    }
  }

  function invalidateContext(): void {
    transitionGeneration += 1
    const elementToCancel = elementState.value === 'picking' ? elementTabId : undefined
    const areaToCancel = captureState.value === 'picking' ? captureTabId : undefined
    elementGeneration += 1
    captureGeneration += 1
    elementTabId = undefined
    captureTabId = undefined
    clearElementReset()
    clearCaptureReset()
    resetElementState()
    resetCaptureState()
    if (elementToCancel) void options.browser.cancelElementPicker(elementToCancel).catch(() => false)
    if (areaToCancel) void options.browser.cancelAreaCapture(areaToCancel).catch(() => false)
  }

  // Another tab, another page or a reload ends a pick or capture. A change within the page keeps it, such as a site
  // moving its address to the section in view while the person scrolls to the element.
  const stopContextWatcher = watch(
    () => [options.activeTab.value?.id, options.activeTab.value?.documentGeneration] as const,
    ([tabId, documentGeneration], previousContext) => {
      if (previousContext && tabId === previousContext[0] && documentGeneration === previousContext[1]) return
      // Area selection owns a frozen image and intentionally survives navigation.
      if (previousContext && tabId === previousContext[0] && captureState.value === 'picking') return
      invalidateContext()
    },
    { immediate: true, flush: 'sync' }
  )

  function dispose(): void {
    stopContextWatcher()
    invalidateContext()
  }

  return {
    elementState,
    elementMode,
    captureState,
    captureMode,
    captureError,
    toggleElementPicker,
    cancelElementPicker,
    toggleAreaCapture,
    capturePage,
    dispose
  }
}

export type PageCaptureController = ReturnType<typeof usePageCaptureController>
