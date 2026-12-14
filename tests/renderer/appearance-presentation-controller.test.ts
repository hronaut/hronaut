import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_RENDERER_SETTINGS } from '../../src/renderer/src/stores/settings.js'
import type { AppSettings } from '../../src/shared/types.js'

const foley = vi.hoisted(() => ({ play: vi.fn(), set: vi.fn() }))
vi.mock('@foleyjs/core', () => foley)

import { useAppearancePresentationController } from '../../src/renderer/src/composables/useAppearancePresentationController.js'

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

beforeEach(() => {
  Object.defineProperty(window, 'localStorage', { configurable: true, value: memoryStorage() })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  foley.play.mockReset()
  foley.set.mockReset()
  if (localStorageDescriptor) Object.defineProperty(window, 'localStorage', localStorageDescriptor)
  else Reflect.deleteProperty(window, 'localStorage')
  document.documentElement.removeAttribute('data-theme')
  document.documentElement.removeAttribute('data-theme-preference')
  document.documentElement.removeAttribute('data-window-material')
  document.documentElement.style.colorScheme = ''
})

describe('useAppearancePresentationController', () => {
  it('resolves persisted tab position without reserving a rail in detached panels', () => {
    const settings = ref({ ...DEFAULT_RENDERER_SETTINGS, tabPosition: 'left' as const })
    const systemTheme = ref<'light' | 'dark'>('light')
    const mainScope = effectScope()
    const main = mainScope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: false }))!
    const detachedScope = effectScope()
    const detached = detachedScope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: true }))!

    expect(main.tabOrientation.value).toBe('vertical')
    expect(main.tabRailWidth.value).toBe(280)
    expect(detached.tabOrientation.value).toBe('horizontal')
    expect(detached.tabRailWidth.value).toBe(0)
    mainScope.stop()
    detachedScope.stop()
  })

  it('lets the window\'s material through behind the rail only in the main window, while main shows one', async () => {
    const settings = ref({ ...DEFAULT_RENDERER_SETTINGS, tabPosition: 'left' as const })
    const systemTheme = ref<'light' | 'dark'>('light')
    const windowMaterial = ref<'vibrancy' | 'mica' | null>('vibrancy')
    const detachedScope = effectScope()
    detachedScope.run(() => useAppearancePresentationController({ settings, systemTheme, windowMaterial, detachedWindow: true }))
    expect(document.documentElement.dataset.windowMaterial).toBeUndefined()
    detachedScope.stop()

    const scope = effectScope()
    scope.run(() => useAppearancePresentationController({ settings, systemTheme, windowMaterial, detachedWindow: false }))
    expect(document.documentElement.dataset.windowMaterial).toBe('vibrancy')
    windowMaterial.value = 'mica'
    await nextTick()
    expect(document.documentElement.dataset.windowMaterial).toBe('mica')
    windowMaterial.value = null
    await nextTick()
    expect(document.documentElement.dataset.windowMaterial).toBeUndefined()
    scope.stop()
  })

  it('collapses a pinned vertical rail at narrow widths so the complete toolbar still fits', () => {
    const settings = ref({ ...DEFAULT_RENDERER_SETTINGS, tabPosition: 'left' as const })
    const systemTheme = ref<'light' | 'dark'>('light')
    const scope = effectScope()
    const controller = scope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: false }))!

    controller.updateViewportWidth(760)
    expect(controller.compactVerticalTabRail.value).toBe(true)
    expect(controller.verticalTabRailCollapsed.value).toBe(true)
    expect(controller.tabRailWidth.value).toBe(56)

    controller.setVerticalTabRailRevealed(true)
    expect(controller.verticalTabRailCollapsed.value).toBe(false)
    expect(controller.tabRailWidth.value).toBe(280)
    controller.setVerticalTabRailRevealed(false)
    expect(controller.tabRailWidth.value).toBe(56)

    controller.updateViewportWidth(1_000)
    expect(controller.compactVerticalTabRail.value).toBe(false)
    expect(controller.verticalTabRailCollapsed.value).toBe(false)
    expect(controller.tabRailWidth.value).toBe(280)
    scope.stop()
  })

  it('persists an unpinned vertical rail and temporarily expands it for interaction', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    // Reduced motion folds the rail at once, so its width can be read right after each change.
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    window.localStorage.setItem('hronaut:vertical-tab-rail-pinned', 'false')
    const settings = ref({ ...DEFAULT_RENDERER_SETTINGS, tabPosition: 'left' as const })
    const systemTheme = ref<'light' | 'dark'>('light')
    const scope = effectScope()
    const controller = scope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: false }))!

    expect(controller.verticalTabRailPinned.value).toBe(false)
    expect(controller.tabRailWidth.value).toBe(56)

    controller.setVerticalTabRailRevealed(true)
    expect(controller.tabRailWidth.value).toBe(280)
    controller.setVerticalTabRailRevealed(false)
    expect(controller.tabRailWidth.value).toBe(56)

    const rail = document.createElement('div')
    const firstControl = document.createElement('button')
    const secondControl = document.createElement('button')
    const outsideControl = document.createElement('button')
    rail.append(firstControl, secondControl)
    document.body.append(rail, outsideControl)
    rail.addEventListener('focusout', controller.handleVerticalTabRailFocusOut)
    rail.addEventListener('mouseleave', controller.concealVerticalTabRail)
    const documentFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    controller.revealVerticalTabRail()
    firstControl.focus()
    secondControl.focus()
    rail.dispatchEvent(new MouseEvent('mouseleave'))
    expect(controller.tabRailWidth.value).toBe(280)
    outsideControl.focus()
    vi.advanceTimersByTime(300)
    expect(controller.tabRailWidth.value).toBe(56)
    controller.revealVerticalTabRail()
    window.dispatchEvent(new Event('blur'))
    expect(controller.tabRailWidth.value).toBe(56)
    documentFocus.mockRestore()
    outsideControl.blur()
    rail.remove()
    outsideControl.remove()

    controller.toggleVerticalTabRailPinned()
    expect(controller.verticalTabRailPinned.value).toBe(true)
    expect(controller.tabRailWidth.value).toBe(280)
    expect(window.localStorage.getItem('hronaut:vertical-tab-rail-pinned')).toBe('true')
    scope.stop()
  })

  it('finishes a pending collapse immediately when a native page takes window focus', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const settings = ref({ ...DEFAULT_RENDERER_SETTINGS, tabPosition: 'left' as const })
    const systemTheme = ref<'light' | 'dark'>('light')
    const scope = effectScope()
    try {
      const controller = scope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: false }))!
      controller.updateViewportWidth(1200)
      controller.revealVerticalTabRail()
      controller.toggleVerticalTabRailPinned()
      controller.concealVerticalTabRail()
      expect(controller.verticalTabRailCollapsing.value).toBe(true)
      window.dispatchEvent(new Event('blur'))
      expect(controller.verticalTabRailCollapsing.value).toBe(false)
      expect(controller.tabRailWidth.value).toBe(56)
    } finally { scope.stop(); vi.unstubAllGlobals() }
  })

  it.each(['release', 'cancel', 'native-blur', 'new-reveal', 'new-gesture', 'dispose'] as const)(
    'keeps a shell pointer gesture stable through focusout and handles %s', (completion) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const scope = effectScope()
      const shell = document.createElement('header')
      shell.className = 'shell'
      const rail = document.createElement('div')
      const home = document.createElement('button')
      const action = document.createElement('button')
      rail.append(home)
      shell.append(rail, action)
      document.body.append(shell)
      try {
        const controller = scope.run(() => useAppearancePresentationController({
          settings: ref({ ...DEFAULT_RENDERER_SETTINGS, tabPosition: 'left' as const }),
          systemTheme: ref('light'), detachedWindow: false
        }))!
        controller.updateViewportWidth(760)
        controller.revealVerticalTabRail()
        rail.addEventListener('focusout', controller.handleVerticalTabRailFocusOut)
        home.focus()
        action.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, isPrimary: true, button: 0 }))
        action.focus()
        expect(controller.tabRailWidth.value).toBe(280)
        const clickWidths: number[] = []
        action.addEventListener('click', () => clickWidths.push(controller.tabRailWidth.value))

        if (completion === 'cancel') {
          action.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 }))
          vi.advanceTimersByTime(300)
          expect(controller.tabRailWidth.value).toBe(56)
        } else if (completion === 'native-blur') {
          window.dispatchEvent(new Event('blur'))
          expect(controller.tabRailWidth.value).toBe(56)
          action.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }))
        } else {
          action.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }))
          action.click()
          expect(clickWidths).toEqual([280])
          if (completion === 'new-gesture') {
            action.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 2, isPrimary: true, button: 0 }))
            vi.runAllTimers()
            expect(controller.tabRailWidth.value).toBe(280)
            action.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2 }))
            action.click()
            expect(clickWidths).toEqual([280, 280])
          }
          if (completion === 'new-reveal') controller.revealVerticalTabRail()
          if (completion === 'dispose') scope.stop()
        }
        vi.runAllTimers()
        expect(controller.tabRailWidth.value).toBe(
          completion === 'new-reveal' || completion === 'dispose' ? 280 : 56
        )
        if (completion === 'dispose') {
          window.dispatchEvent(new Event('blur'))
          expect(controller.tabRailWidth.value).toBe(280)
        }
      } finally {
        scope.stop()
        action.blur()
        shell.remove()
        vi.useRealTimers()
      }
    }
  )

  it('applies system theme and plays the selected attention cue', () => {
    const settings = ref({ ...DEFAULT_RENDERER_SETTINGS, theme: 'system' as const, attentionSoundCue: 'chime' as const })
    const systemTheme = ref<'light' | 'dark'>('dark')
    const scope = effectScope()
    const controller = scope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: false }))!

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.dataset.themePreference).toBe('system')
    expect(foley.set).toHaveBeenCalledWith({ muted: false })
    controller.playAttentionSound()
    expect(foley.play).toHaveBeenCalledWith('chime', { volume: 0.65 })
    scope.stop()
  })

  it('uses a light color scheme for sepia and a dark scheme for cinematic themes', async () => {
    const settings = ref<AppSettings>({ ...DEFAULT_RENDERER_SETTINGS, theme: 'sepia' })
    const systemTheme = ref<'light' | 'dark'>('dark')
    const scope = effectScope()
    scope.run(() => useAppearancePresentationController({ settings, systemTheme, detachedWindow: false }))

    expect(document.documentElement.dataset.theme).toBe('sepia')
    expect(document.documentElement.style.colorScheme).toBe('light')

    settings.value = { ...settings.value, theme: 'matrix' }
    await nextTick()
    expect(document.documentElement.dataset.theme).toBe('matrix')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    scope.stop()
  })
})
