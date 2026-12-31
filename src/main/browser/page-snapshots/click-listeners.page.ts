/** Which of the page's elements listen for a press: their places among all `count` elements, in the order a snapshot walks them. */
export interface ClickListenerPlaces { count: number; places: number[] }

type ListenersOf = (target: Element) => Record<string, unknown>

/**
 * Runs in the page's own world, where Chromium's console helper `getEventListeners` sees the listeners the page added
 * and its `onclick` properties; from an isolated world it shows none. An element is told by its place, since worlds
 * share no objects: the document's elements first, then those of each open shadow root.
 */
export function clickListenerPlacesInPage(listenersOf: ListenersOf | undefined, maxElements: number, maxPlaces: number): ClickListenerPlaces | null {
  if (!listenersOf) return null
  const places: number[] = []
  const shadowRoots: ShadowRoot[] = []
  let count = 0
  for (let index = -1; index < shadowRoots.length; index++) {
    const scope: Document | ShadowRoot = index < 0 ? document : shadowRoots[index]!
    for (const element of scope.querySelectorAll('*')) {
      if (element.shadowRoot && shadowRoots.length < 2000) shadowRoots.push(element.shadowRoot)
      const place = count++
      if (place >= maxElements || places.length >= maxPlaces) continue
      const listeners = listenersOf(element)
      if (listeners.click || listeners.mousedown || listeners.pointerdown) places.push(place)
    }
  }
  return { count, places }
}
