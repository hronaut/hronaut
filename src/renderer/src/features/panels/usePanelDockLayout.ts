import { nextTick, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import { shellHeightForBrowserContent } from '../../../../shared/update-presentation.js'
import { pageCardInsets, type ContentInsets } from '../../../../shared/page-card.js'
import type { PanelDock } from '../../../../shared/types.js'
import {
  readLocalPreference,
  removeLocalPreference,
  writeLocalPreference
} from '../../local-preferences.js'

type DockedPanelPosition = Exclude<PanelDock, 'window'>

interface ShellLayoutApi {
  setToolbarHeight(height: number): void
  setContentInsets(insets: ContentInsets): void
}

interface PanelDockLayoutOptions {
  dock: Ref<PanelDock>
  shell: Ref<HTMLElement | null>
  dockedPanelOpen: ComputedRef<boolean>
  fullModalOpen: ComputedRef<boolean>
  tabRailWidth: ComputedRef<number>
  /** The full-page view hides the tabs and the toolbar, so in full screen the pages have the whole screen. */
  chromeHidden?: Readonly<Ref<boolean>>
  detachedWindow: boolean
  shellApi: ShellLayoutApi
}

interface PanelResizeGesture {
  pointerId: number
  coordinate: number
  size: number
  preferredSize: number | null
  dock: DockedPanelPosition
  handle: HTMLElement
}

const HORIZONTAL_SIZE_KEY = 'hronaut:panel-dock-size-horizontal'
const VERTICAL_SIZE_KEY = 'hronaut:panel-dock-size-vertical'

function storedPositiveNumber(key: string): number | null {
  const value = Number(readLocalPreference(key))
  return Number.isFinite(value) && value > 0 ? value : null
}

function isHorizontalDock(dock: PanelDock): boolean {
  return dock === 'right' || dock === 'left'
}

function isDockedPosition(dock: PanelDock): dock is DockedPanelPosition {
  return dock !== 'window'
}

/** A side panel nobody has resized: enough for its controls, with most of the window left to the website. */
function defaultSideSize(): number {
  return Math.min(460, Math.max(360, Math.round(window.innerWidth * 0.3)))
}

export function usePanelDockLayout(options: PanelDockLayoutOptions) {
  let disposed = false
  const size = ref(480)
  const shellContentTop = ref(105)
  const horizontalSize = ref<number | null>(storedPositiveNumber(HORIZONTAL_SIZE_KEY))
  const verticalSize = ref<number | null>(storedPositiveNumber(VERTICAL_SIZE_KEY))
  const resizeGesture = ref<PanelResizeGesture | null>(null)

  function maximumSize(
    dock: PanelDock = options.dock.value,
    shellHeight = options.shell.value?.getBoundingClientRect().height ?? shellContentTop.value
  ): number {
    if (isHorizontalDock(dock)) {
      return Math.max(1, Math.min(840, window.innerWidth - options.tabRailWidth.value - 360))
    }
    const availableHeight = Math.max(0, window.innerHeight - shellHeight)
    // Keep the usual 220px reserve for the page card and its gutters when both
    // surfaces fit. In a short viewport, recover up to the panel's 240px minimum
    // while leaving the page card, gutters included, at least one third of the
    // available space. Taking the gutters from the panel instead would leave
    // Page tools too short to show a whole result.
    const compactMaximum = Math.min(240, Math.floor(availableHeight * 2 / 3))
    return Math.max(1, Math.min(700, Math.max(availableHeight - 220, compactMaximum)))
  }

  function minimumSize(dock: PanelDock = options.dock.value, maximum = maximumSize(dock)): number {
    return Math.min(isHorizontalDock(dock) ? 320 : 240, maximum)
  }

  function reportShellHeight(): void {
    if (disposed || options.detachedWindow || !options.shell.value) return
    const shellHeight = options.shell.value.getBoundingClientRect().height
    shellContentTop.value = Math.ceil(shellHeight)
    const dock = options.dock.value
    const horizontal = isHorizontalDock(dock)
    const preferredSize = horizontal
      ? horizontalSize.value ?? defaultSideSize()
      : verticalSize.value ?? Math.round(window.innerHeight * 0.45)
    const maximum = maximumSize(dock, shellHeight)
    const minimum = minimumSize(dock, maximum)
    size.value = Math.round(Math.min(maximum, Math.max(minimum, preferredSize)))

    // Website content is a native WebContentsView. Renderer-owned UI may reserve
    // its space only when it is true application chrome or a full modal. Any
    // transient popover that overlaps a website must use a topmost native view.
    const modalOpen = options.fullModalOpen.value
    const toolbarHeight = shellHeightForBrowserContent({
      shellHeight,
      viewportHeight: window.innerHeight,
      modalOpen
    })
    options.shellApi.setToolbarHeight(toolbarHeight)
    const sidePanelInset = Array.from(
      options.shell.value.querySelectorAll<HTMLElement>('[data-shell-side-panel]')
    ).reduce((inset, panel) => Math.max(inset, window.innerWidth - panel.getBoundingClientRect().left), 0)
    // A panel beside the page still needs its room in full screen.
    const shellHidden = options.chromeHidden?.value && !options.dockedPanelOpen.value && sidePanelInset <= 0 ? { shellHidden: true } : {}
    if (modalOpen) {
      // Pages keep their place under a full modal.
      options.shellApi.setContentInsets({ top: 0, right: 0, bottom: 0, left: 0, ...shellHidden })
      return
    }
    const insets = pageCardInsets({
      railWidth: options.tabRailWidth.value,
      dock,
      dockSize: options.dockedPanelOpen.value ? size.value : 0,
      sidePanelInset: Math.ceil(sidePanelInset)
    })
    options.shellApi.setContentInsets({ ...insets, ...shellHidden })
  }

  function setSize(nextSize: number, persist: boolean, dock: DockedPanelPosition): void {
    if (disposed) return
    const maximum = maximumSize(dock)
    const minimum = minimumSize(dock, maximum)
    const next = Math.round(Math.min(maximum, Math.max(minimum, nextSize)))
    const horizontal = isHorizontalDock(dock)
    if (horizontal) horizontalSize.value = next
    else verticalSize.value = next
    if (persist) writeLocalPreference(horizontal ? HORIZONTAL_SIZE_KEY : VERTICAL_SIZE_KEY, String(next))
    reportShellHeight()
  }

  function removeResizeListeners(gesture: PanelResizeGesture): void {
    window.removeEventListener('pointermove', moveResize)
    window.removeEventListener('pointerup', finishResize)
    window.removeEventListener('pointercancel', finishResize)
    window.removeEventListener('keydown', cancelResizeWithKeyboard)
    gesture.handle.removeEventListener('lostpointercapture', finishResize)
  }

  function endResize(pointerId: number, persist: boolean): void {
    const gesture = resizeGesture.value
    if (!gesture || gesture.pointerId !== pointerId) return
    resizeGesture.value = null
    removeResizeListeners(gesture)
    if (gesture.handle.hasPointerCapture(pointerId)) gesture.handle.releasePointerCapture(pointerId)
    if (persist) setSize(size.value, true, gesture.dock)
  }

  function startResize(event: PointerEvent): void {
    if (disposed || !options.dockedPanelOpen.value) return
    const dock = options.dock.value
    if (event.button !== 0 || !isDockedPosition(dock)) return
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    handle.setPointerCapture(event.pointerId)
    resizeGesture.value = {
      pointerId: event.pointerId,
      coordinate: isHorizontalDock(dock) ? event.clientX : event.clientY,
      size: size.value,
      preferredSize: isHorizontalDock(dock) ? horizontalSize.value : verticalSize.value,
      dock,
      handle
    }
    window.addEventListener('pointermove', moveResize)
    window.addEventListener('pointerup', finishResize)
    window.addEventListener('pointercancel', finishResize)
    window.addEventListener('keydown', cancelResizeWithKeyboard)
    handle.addEventListener('lostpointercapture', finishResize)
  }

  function moveResize(event: PointerEvent): void {
    const gesture = resizeGesture.value
    if (!gesture || gesture.pointerId !== event.pointerId) return
    const coordinate = isHorizontalDock(gesture.dock) ? event.clientX : event.clientY
    const direction = gesture.dock === 'right' || gesture.dock === 'bottom' ? -1 : 1
    setSize(gesture.size + (coordinate - gesture.coordinate) * direction, false, gesture.dock)
  }

  function finishResize(event: PointerEvent): void {
    if (event.type === 'pointerup') moveResize(event)
    endResize(event.pointerId, true)
  }

  function cancelResize(): void {
    const gesture = resizeGesture.value
    if (!gesture) return
    endResize(gesture.pointerId, false)
    if (isHorizontalDock(gesture.dock)) horizontalSize.value = gesture.preferredSize
    else verticalSize.value = gesture.preferredSize
    reportShellHeight()
  }

  function cancelResizeWithKeyboard(event: KeyboardEvent): void {
    if (event.key === 'Escape') cancelResize()
  }

  function resizeWithKeyboard(event: KeyboardEvent): void {
    const dock = options.dock.value
    if (!isDockedPosition(dock)) return
    // With Alt, Ctrl or Cmd these keys are the browser's, such as Alt+Home for Home and Alt+Left for Back.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const horizontal = isHorizontalDock(dock)
    if (event.key === 'Home') {
      event.preventDefault()
      setSize(horizontal ? 320 : 240, true, dock)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      setSize(maximumSize(dock), true, dock)
      return
    }
    const direction = horizontal
      ? event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
      : event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!direction) return
    event.preventDefault()
    const outwardDirection = dock === 'right' || dock === 'bottom' ? -direction : direction
    setSize(size.value + outwardDirection * (event.shiftKey ? 48 : 16), true, dock)
  }

  function resetSize(): void {
    const dock = options.dock.value
    if (isHorizontalDock(dock)) {
      horizontalSize.value = null
      removeLocalPreference(HORIZONTAL_SIZE_KEY)
    } else {
      verticalSize.value = null
      removeLocalPreference(VERTICAL_SIZE_KEY)
    }
    reportShellHeight()
  }

  const stopDockWatch = watch(options.dock, async (dock) => {
    const gesture = resizeGesture.value
    if (gesture && gesture.dock !== dock) endResize(gesture.pointerId, true)
    await nextTick()
    if (!disposed) reportShellHeight()
  })

  const stopTabRailWidthWatch = watch([options.tabRailWidth, () => options.chromeHidden?.value], async () => {
    await nextTick()
    if (!disposed) reportShellHeight()
  })

  const stopPanelOpenWatch = watch(options.dockedPanelOpen, (open) => {
    if (!open) cancelResize()
  }, { flush: 'sync' })

  function dispose(): void {
    if (disposed) return
    const gesture = resizeGesture.value
    if (gesture) endResize(gesture.pointerId, false)
    disposed = true
    stopDockWatch()
    stopTabRailWidthWatch()
    stopPanelOpenWatch()
  }

  onBeforeUnmount(dispose)

  return {
    size,
    shellContentTop,
    resizeGesture,
    reportShellHeight,
    maximumSize,
    minimumSize,
    startResize,
    moveResize,
    finishResize,
    resizeWithKeyboard,
    resetSize,
    dispose
  }
}
