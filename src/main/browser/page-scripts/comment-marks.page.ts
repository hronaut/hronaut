/** One comment to mark: its number, and the element it was picked on. */
export interface PageCommentMark {
  number: number
  selector: string
  tag: string
}

interface CommentMarksState {
  host: HTMLElement
  stop: () => void
}

type CommentMarksWorld = typeof globalThis & { __hronautCommentMarks?: CommentMarksState }

/**
 * Runs in the comment marks' isolated world: puts each comment's number at the corner of its element, following it as
 * the page scrolls and changes, and replaces the marks drawn before. No marks take them off the page. An element that is
 * not there, is hidden or is of another kind gets none. Resolves how many comments it follows, once the page has
 * painted without marks when there are none.
 */
export async function commentMarksInPage(marks: PageCommentMark[], fill: string, ink: string, followMs: number): Promise<number> {
  const world = globalThis as CommentMarksWorld
  const drawnBefore = world.__hronautCommentMarks
  if (drawnBefore) drawnBefore.stop()
  world.__hronautCommentMarks = undefined
  if (!marks.length) {
    if (drawnBefore) {
      await new Promise((resolve) => {
        setTimeout(resolve, 100)
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      })
    }
    return 0
  }
  const host = document.createElement('div')
  host.setAttribute('data-hronaut-comment-marks', '')
  host.setAttribute('aria-hidden', 'true')
  // The host shares the page's DOM, so its own styles outrank the page's, even !important ones.
  const hostStyles = {
    all: 'initial', display: 'block', position: 'fixed', left: '0', top: '0', width: '0', height: '0',
    'z-index': '2147483646', 'pointer-events': 'none', contain: 'style'
  }
  for (const [property, value] of Object.entries(hostStyles)) host.style.setProperty(property, value, 'important')
  const root = host.attachShadow({ mode: 'closed' })
  const badges = marks.map((mark) => {
    const badge = document.createElement('span')
    badge.textContent = String(mark.number)
    Object.assign(badge.style, {
      position: 'absolute', display: 'none', minWidth: '20px', height: '20px', padding: '0 5px', boxSizing: 'border-box',
      borderRadius: '10px 10px 10px 2px', font: '600 12px/20px system-ui, sans-serif', textAlign: 'center',
      background: fill, color: ink, boxShadow: '0 0 0 1.5px #ffffff, 0 1px 4px rgba(0,0,0,.45)'
    })
    root.append(badge)
    return { mark, badge }
  })
  const place = (): void => {
    const taken: string[] = []
    for (const { mark, badge } of badges) {
      let element: Element | null = null
      try { element = document.querySelector(mark.selector) } catch { /* A selector this page cannot read marks nothing. */ }
      const box = element && element.tagName.toLowerCase() === mark.tag.toLowerCase() ? element.getBoundingClientRect() : undefined
      const shown = !!box && box.width > 0 && box.height > 0
        && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth
      badge.style.display = shown ? 'block' : 'none'
      if (!shown) continue
      let left = Math.round(Math.min(Math.max(box.left - 6, 2), innerWidth - 24))
      const top = Math.round(Math.max(box.top - 14, 2))
      // Comments on one element stand side by side.
      while (taken.includes(left + ' ' + top)) left += 24
      taken.push(left + ' ' + top)
      badge.style.left = left + 'px'
      badge.style.top = top + 'px'
    }
  }
  document.documentElement.append(host)
  place()
  addEventListener('scroll', place, { capture: true, passive: true })
  addEventListener('resize', place)
  // What moves an element without a scroll, such as a menu that opens above it, is followed a few times a second.
  const timer = setInterval(place, followMs)
  world.__hronautCommentMarks = {
    host,
    stop: () => {
      removeEventListener('scroll', place, { capture: true })
      removeEventListener('resize', place)
      clearInterval(timer)
      host.remove()
    }
  }
  return marks.length
}
