/** How a capture reads text: form fields as editors too, `textContent` where `innerText` is empty, whitespace collapsed. */
export interface SnapshotTextOptions {
  excludeFormControls?: boolean
  textContentFallback?: boolean
  collapseWhitespace?: boolean
  /** Whether text read node by node, around an editor, has its blocks and table cells apart, as rendered text has. */
  keepLines?: boolean
  /** How many elements one capture reads, 10,000 unless given. */
  maxVisits?: number
}

/** One capture's text collection, sharing one visit budget and the notes of what it left out. */
export interface SnapshotText {
  editingContext: (element: Element | null | undefined) => boolean
  safeText: (element: Element | null | undefined, depth?: number, filtered?: boolean) => string
  reset: () => void
  excluded: () => boolean
  limited: () => boolean
  /** Has the text go through these open shadow roots, each shown in place of what its host holds, and their slots. */
  readShadowRoots: (roots: Iterable<ShadowRoot>) => void
}

/**
 * Runs in the page: browser-side text collection for one capture, at most `maxChars` characters per filtered subtree.
 * Editor content is left out and noted as excluded, and a walk past its bounds is noted as limited. Never clear or
 * clone editors into the live page.
 */
export function snapshotTextInPage(options: SnapshotTextOptions, maxChars: number): SnapshotText {
  const editorSelector = '[contenteditable=""],[contenteditable="true" i],[contenteditable="plaintext-only" i]' + (options.excludeFormControls ? ',input,textarea,select' : '')
  const editingContext = (element: Element | null | undefined): boolean => Boolean(element && ((element as HTMLElement).isContentEditable || element.closest(editorSelector)))
  let editorCache = new WeakMap<Element, boolean>()
  let excluded = false
  let limited = false
  let visits = options.maxVisits ?? 10000
  const reset = (): void => {
    editorCache = new WeakMap()
    excluded = false
    limited = false
    visits = options.maxVisits ?? 10000
  }
  // The elements that show more than they hold themselves, which Chromium's own rendered text leaves out: the hosts
  // of the shadow roots read, the slots in them and all around these.
  const composed = new WeakSet<Node>()
  const shadowRoots = new WeakSet<ShadowRoot>()
  const readShadowRoots = (roots: Iterable<ShadowRoot>): void => {
    const mark = (from: Node): void => {
      for (let node: Node | null = from; node && !composed.has(node); node = node instanceof ShadowRoot ? node.host : node.parentNode) composed.add(node)
    }
    for (const root of roots) {
      shadowRoots.add(root)
      mark(root.host)
      for (const slot of root.querySelectorAll('slot')) mark(slot)
    }
  }
  const shownNodes = (element: Element): Iterable<Node> => {
    if (element.shadowRoot && shadowRoots.has(element.shadowRoot)) return element.shadowRoot.childNodes
    const assigned = element instanceof HTMLSlotElement && composed.has(element) ? element.assignedNodes({ flatten: true }) : []
    return assigned.length ? assigned : element.childNodes
  }
  const renderedText = (element: Element): string => (element as HTMLElement).innerText || (options.textContentFallback ? element.textContent || '' : '')
  const safeText = (element: Element | null | undefined, depth = 0, filtered = false): string => {
    if (!element) return ''
    if (editingContext(element)) { excluded = true; return '' }
    if (--visits < 0 || depth > 100) { limited = true; return '' }
    let hasEditor = editorCache.get(element)
    if (hasEditor === undefined) {
      hasEditor = Boolean(element.querySelector(editorSelector))
      editorCache.set(element, hasEditor)
    }
    if (hasEditor) excluded = true
    const inPieces = hasEditor || composed.has(element)
    // Preserve Chromium's existing rendered-text behavior for ordinary subtrees.
    if (!inPieces && !filtered) return renderedText(element)
    const style = getComputedStyle(element)
    if (style.display === 'none') return ''
    const visibleText = style.visibility !== 'hidden' && style.visibility !== 'collapse'
    if (!inPieces && visibleText && style.display !== 'contents') return renderedText(element)
    const parts: string[] = []
    let length = 0
    for (const child of shownNodes(element)) {
      if (--visits < 0) { limited = true; break }
      if (element instanceof HTMLDetailsElement && !element.open && child !== element.querySelector(':scope > summary')) continue
      let text = ''
      if (child.nodeType === 3 && visibleText) {
        text = child.textContent || ''
        if (options.keepLines && !/^(?:pre|break-spaces)/.test(style.whiteSpace)) text = text.replace(/\s+/g, ' ')
        // As a person sees it, and as Chromium's own rendered text has it.
        if (style.textTransform === 'uppercase') text = text.toUpperCase()
        else if (style.textTransform === 'lowercase') text = text.toLowerCase()
        else if (style.textTransform === 'capitalize') text = text.replace(/(^|\s)\S/g, start => start.toUpperCase())
      }
      else if (child.nodeType === 1) {
        const childElement = child as Element
        const childStyle = getComputedStyle(childElement)
        if (childStyle.display === 'none') continue
        if (childStyle.display !== 'contents' && typeof childElement.checkVisibility === 'function' && !childElement.checkVisibility()) continue
        // A form field in a shadow root is named by its label only, never by its text or options.
        const unread = editingContext(childElement)
          || (childElement.matches('textarea,select') && childElement.getRootNode() instanceof ShadowRoot)
        text = unread ? ' ' : safeText(childElement, depth + 1, true)
        if (childElement.localName === 'br' || /^(block|flow-root|flex|grid|list-item|table)/.test(childStyle.display)) {
          text = !options.keepLines ? ' ' + text + ' ' : childStyle.display === 'table-cell' ? text + '\t' : '\n' + text + '\n'
        }
      }
      if (options.collapseWhitespace) text = text.replace(/\s+/g, ' ')
      const remaining = maxChars + 1 - length
      parts.push(text.slice(0, remaining))
      length += Math.min(text.length, remaining)
      if (text.length > remaining) { limited = true; break }
    }
    return parts.join('')
  }
  return { editingContext, safeText, reset, excluded: () => excluded, limited: () => limited, readShadowRoots }
}
