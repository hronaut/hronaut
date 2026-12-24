import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import type { HronautShellApi } from '../../../shared/types.js'
import type { useAppToastController } from './useAppToastController.js'
import { useTabRailInteractionController } from '../features/tabs/useTabRailInteractionController.js'

// A click on the page takes focus from the shell when the button goes down. The chrome stays this long after,
// so the page does not move between the press and the release.
const CLICK_SETTLE_DELAY = 400

export interface FullPageViewOptions {
  /** A website is in view in the main window, so there is a page to give the window to. */
  available: Readonly<Ref<boolean>>
  /** An agent needs the person, so the chrome comes back to show who and why. */
  attention: Readonly<Ref<boolean>>
  /** The main window's full screen, which a panel in its own window has no part in. */
  fullScreen?: {
    api: Pick<HronautShellApi, 'windowChrome' | 'setTabFullScreen' | 'onTabFullScreenChanged' | 'onFullScreenEdge'>
    translate: (key: string, parameters?: Record<string, unknown>) => string
    showToast: ReturnType<typeof useAppToastController>['show']
  }
}

/**
 * The full-page view hides the tabs, the rail and the toolbar so the page fills the window. They come back
 * while the pointer rests at the window's top edge (or its left edge with the rail), while they hold keyboard
 * focus, while something opened from them is open, and while an agent needs the person. It lasts for this
 * launch only. Full screen for the tab is the same view with the window in full screen, where the page has the
 * whole screen, its edges included, so main says when the pointer rests on one.
 */
export function useFullPageView(options: FullPageViewOptions) {
  const enabled = ref(false)
  /** The window is in full screen for the page in view. */
  const fullScreen = ref(false)
  const active = computed(() => (enabled.value || fullScreen.value) && options.available.value)
  // A click on the page hides shown chrome only once the click is done.
  const settling = ref(false)
  let settleTimer: number | undefined
  function settle(wasRevealed: boolean): void {
    if (!wasRevealed || !active.value) return
    window.clearTimeout(settleTimer)
    settling.value = true
    settleTimer = window.setTimeout(() => { settleTimer = undefined; settling.value = false }, CLICK_SETTLE_DELAY)
  }
  function stopSettling(): void {
    window.clearTimeout(settleTimer)
    settleTimer = undefined
    settling.value = false
  }
  // The rail's own reveal timing: shown after a short hover, kept while focused, pointer-held or dragging,
  // and hidden again when the window loses focus, as when the person clicks the page.
  const edge = useTabRailInteractionController({ enabled: active, onNativeBlur: settle })
  watch(active, (on) => { if (!on) stopSettling() }, { flush: 'sync' })
  onScopeDispose(stopSettling)
  const holds = shallowRef<ReadonlyArray<() => boolean>>([])
  const concealed = computed(() => active.value && !edge.revealed.value && !settling.value && !options.attention.value
    && !holds.value.some((held) => held()))

  /** Keeps the chrome in view while the source is true, such as a menu or card anchored to it. Returns a function that ends the hold. */
  function holdWhile(source: () => boolean): () => void {
    holds.value = [...holds.value, source]
    const release = (): void => { holds.value = holds.value.filter((held) => held !== source) }
    // A hold registered from a component's setup ends with that component.
    if (getCurrentScope()) onScopeDispose(release)
    return release
  }

  /** Turns the view on over a website, or off anywhere. Returns whether it changed. */
  function toggle(): boolean {
    if (enabled.value || fullScreen.value) {
      // In full screen the window stays there, with its tabs and toolbar.
      enabled.value = fullScreen.value = false
      return true
    }
    if (!options.available.value) return false
    enabled.value = true
    return true
  }

  /** Gives the page in view the whole screen, or takes the window out of full screen. */
  function toggleFullScreen(): void {
    if (fullScreen.value || options.available.value) options.fullScreen?.api.setTabFullScreen(!fullScreen.value)
  }

  if (options.fullScreen) {
    const { api, translate, showToast } = options.fullScreen
    onScopeDispose(api.onTabFullScreenChanged((on) => {
      const entered = on && !fullScreen.value
      fullScreen.value = on
      // The full-page view ends with full screen, which the person left to have the usual window back.
      if (!on) enabled.value = false
      if (entered && active.value) {
        // The button that asked for it, under the pointer and in focus, does not keep the bars in view.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        edge.conceal()
        const key = api.windowChrome.platform === 'darwin' ? 'Control+Command+F' : 'F11'
        showToast('info', translate('shell.fullPage.fullScreen'), translate('shell.fullPage.fullScreenHint', { key }))
      }
    }))
    onScopeDispose(api.onFullScreenEdge((at) => {
      // The edge stands in for the hidden bars, so the pointer there counts as on them.
      if (at) edge.reveal(new MouseEvent('mouseover'))
      else edge.conceal(new MouseEvent('mouseleave'))
    }))
  }

  return {
    enabled,
    active,
    concealed,
    fullScreen,
    toggleFullScreen,
    reveal: edge.reveal,
    conceal: edge.conceal,
    focusOut: edge.focusOut,
    sync: edge.sync,
    holdWhile,
    toggle
  }
}

export type FullPageView = ReturnType<typeof useFullPageView>
