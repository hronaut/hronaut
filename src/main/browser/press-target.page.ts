/** What covers an element, named so that an agent can act on it: its tag, id, role and accessible name, bounded. */
export type CoveringElement = { coveredBy: string }

export type CoveringElementOf = (element: Element) => CoveringElement | null
export type PressElement = (element: HTMLElement) => boolean

/**
 * Runs in the page: what lies over the element so that a person could not press it, or null. The element is pressable
 * when any of its center and the centers of its boxes and quarters is hit on it, on what it holds, on one of its labels
 * or on an element around it. An element a person cannot see at all, such as a visually hidden checkbox, has nothing to
 * press, so nothing covers it.
 */
export function coveringElementInPage(element: Element): CoveringElement | null {
  if (typeof document.elementFromPoint !== 'function') return null
  const rect = element.getBoundingClientRect()
  if (rect.width <= 1 || rect.height <= 1) return null
  const style = getComputedStyle(element)
  if (style.pointerEvents === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return null
  // The path a press takes from a node: the slot it is shown in, a shadow root's host, or its parent.
  const pathHolds = (from: Node, target: Node): boolean => {
    let current: Node | null = from
    for (let depth = 0; current && depth < 10_000; depth++) {
      if (current === target) return true
      const slot: Node | null = current instanceof Element ? current.assignedSlot : null
      const parent: Node | null = slot ?? current.parentNode
      current = parent instanceof ShadowRoot ? parent.host : parent
    }
    return false
  }
  const hitAt = (x: number, y: number): Element | null => {
    let current = document.elementFromPoint(x, y)
    for (let depth = 0; current?.shadowRoot && depth < 64; depth++) {
      const inner = current.shadowRoot.elementFromPoint(x, y)
      if (!inner || inner === current) break
      current = inner
    }
    return current
  }
  const labels = 'labels' in element ? [...(element as HTMLInputElement).labels ?? []] : []
  const boxes = [...element.getClientRects()].slice(0, 4)
  const points = [
    [rect.left + rect.width / 2, rect.top + rect.height / 2],
    ...boxes.map(box => [box.left + box.width / 2, box.top + box.height / 2]),
    ...[0.25, 0.75].flatMap(x => [0.25, 0.75].map(y => [rect.left + rect.width * x, rect.top + rect.height * y]))
  ] as [number, number][]
  let covering: Element | null = null
  for (const [x, y] of points) {
    const hit = hitAt(x, y)
    if (!hit) continue
    if (pathHolds(hit, element) || pathHolds(element, hit) || labels.some(label => pathHolds(hit, label))) return null
    covering ??= hit
  }
  if (!covering) return null
  const name = covering.getAttribute('aria-label')
  const role = covering.getAttribute('role')
  return { coveredBy: covering.tagName.toLowerCase().slice(0, 40)
    + (covering.id ? '#' + covering.id.slice(0, 80) : '')
    + (role ? ` role=${role.slice(0, 40)}` : '')
    + (name ? ` "${name.slice(0, 80)}"` : '') }
}

/**
 * Runs in the page: presses the element as a mouse does, down to its click: the pointer arrives, goes down and comes up,
 * so a menu that opens on pointerdown or mousedown opens. The element gets the focus on the way down unless the page
 * keeps it. A page that cancels pointerdown gets no mouse events for the press, as from a real pointer. An element the
 * press replaced is not clicked in place of the one now there. False means that the press disabled the element, which was
 * then not clicked.
 */
export function pressElementInPage(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect()
  const at = (buttons: number) => ({
    bubbles: true, cancelable: true, composed: true, view: element.ownerDocument.defaultView, button: 0, buttons,
    clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2
  })
  // The mouse pointer's id is 1 and always active, so a page can capture it.
  const pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 }
  const enter = { bubbles: false, cancelable: false }
  element.dispatchEvent(new PointerEvent('pointerover', { ...at(0), ...pointer }))
  element.dispatchEvent(new PointerEvent('pointerenter', { ...at(0), ...pointer, ...enter }))
  element.dispatchEvent(new MouseEvent('mouseover', at(0)))
  element.dispatchEvent(new MouseEvent('mouseenter', { ...at(0), ...enter }))
  element.dispatchEvent(new PointerEvent('pointermove', { ...at(0), ...pointer, button: -1 }))
  element.dispatchEvent(new MouseEvent('mousemove', at(0)))
  const mouse = element.dispatchEvent(new PointerEvent('pointerdown', { ...at(1), ...pointer, pressure: 0.5 }))
  if (!mouse || element.dispatchEvent(new MouseEvent('mousedown', { ...at(1), detail: 1 }))) element.focus({ preventScroll: true })
  element.dispatchEvent(new PointerEvent('pointerup', { ...at(0), ...pointer }))
  if (mouse) element.dispatchEvent(new MouseEvent('mouseup', { ...at(0), detail: 1 }))
  if (element.matches(':disabled')) return false
  // An SVG icon has no click() of its own.
  if (typeof element.click === 'function') element.click()
  else (element as Element).dispatchEvent(new MouseEvent('click', { ...at(0), detail: 1 }))
  return true
}
