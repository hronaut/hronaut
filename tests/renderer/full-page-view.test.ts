import { effectScope, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FullScreenEdge } from '../../src/shared/full-screen-edge.js'
import { useFullPageView } from '../../src/renderer/src/composables/useFullPageView.js'

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.body.replaceChildren() })

function harness(options: { available?: boolean } = {}) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const scope = effectScope()
  const available = ref(options.available ?? true)
  const attention = ref(false)
  let changed: (on: boolean) => void = () => undefined
  let edgeChanged: (edge: FullScreenEdge) => void = () => undefined
  const setTabFullScreen = vi.fn()
  const showToast = vi.fn()
  const view = scope.run(() => useFullPageView({
    available,
    attention,
    fullScreen: {
      api: {
        windowChrome: { platform: 'linux', mode: 'overlay', mainWindow: true },
        setTabFullScreen,
        onTabFullScreenChanged: (listener) => { changed = listener; return () => undefined },
        onFullScreenEdge: (listener) => { edgeChanged = listener; return () => undefined }
      },
      translate: (key, parameters) => typeof parameters?.key === 'string' ? `${key} ${parameters.key}` : key,
      showToast
    }
  }))!
  const fullScreen = { changed: (on: boolean) => changed(on), edge: (edge: FullScreenEdge) => edgeChanged(edge), setTabFullScreen, showToast }
  const chrome = document.createElement('div')
  const field = document.createElement('input')
  const outside = document.createElement('input')
  chrome.append(field)
  document.body.append(chrome, outside)
  chrome.addEventListener('mouseover', view.reveal)
  chrome.addEventListener('mouseleave', view.conceal)
  chrome.addEventListener('focusin', view.reveal)
  chrome.addEventListener('focusout', view.focusOut)
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  return { view, fullScreen, available, attention, chrome, field, outside, dispose: () => scope.stop() }
}

describe('full-page view', () => {
  it('turns on only over a website, and off anywhere', () => {
    const h = harness({ available: false })
    try {
      expect(h.view.toggle()).toBe(false)
      expect(h.view.enabled.value).toBe(false)
      h.available.value = true
      expect(h.view.toggle()).toBe(true)
      expect(h.view.concealed.value).toBe(true)
      // Home or Settings shows the usual chrome; the view comes back on the next website.
      h.available.value = false
      expect(h.view.active.value).toBe(false)
      expect(h.view.concealed.value).toBe(false)
      h.available.value = true
      expect(h.view.concealed.value).toBe(true)
      h.available.value = false
      expect(h.view.toggle()).toBe(true)
      expect(h.view.enabled.value).toBe(false)
    } finally { h.dispose() }
  })

  it('shows the chrome after a short rest at the edge and hides it once the pointer leaves', () => {
    const h = harness()
    try {
      h.view.toggle()
      h.chrome.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      vi.advanceTimersByTime(80)
      // A pointer passing on its way elsewhere does not move the page.
      h.chrome.dispatchEvent(new MouseEvent('mouseleave'))
      vi.advanceTimersByTime(500)
      expect(h.view.concealed.value).toBe(true)
      h.chrome.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      vi.advanceTimersByTime(100)
      // Moving between the chrome's parts while arriving does not restart the wait.
      h.field.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      vi.advanceTimersByTime(80)
      expect(h.view.concealed.value).toBe(false)
      h.chrome.dispatchEvent(new MouseEvent('mouseleave'))
      vi.advanceTimersByTime(259)
      expect(h.view.concealed.value).toBe(false)
      vi.advanceTimersByTime(1)
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  it('keeps the chrome while it has focus and hides it when the window loses focus to the page', () => {
    const h = harness()
    try {
      h.view.toggle()
      h.field.focus()
      expect(h.view.concealed.value).toBe(false)
      h.chrome.dispatchEvent(new MouseEvent('mouseleave'))
      vi.advanceTimersByTime(500)
      expect(h.view.concealed.value).toBe(false)
      // Clicking the page takes focus from the shell's window.
      window.dispatchEvent(new Event('blur'))
      vi.advanceTimersByTime(400)
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  it('moves the page only once a click on it is done', () => {
    const h = harness()
    try {
      h.view.toggle()
      h.chrome.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      vi.advanceTimersByTime(180)
      expect(h.view.concealed.value).toBe(false)
      // The press takes focus from the shell; the page keeps its place until the release.
      window.dispatchEvent(new Event('blur'))
      vi.advanceTimersByTime(399)
      expect(h.view.concealed.value).toBe(false)
      vi.advanceTimersByTime(1)
      expect(h.view.concealed.value).toBe(true)
      // Hidden chrome stays hidden.
      window.dispatchEvent(new Event('blur'))
      expect(h.view.concealed.value).toBe(true)
      // The pointer can come back to the band at once.
      h.chrome.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      vi.advanceTimersByTime(180)
      expect(h.view.concealed.value).toBe(false)
      // Leaving the view ends the wait.
      window.dispatchEvent(new Event('blur'))
      h.view.toggle()
      h.view.toggle()
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  // A press on a tab shows it while the button is down, and its page takes the keyboard then: the chrome went 400 ms
  // after the press, in the middle of a drag of that tab.
  it('keeps the chrome through a press on a tab that gives the page the keyboard, and through its drag', () => {
    const h = harness()
    h.chrome.classList.add('shell')
    h.field.setAttribute('role', 'tab')
    h.field.dataset.tabId = 'a'
    const pointer = (type: string) => h.field.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, isPrimary: true, button: 0 }))
    try {
      h.view.toggle()
      h.chrome.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      vi.advanceTimersByTime(180)
      pointer('pointerdown')
      vi.spyOn(document, 'hasFocus').mockReturnValue(false)
      window.dispatchEvent(new Event('blur'))
      pointer('pointercancel')
      h.field.dispatchEvent(new Event('dragstart', { bubbles: true }))
      vi.advanceTimersByTime(1000)
      expect(h.view.concealed.value).toBe(false)
      // A tab dropped is not a click on the page: the chrome stays while the pointer is on it.
      h.field.dispatchEvent(new Event('dragend', { bubbles: true }))
      vi.advanceTimersByTime(1000)
      expect(h.view.concealed.value).toBe(false)
      h.chrome.dispatchEvent(new MouseEvent('mouseleave'))
      vi.advanceTimersByTime(300)
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  // Over Home, the press on a website tab turned the view on and hid the tabs under the button, losing a drag.
  it('keeps the chrome while a press on a tab that turns the view on holds, and then goes as after a click', () => {
    const h = harness()
    h.chrome.classList.add('shell')
    h.field.setAttribute('role', 'tab')
    h.field.dataset.tabId = 'a'
    const pointer = (type: string) => h.field.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, isPrimary: true, button: 0 }))
    try {
      h.view.toggle()
      // Home is shown: the view waits for a website.
      h.available.value = false
      expect(h.view.active.value).toBe(false)
      pointer('pointerdown')
      h.available.value = true
      expect(h.view.concealed.value).toBe(false)
      vi.spyOn(document, 'hasFocus').mockReturnValue(false)
      window.dispatchEvent(new Event('blur'))
      vi.advanceTimersByTime(1000)
      expect(h.view.concealed.value).toBe(false)
      // The release lets the page have the window once the click is done, 400 ms on.
      pointer('pointerup')
      vi.advanceTimersByTime(300)
      expect(h.view.concealed.value).toBe(false)
      vi.advanceTimersByTime(200)
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  it('stays in view when it starts while you work in the chrome', () => {
    const h = harness()
    try {
      h.field.focus()
      h.view.toggle()
      expect(h.view.concealed.value).toBe(true)
      h.view.sync(h.chrome)
      expect(h.view.concealed.value).toBe(false)
      h.outside.focus()
      vi.advanceTimersByTime(260)
      expect(h.view.concealed.value).toBe(true)
      // Focus elsewhere when it starts: hidden at once.
      h.view.toggle()
      h.view.toggle()
      h.view.sync(h.chrome)
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  it('brings the chrome back while an agent needs you or something opened from it is open', () => {
    const h = harness()
    try {
      h.view.toggle()
      h.attention.value = true
      expect(h.view.concealed.value).toBe(false)
      h.attention.value = false
      expect(h.view.concealed.value).toBe(true)
      const menuOpen = ref(false)
      const cardOpen = ref(false)
      h.view.holdWhile(() => menuOpen.value)
      h.view.holdWhile(() => cardOpen.value)
      expect(h.view.concealed.value).toBe(true)
      cardOpen.value = true
      expect(h.view.concealed.value).toBe(false)
      cardOpen.value = false
      menuOpen.value = true
      expect(h.view.concealed.value).toBe(false)
      menuOpen.value = false
      expect(h.view.concealed.value).toBe(true)
      // A hold ends when released, or with the scope that made it.
      const release = h.view.holdWhile(() => true)
      expect(h.view.concealed.value).toBe(false)
      release()
      expect(h.view.concealed.value).toBe(true)
      const owner = effectScope()
      owner.run(() => h.view.holdWhile(() => true))
      expect(h.view.concealed.value).toBe(false)
      owner.stop()
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  it('gives the tab the whole screen once the window is in full screen, and the usual window back after it', () => {
    const h = harness()
    try {
      h.field.focus()
      h.view.toggleFullScreen()
      expect(h.fullScreen.setTabFullScreen.mock.calls).toEqual([[true]])
      expect(h.view.concealed.value).toBe(false)
      h.fullScreen.changed(true)
      // The field or button that asked for it does not keep the bars in view.
      h.view.sync(h.chrome)
      expect(h.view.concealed.value).toBe(true)
      expect(h.fullScreen.showToast.mock.calls).toEqual([['info', 'shell.fullPage.fullScreen', 'shell.fullPage.fullScreenHint F11']])
      h.view.toggleFullScreen()
      expect(h.fullScreen.setTabFullScreen).toHaveBeenLastCalledWith(false)
      h.fullScreen.changed(false)
      expect(h.view.active.value).toBe(false)
    } finally { h.dispose() }
  })

  it('shows the chrome in full screen while the pointer rests on the edge main reports', () => {
    const h = harness()
    try {
      h.fullScreen.changed(true)
      h.fullScreen.edge('top')
      vi.advanceTimersByTime(100)
      h.fullScreen.edge(null)
      vi.advanceTimersByTime(500)
      expect(h.view.concealed.value).toBe(true)
      h.fullScreen.edge('top')
      vi.advanceTimersByTime(180)
      expect(h.view.concealed.value).toBe(false)
      h.fullScreen.edge(null)
      vi.advanceTimersByTime(260)
      expect(h.view.concealed.value).toBe(true)
    } finally { h.dispose() }
  })

  it('keeps the window in full screen when the full-page keys bring the chrome back', () => {
    const h = harness()
    try {
      h.fullScreen.changed(true)
      h.view.toggle()
      expect(h.view.active.value).toBe(false)
      expect(h.fullScreen.setTabFullScreen).not.toHaveBeenCalled()
    } finally { h.dispose() }
  })

  it('does not enter full screen over Home, nor welcome it with a hint there', () => {
    const h = harness({ available: false })
    try {
      h.view.toggleFullScreen()
      expect(h.fullScreen.setTabFullScreen).not.toHaveBeenCalled()
      h.fullScreen.changed(true)
      expect(h.fullScreen.showToast).not.toHaveBeenCalled()
      expect(h.view.concealed.value).toBe(false)
    } finally { h.dispose() }
  })

  it('stops listening when its scope ends', () => {
    const removed = vi.spyOn(window, 'removeEventListener')
    const h = harness()
    h.dispose()
    expect(removed.mock.calls.map(([type]) => type)).toEqual(expect.arrayContaining(['blur', 'pointerdown', 'pointerup', 'dragstart']))
  })
})
