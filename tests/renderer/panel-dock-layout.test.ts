import { computed, defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PanelDock } from '../../src/shared/types.js'
import { usePanelDockLayout } from '../../src/renderer/src/features/panels/usePanelDockLayout.js'

type Controller = ReturnType<typeof usePanelDockLayout>

interface Harness {
  controller: Controller
  dock: Ref<PanelDock>
  modalOpen: Ref<boolean>
  panelOpen: Ref<boolean>
  setToolbarHeight: ReturnType<typeof vi.fn>
  setContentInsets: ReturnType<typeof vi.fn>
  wrapper: VueWrapper
}

const originalInnerWidth = window.innerWidth
const originalInnerHeight = window.innerHeight
const localStorageDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() { return values.size },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key) },
    setItem: (key, value) => { values.set(key, String(value)) }
  }
}

function bounds(overrides: Partial<DOMRect> = {}): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    right: 1200,
    bottom: 105,
    left: 0,
    width: 1200,
    height: 105,
    toJSON: () => ({}),
    ...overrides
  }
}

function mountHarness(initialDock: PanelDock = 'right', tabRailWidth = 0): Harness {
  const dock = ref<PanelDock>(initialDock)
  const modalOpen = ref(false)
  const panelOpen = ref(true)
  const setToolbarHeight = vi.fn()
  const setContentInsets = vi.fn()
  let controller!: Controller
  const wrapper = mount(defineComponent({
    setup() {
      const shell = ref<HTMLElement | null>(null)
      controller = usePanelDockLayout({
        dock,
        shell,
        dockedPanelOpen: computed(() => panelOpen.value),
        fullModalOpen: computed(() => modalOpen.value),
        tabRailWidth: computed(() => tabRailWidth),
        detachedWindow: false,
        shellApi: { setToolbarHeight, setContentInsets }
      })
      return () => h('header', { ref: shell })
    }
  }))
  vi.spyOn(wrapper.element, 'getBoundingClientRect').mockReturnValue(bounds())
  return { controller, dock, modalOpen, panelOpen, setToolbarHeight, setContentInsets, wrapper }
}

function resizeHandle() {
  const captured = new Set<number>()
  const handle = document.createElement('div')
  const setPointerCapture = vi.fn((pointerId: number) => captured.add(pointerId))
  const releasePointerCapture = vi.fn((pointerId: number) => captured.delete(pointerId))
  Object.defineProperties(handle, {
    setPointerCapture: { configurable: true, value: setPointerCapture },
    hasPointerCapture: { configurable: true, value: (pointerId: number) => captured.has(pointerId) },
    releasePointerCapture: { configurable: true, value: releasePointerCapture }
  })
  return { handle, setPointerCapture, releasePointerCapture }
}

function pointerEvent(handle: HTMLElement, details: Partial<PointerEvent>): PointerEvent {
  return {
    button: 0,
    pointerId: 1,
    clientX: 0,
    clientY: 0,
    currentTarget: handle,
    preventDefault: vi.fn(),
    ...details
  } as unknown as PointerEvent
}

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: memoryStorage() })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
})

afterEach(() => {
  if (localStorageDescriptor) Object.defineProperty(window, 'localStorage', localStorageDescriptor)
  else Reflect.deleteProperty(window, 'localStorage')
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight })
})

describe('usePanelDockLayout', () => {
  it.each(['top', 'bottom'] as const)('keeps the %s dock usable in a short viewport without replacing its saved size', (dock) => {
    window.localStorage.setItem('hronaut:panel-dock-size-vertical', '290')
    const harness = mountHarness(dock)
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 338 })
    try {
      harness.controller.reportShellHeight()
      // 338 - 105 leaves 233 px; the page card and its gutters keep a third of them.
      expect(harness.controller.size.value).toBe(155)
      expect(harness.setContentInsets).toHaveBeenLastCalledWith({ top: dock === 'top' ? 165 : 0, right: 10, bottom: dock === 'bottom' ? 165 : 10, left: 10 })
      expect(window.localStorage.getItem('hronaut:panel-dock-size-vertical')).toBe('290')
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
      harness.controller.reportShellHeight()
      expect(harness.controller.size.value).toBe(290)
    } finally { harness.wrapper.unmount() }
  })

  it.each([
    [0, 1], [1, 1], [20, 13], [233, 155], [359, 239], [360, 240],
    [361, 240], [459, 240], [460, 240], [461, 241], [695, 475], [1000, 700]
  ])('bounds the vertical dock at %s available CSS pixels, a third of them left to the page card', (available, maximum) => {
    const harness = mountHarness('bottom')
    try {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 105 + available })
      // Short of the 220 px reserve, the page card keeps a third of the space, its gutters included.
      if (available > 1 && available - 220 < maximum) expect(available - maximum).toBeGreaterThanOrEqual(Math.ceil(available / 3))
      expect(harness.controller.maximumSize()).toBe(maximum)
    } finally { harness.wrapper.unmount() }
  })

  it('keeps short-window side docks and fractional vertical allocation bounded', () => {
    const harness = mountHarness('right', 40)
    try {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 416 })
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 608 })
      expect(harness.controller.maximumSize('right', 183.5)).toBe(208)
      expect(harness.controller.maximumSize('left', 183.5)).toBe(208)
      expect(harness.controller.maximumSize('top', 183.5)).toBe(155)
      expect(harness.controller.maximumSize('bottom', 183.5)).toBe(155)
    } finally { harness.wrapper.unmount() }
  })

  it('composes a vertical tab rail with docked panel insets', async () => {
    const right = mountHarness('right', 280)
    right.controller.reportShellHeight()
    expect(right.setContentInsets).toHaveBeenLastCalledWith({ top: 0, right: 370, bottom: 10, left: 280 })
    right.wrapper.unmount()

    const left = mountHarness('left', 280)
    left.controller.reportShellHeight()
    expect(left.setContentInsets).toHaveBeenLastCalledWith({ top: 0, right: 10, bottom: 10, left: 650 })
    left.wrapper.unmount()
  })

  it('insets the page as a card: a gutter at the window edges and beside panels, none beside the rail or under the toolbar', () => {
    const rail = mountHarness('bottom', 280)
    try {
      rail.panelOpen.value = false
      rail.controller.reportShellHeight()
      expect(rail.setContentInsets).toHaveBeenLastCalledWith({ top: 0, right: 10, bottom: 10, left: 280 })
    } finally { rail.wrapper.unmount() }

    const top = mountHarness('top')
    try {
      top.controller.reportShellHeight()
      // The gutter sits between the docked panel and the page.
      expect(top.setContentInsets).toHaveBeenLastCalledWith({ top: top.controller.size.value + 10, right: 10, bottom: 10, left: 10 })
    } finally { top.wrapper.unmount() }
  })

  it('restores independent dock sizes and removes page insets while a full modal is open', async () => {
    window.localStorage.setItem('hronaut:panel-dock-size-horizontal', '530')
    window.localStorage.setItem('hronaut:panel-dock-size-vertical', '290')
    const harness = mountHarness()

    harness.controller.reportShellHeight()
    expect(harness.controller.size.value).toBe(530)
    expect(harness.setToolbarHeight).toHaveBeenLastCalledWith(105)
    expect(harness.setContentInsets).toHaveBeenLastCalledWith({ top: 0, right: 540, bottom: 10, left: 10 })

    harness.dock.value = 'bottom'
    await nextTick()
    await nextTick()
    expect(harness.controller.size.value).toBe(290)
    expect(harness.setContentInsets).toHaveBeenLastCalledWith({ top: 0, right: 10, bottom: 300, left: 10 })

    harness.modalOpen.value = true
    harness.controller.reportShellHeight()
    expect(harness.setToolbarHeight).toHaveBeenLastCalledWith(105)
    expect(harness.setContentInsets).toHaveBeenLastCalledWith({ top: 0, right: 0, bottom: 0, left: 0 })
    harness.wrapper.unmount()
  })

  it('leaves Home, End and the arrows with Alt, Ctrl or Cmd to the browser', () => {
    const harness = mountHarness()
    try {
      harness.controller.reportShellHeight()
      const before = harness.controller.size.value
      // Alt+Home shrank the panel instead of opening Home.
      for (const modifiers of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
        for (const key of ['Home', 'End', 'ArrowLeft']) {
          const event = new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers })
          harness.controller.resizeWithKeyboard(event)
          expect(event.defaultPrevented, key).toBe(false)
        }
      }
      expect(harness.controller.size.value).toBe(before)
      const plain = new KeyboardEvent('keydown', { key: 'Home', cancelable: true })
      harness.controller.resizeWithKeyboard(plain)
      expect(plain.defaultPrevented).toBe(true)
      expect(harness.controller.size.value).not.toBe(before)
    } finally {
      harness.wrapper.unmount()
    }
  })

  it('leaves most of the window to the website until the person sizes a side panel', () => {
    for (const [innerWidth, size] of [[1000, 360], [1280, 384], [1440, 432], [2560, 460]] as const) {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: innerWidth })
      const harness = mountHarness()
      harness.controller.reportShellHeight()
      expect(harness.controller.size.value).toBe(size)
      harness.wrapper.unmount()
    }
  })

  it('falls back to default dock sizes when local preference storage cannot be read', () => {
    const storage = memoryStorage()
    vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new Error('local preferences unavailable')
    })
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage })

    let harness: Harness | undefined
    expect(() => {
      harness = mountHarness()
    }).not.toThrow()
    harness?.controller.reportShellHeight()
    expect(harness?.controller.size.value).toBe(360)
    harness?.wrapper.unmount()
  })

  it('finishes resize and reset actions when local preference storage cannot be written', () => {
    const storage = memoryStorage()
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('local preferences unavailable')
    })
    vi.spyOn(storage, 'removeItem').mockImplementation(() => {
      throw new Error('local preferences unavailable')
    })
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage })
    const harness = mountHarness()
    harness.controller.reportShellHeight()
    const { handle } = resizeHandle()

    harness.controller.startResize(pointerEvent(handle, { pointerId: 9, clientX: 700 }))
    expect(() => {
      harness.controller.finishResize(pointerEvent(handle, { pointerId: 9, clientX: 620 }))
    }).not.toThrow()
    expect(harness.controller.resizeGesture.value).toBeNull()
    expect(() => harness.controller.resetSize()).not.toThrow()
    harness.wrapper.unmount()
  })

  it.each([
    ['right', 'close'], ['right', 'escape'], ['bottom', 'close'], ['bottom', 'escape']
  ] as const)('cancels a %s dock resize on %s without saving the partial drag', async (dock, action) => {
    const harness = mountHarness(dock)
    const { handle, releasePointerCapture } = resizeHandle()
    try {
      harness.controller.reportShellHeight()
      const originalSize = harness.controller.size.value
      harness.controller.startResize(pointerEvent(handle, { pointerId: 17, clientX: 700, clientY: 600 }))
      harness.controller.moveResize(pointerEvent(handle, { pointerId: 17, clientX: 640, clientY: 540 }))
      expect(harness.controller.size.value).toBe(originalSize + 60)
      if (action === 'close') harness.panelOpen.value = false
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(harness.controller.resizeGesture.value).toBeNull()
      expect(releasePointerCapture).toHaveBeenCalledWith(17)
      expect(harness.controller.size.value).toBe(originalSize)
      const move = new MouseEvent('pointermove', { clientX: 500, clientY: 400 })
      Object.defineProperty(move, 'pointerId', { value: 17 })
      window.dispatchEvent(move)
      const finish = new Event('pointerup')
      Object.defineProperty(finish, 'pointerId', { value: 17 })
      window.dispatchEvent(finish)
      await nextTick()
      expect(harness.controller.size.value).toBe(originalSize)
      expect(window.localStorage.getItem('hronaut:panel-dock-size-horizontal')).toBeNull()
      expect(window.localStorage.getItem('hronaut:panel-dock-size-vertical')).toBeNull()
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1500 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 })
      harness.controller.reportShellHeight()
      expect(harness.controller.size.value).toBe(dock === 'right' ? 450 : 450)
    } finally { harness.wrapper.unmount() }
  })

  it('ignores a stale resize handle after its panel closes', () => {
    const harness = mountHarness()
    const { handle, setPointerCapture } = resizeHandle()
    try {
      harness.panelOpen.value = false
      harness.controller.startResize(pointerEvent(handle, { pointerId: 19 }))
      expect(harness.controller.resizeGesture.value).toBeNull()
      expect(setPointerCapture).not.toHaveBeenCalled()
    } finally { harness.wrapper.unmount() }
  })

  it.each([
    ['right', false], ['right', true], ['left', false], ['left', true],
    ['bottom', false], ['bottom', true], ['top', false], ['top', true]
  ] as const)('saves the %s dock release position with preceding move=%s', (dock, moved) => {
    const harness = mountHarness(dock)
    const { handle, releasePointerCapture } = resizeHandle()
    const direction = dock === 'right' || dock === 'bottom' ? -1 : 1
    const horizontal = dock === 'right' || dock === 'left'
    const dispatch = (type: string, delta: number, pointerId = 21): void => {
      const event = new MouseEvent(type, {
        clientX: 500 + (horizontal ? delta * direction : 0),
        clientY: 400 + (horizontal ? 0 : delta * direction)
      })
      Object.defineProperty(event, 'pointerId', { value: pointerId })
      window.dispatchEvent(event)
    }
    try {
      harness.controller.reportShellHeight()
      const originalSize = harness.controller.size.value
      harness.controller.startResize(pointerEvent(handle, { pointerId: 21, clientX: 500, clientY: 400 }))
      if (moved) dispatch('pointermove', 40)
      dispatch('pointerup', 80, 22)
      expect(harness.controller.resizeGesture.value).not.toBeNull()
      expect(harness.controller.size.value).toBe(originalSize + (moved ? 40 : 0))
      dispatch('pointerup', 80)
      expect(harness.controller.size.value).toBe(originalSize + 80)
      expect(harness.controller.resizeGesture.value).toBeNull()
      expect(releasePointerCapture).toHaveBeenCalledWith(21)
      expect(window.localStorage.getItem(`hronaut:panel-dock-size-${horizontal ? 'horizontal' : 'vertical'}`))
        .toBe(String(originalSize + 80))
      dispatch('pointermove', 120)
      expect(harness.controller.size.value).toBe(originalSize + 80)
    } finally { harness.wrapper.unmount() }
  })

  it.each(['pointercancel', 'lostpointercapture'])('does not treat %s coordinates as a pointer release', type => {
    const harness = mountHarness()
    const { handle } = resizeHandle()
    try {
      harness.controller.reportShellHeight()
      harness.controller.startResize(pointerEvent(handle, { pointerId: 23, clientX: 700 }))
      harness.controller.moveResize(pointerEvent(handle, { pointerId: 23, clientX: 660 }))
      const event = new MouseEvent(type, { clientX: 0 })
      Object.defineProperty(event, 'pointerId', { value: 23 })
      if (type === 'lostpointercapture') handle.dispatchEvent(event)
      else window.dispatchEvent(event)
      expect(harness.controller.resizeGesture.value).toBeNull()
      expect(harness.controller.size.value).toBe(400)
      expect(window.localStorage.getItem('hronaut:panel-dock-size-horizontal')).toBe('400')
    } finally { harness.wrapper.unmount() }
  })

  it('finishes a resize against its starting axis when the panel is redocked mid-gesture', async () => {
    const harness = mountHarness()
    harness.controller.reportShellHeight()
    const { handle, releasePointerCapture } = resizeHandle()

    harness.controller.startResize(pointerEvent(handle, { pointerId: 7, clientX: 700 }))
    harness.controller.moveResize(pointerEvent(handle, { pointerId: 7, clientX: 620 }))
    expect(harness.controller.size.value).toBe(440)

    harness.dock.value = 'bottom'
    await nextTick()
    expect(harness.controller.resizeGesture.value).toBeNull()
    expect(releasePointerCapture).toHaveBeenCalledWith(7)
    expect(window.localStorage.getItem('hronaut:panel-dock-size-horizontal')).toBe('440')
    expect(window.localStorage.getItem('hronaut:panel-dock-size-vertical')).toBeNull()
    expect(harness.controller.size.value).toBe(360)

    harness.controller.moveResize(pointerEvent(handle, { pointerId: 7, clientY: 500 }))
    expect(window.localStorage.getItem('hronaut:panel-dock-size-vertical')).toBeNull()
    harness.wrapper.unmount()
  })

  it('cleans up on lost pointer capture and on component disposal', () => {
    const harness = mountHarness()
    harness.controller.reportShellHeight()
    const first = resizeHandle()
    harness.controller.startResize(pointerEvent(first.handle, { pointerId: 11, clientX: 700 }))
    const lostCapture = new Event('lostpointercapture')
    Object.defineProperty(lostCapture, 'pointerId', { value: 11 })
    first.handle.dispatchEvent(lostCapture)
    expect(harness.controller.resizeGesture.value).toBeNull()
    expect(window.localStorage.getItem('hronaut:panel-dock-size-horizontal')).toBe('360')

    const second = resizeHandle()
    harness.controller.startResize(pointerEvent(second.handle, { pointerId: 12, clientX: 700 }))
    harness.wrapper.unmount()
    expect(harness.controller.resizeGesture.value).toBeNull()
    expect(second.releasePointerCapture).toHaveBeenCalledWith(12)
  })

  it('stops queued layout work and active resize listeners on explicit disposal', async () => {
    const harness = mountHarness()
    const { handle, releasePointerCapture } = resizeHandle()
    harness.controller.startResize(pointerEvent(handle, { pointerId: 13, clientX: 700 }))

    harness.dock.value = 'bottom'
    harness.controller.dispose()
    harness.controller.dispose()
    harness.setToolbarHeight.mockClear()
    harness.setContentInsets.mockClear()
    await nextTick()
    await nextTick()

    expect(harness.controller.resizeGesture.value).toBeNull()
    expect(releasePointerCapture).toHaveBeenCalledWith(13)
    expect(harness.setToolbarHeight).not.toHaveBeenCalled()
    expect(harness.setContentInsets).not.toHaveBeenCalled()
  })
})
