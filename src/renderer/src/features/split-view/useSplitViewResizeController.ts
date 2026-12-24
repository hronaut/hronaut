import { computed, onScopeDispose, shallowRef } from 'vue'
import { normalizeSplitViewRatio, type SplitDividerGeometry, type SplitDividerSession, type HronautSplitDividerApi } from '../../../../shared/split-view.js'

interface Gesture {
  pointerId: number
  handle: HTMLElement
  /** Whether the person had moved the keyboard to the divider before pressing it, so it stays there after the drag. */
  keepsKeyboard: boolean
  initial: SplitDividerGeometry
  coordinate: number
  latestCoordinate: number
  afterGesture: Gesture | null
  ratio: number
  pending: number | null
  session: SplitDividerSession | null
  running: boolean
  ended: boolean
  commit: boolean
  completed: Promise<SplitDividerGeometry | null>
  resolveCompleted: (geometry: SplitDividerGeometry | null) => void
}

function sameLayout(first: SplitDividerGeometry, second: SplitDividerGeometry): boolean {
  return first.scale === second.scale && first.gap === second.gap &&
    first.orientation === second.orientation && first.firstTabId === second.firstTabId && first.secondTabId === second.secondTabId &&
    first.area.x === second.area.x && first.area.y === second.area.y && first.area.width === second.area.width && first.area.height === second.area.height
}

function sameStructure(first: SplitDividerGeometry, second: SplitDividerGeometry): boolean {
  return first.revision === second.revision && sameLayout(first, second)
}

interface KeyboardResize {
  afterGesture: Gesture | null
  layout: SplitDividerGeometry
  target: number
  pending: boolean
  /** Asked for with a double-click, which gives the keyboard back to the page and so takes it from the window. */
  doubleClick: boolean
}

/** How far, in CSS pixels, the pointer may move during a press that still counts as a click. */
const CLICK_SLOP = 3

/** returnKeyboard gives the keyboard to the page in view. */
export function useSplitViewResizeController(
  api?: HronautSplitDividerApi, returnKeyboard?: () => void, windowFocused?: () => Promise<boolean>
) {
  const geometry = shallowRef<SplitDividerGeometry | null>(null)
  const gesture = shallowRef<Gesture | null>(null)
  let disposed = false
  let notification = 0
  let keyboard: KeyboardResize | null = null
  let settling: Gesture | null = null
  /** Whether the last press on the divider dragged it. */
  let dragged = false
  function cancelKeyboard(): void { keyboard = null }
  // Keys still queued when the window loses the keyboard are dropped; a double-click's reset is not a key held down.
  function cancelKeysOnBlur(): void { if (!keyboard?.doubleClick) cancelKeyboard() }
  window.addEventListener('blur', cancelKeysOnBlur)

  function accept(next: SplitDividerGeometry | null): void {
    if (!disposed && next && geometry.value && sameStructure(geometry.value, next)) geometry.value = next
  }
  function detach(current: Gesture): void {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', pointerCancel)
    window.removeEventListener('keydown', escape, true)
    window.removeEventListener('blur', cancel)
    current.handle.removeEventListener('lostpointercapture', cancel)
    if (current.handle.hasPointerCapture(current.pointerId)) current.handle.releasePointerCapture(current.pointerId)
  }
  // Pressing the divider takes the keyboard from the page, which its arrow keys, Home, End and Enter then resized the
  // split with. As in Chrome, the page has the keyboard again once the drag or click ends, unless the person had moved
  // the keyboard to the divider before pressing it, or has moved it on since; and not once the window has lost the
  // keyboard, as to another app, or the divider is gone.
  function giveKeyboardBack(handle: HTMLElement, keepsKeyboard: boolean): void {
    if (keepsKeyboard || document.activeElement !== handle) return
    const windowHasKeyboard = document.hasFocus()
    handle.blur()
    if (windowHasKeyboard && !disposed) returnKeyboard?.()
  }
  let releaseTimer: ReturnType<typeof setTimeout> | undefined
  /**
   * The divider lets the keyboard go once a page of Hronaut's window has taken it, as the page clicked. A press on the
   * divider focuses the window first, which gave the divider the keyboard back, and the divider then kept it after the
   * drag. Another app taking the keyboard leaves it with the divider, for when the person comes back, as in Chrome.
   */
  function releaseKeyboard(event: FocusEvent): void {
    const handle = event.currentTarget as HTMLElement
    const stillAway = () => !disposed && document.activeElement === handle && !document.hasFocus()
    clearTimeout(releaseTimer)
    releaseTimer = setTimeout(() => {
      releaseTimer = undefined
      if (!stillAway()) return
      void (windowFocused?.() ?? Promise.resolve(true)).then((focused) => { if (focused && stillAway()) handle.blur() }).catch(() => {})
    }, 0)
  }
  async function pump(current: Gesture): Promise<void> {
    if (!api || !current.session || current.running) return
    current.running = true
    let finishing = false
    try {
      while (!current.ended && current.pending !== null) {
        const ratio = current.pending
        current.pending = null
        const next = await api.update(current.session.token, ratio)
        if (!next) { end(current, false); break }
        if (!current.ended) accept(next)
      }
      if (current.ended) {
        finishing = true
        const next = await api.finish(current.session.token, current.commit, current.commit ? current.ratio : undefined)
        accept(next)
        current.resolveCompleted(next)
      }
    } catch {
      if (!finishing) {
        end(current, false)
        const next = await api.finish(current.session.token, false).catch(() => null)
        current.resolveCompleted(next)
      } else current.resolveCompleted(null)
    } finally { current.running = false }
  }
  function end(current: Gesture, commit: boolean): void {
    if (current.ended) return
    current.ended = true
    current.commit = commit
    current.pending = null
    if (gesture.value === current) {
      gesture.value = null
      settling = current
      void current.completed.then(() => { if (settling === current) settling = null })
      detach(current)
      giveKeyboardBack(current.handle, current.keepsKeyboard)
    }
    void pump(current)
  }
  function cancel(): void { if (gesture.value) end(gesture.value, false) }
  function position(event: PointerEvent, current: Gesture): number {
    return current.initial.orientation === 'vertical' ? event.clientX : event.clientY
  }
  function move(event: PointerEvent): void {
    const current = gesture.value
    if (!current || current.pointerId !== event.pointerId) return
    const span = (current.initial.orientation === 'vertical' ? current.initial.area.width : current.initial.area.height) - current.initial.gap
    if (span <= 0) return
    current.latestCoordinate = position(event, current)
    if (Math.abs(current.latestCoordinate - current.coordinate) > CLICK_SLOP) dragged = true
    current.ratio = normalizeSplitViewRatio(current.initial.ratio + (current.latestCoordinate - current.coordinate) / span)
    current.pending = current.ratio
    void pump(current)
  }
  function up(event: PointerEvent): void {
    const current = gesture.value
    if (!current || current.pointerId !== event.pointerId) return
    move(event)
    end(current, true)
  }
  function pointerCancel(event: PointerEvent): void { if (gesture.value?.pointerId === event.pointerId) cancel() }
  function escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopImmediatePropagation()
    cancel()
  }
  function startResize(event: PointerEvent): void {
    const initial = geometry.value
    if (!api || disposed || !initial || gesture.value || event.button !== 0) return
    cancelKeyboard()
    const handle = event.currentTarget as HTMLElement
    const keepsKeyboard = document.activeElement === handle
    event.preventDefault()
    handle.focus({ preventScroll: true })
    try { handle.setPointerCapture(event.pointerId) } catch {
      giveKeyboardBack(handle, keepsKeyboard)
      return
    }
    let resolveCompleted!: Gesture['resolveCompleted']
    const completed = new Promise<SplitDividerGeometry | null>(resolve => { resolveCompleted = resolve })
    const current: Gesture = { completed, resolveCompleted, pointerId: event.pointerId, handle, keepsKeyboard, initial, afterGesture: settling, latestCoordinate: initial.orientation === 'vertical' ? event.clientX : event.clientY, coordinate: initial.orientation === 'vertical' ? event.clientX : event.clientY, ratio: initial.ratio, pending: null, session: null, running: false, ended: false, commit: false }
    gesture.value = current
    dragged = false
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', pointerCancel)
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    handle.addEventListener('lostpointercapture', cancel)
    void beginGesture(current)
  }
  function rebase(current: Gesture, authoritative: SplitDividerGeometry): void {
    current.initial = authoritative
    const span = (authoritative.orientation === 'vertical' ? authoritative.area.width : authoritative.area.height) - authoritative.gap
    current.ratio = normalizeSplitViewRatio(authoritative.ratio + (span > 0 ? (current.latestCoordinate - current.coordinate) / span : 0))
    if (current.pending !== null) current.pending = current.ratio
  }
  async function beginGesture(current: Gesture): Promise<void> {
    if (!api) return
    try {
      if (current.afterGesture) {
        const previous = await current.afterGesture.completed
        const observed = geometry.value
        if (disposed || !previous || !observed || !sameLayout(current.initial, previous)
          || !sameLayout(observed, previous)
          || (observed.revision !== current.initial.revision && observed.revision !== previous.revision)) {
          end(current, false)
          current.resolveCompleted(null)
          return
        }
        current.afterGesture = null
        // Retain pointer movement made while waiting, rebased on the ratio
        // actually committed by the preceding drag rather than its last preview.
        rebase(current, previous)
        geometry.value = previous
        if (current.ended && !current.commit) { current.resolveCompleted(previous); return }
      }
      const session = await api.begin(current.initial.revision)
      current.session = session
      if (!session) { end(current, false); current.resolveCompleted(null); return }
      const observed = geometry.value
      if (!observed || !sameStructure(observed, session.geometry) || !sameLayout(current.initial, session.geometry)) end(current, false)
      else rebase(current, session.geometry)
      void pump(current)
    } catch { end(current, false); current.resolveCompleted(null) }
  }

  async function pumpKeyboard(current: KeyboardResize): Promise<void> {
    if (!api) return
    try {
      // A double-click or key can follow pointer-up before its IPC commit reply.
      // Wait for that gesture's authoritative revision instead of sending stale intent.
      if (current.afterGesture) {
        const next = await current.afterGesture.completed
        const observed = geometry.value
        if (disposed || keyboard !== current || gesture.value || !next || !observed
          || !sameLayout(current.layout, next) || !sameLayout(observed, next)
          || (observed.revision !== current.layout.revision && observed.revision !== next.revision)) return
        geometry.value = next
      }
      while (!disposed && keyboard === current && current.pending) {
        const before = geometry.value
        if (!before || !sameLayout(before, current.layout)) break
        current.pending = false
        const next = await api.setRatio(before.revision, current.target)
        if (disposed || keyboard !== current || !next || next.revision < before.revision || !sameLayout(next, current.layout)) break
        // The main process publishes each commit before its response. Accept that
        // revision, but never replay queued keys over a newer external change.
        const observed = geometry.value
        if (!observed || !sameLayout(observed, next) || (observed.revision !== before.revision && observed.revision !== next.revision)) break
        geometry.value = next
      }
    } catch { /* A stale or failed request discards queued intent. */ }
    finally { if (keyboard === current) keyboard = null }
  }
  function setRatio(ratio: number, doubleClick = false): void {
    const current = geometry.value
    if (!api || disposed || !current || gesture.value) return
    if (keyboard) {
      keyboard.target = normalizeSplitViewRatio(ratio)
      keyboard.pending = true
      keyboard.doubleClick = doubleClick
      return
    }
    keyboard = { afterGesture: settling, layout: current, target: normalizeSplitViewRatio(ratio), pending: true, doubleClick }
    void pumpKeyboard(keyboard)
  }
  // Two drags in quick succession from the same spot also end in a double-click, which undid the second one.
  function resetSize(): void { if (!dragged) setRatio(0.5, true) }
  function resizeWithKeyboard(event: KeyboardEvent): void {
    const current = geometry.value
    if (!current) return
    // With Alt, Ctrl or Cmd these keys are the browser's, such as Alt+Home for Home and Alt+Left for Back.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const keys = current.orientation === 'vertical' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
    const direction = event.key === keys[0] ? -1 : event.key === keys[1] ? 1 : 0
    if (!direction && !['Home', 'End', 'Enter'].includes(event.key)) return
    event.preventDefault()
    setRatio(event.key === 'Home' ? 0.25 : event.key === 'End' ? 0.75 : event.key === 'Enter' ? 0.5 : (keyboard?.target ?? current.ratio) + direction * (event.shiftKey ? 0.05 : 0.01))
  }
  const unsubscribe = api?.onChanged(next => {
    notification++
    if (disposed) return
    if (keyboard && (!next || !sameLayout(keyboard.layout, next))) cancelKeyboard()
    const active = gesture.value
    if (active && (!next || !(active.afterGesture ? sameLayout(active.initial, next) : sameStructure(active.initial, next)))) cancel()
    geometry.value = next
  })
  const initialNotification = notification
  void api?.get().then(next => { if (!disposed && notification === initialNotification) geometry.value = next }).catch(() => {})
  function dispose(): void {
    disposed = true; cancel(); cancelKeyboard(); clearTimeout(releaseTimer); window.removeEventListener('blur', cancelKeysOnBlur); unsubscribe?.()
  }
  onScopeDispose(dispose)
  return {
    geometry, resizing: computed(() => gesture.value !== null), startResize, resizeWithKeyboard, resetSize, releaseKeyboard, dispose
  }
}
