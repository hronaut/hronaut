import type { RenderedVisibility } from '../rendered-visibility.page.js'
import type { ClickListenerPlaces } from '../page-snapshots/click-listeners.page.js'
import type { SnapshotText, SnapshotTextOptions } from '../snapshot-text.page.js'

/** What one snapshot captures, as the page gets it. */
export interface SnapshotPageConfig {
  maxChars: number
  /** The one element a component capture is scoped to, or null for the whole page. */
  rootSelector: string | null
  /** The person's setting: the URL line shows the page's origin and path only, followed by `urlDetailNote`. */
  omitUrlDetail: boolean
  urlDetailNote: string
  /** Bounds numbering for one long-lived document. */
  refLimit: number
  formatVersion: number
  /**
   * What a search looks for, or null for a snapshot the agent reads. A search reads every heading and control, not only
   * the first ones, and lists past them the controls it matches, so that a match far down a long page has a ref too.
   */
  find: { query: string; caseSensitive: boolean } | null
  /** The elements that listen for a press, as the page's own world tells them, or null when unknown. */
  listeners: ClickListenerPlaces | null
  /** The refs an agent already has stay usable, as it did not ask for this capture. */
  keepRefs: boolean
}

type SnapshotScopeError = 'invalid-selector' | 'ambiguous-root' | 'missing-root' | 'unsupported-root' | 'hidden-root' | 'visibility-limit' | 'detached-root'

/** The capture as the page reports it, or why a component capture has none; main adds the capture's identity and context. */
export type SnapshotPageResult = { scopeError: SnapshotScopeError } | {
  scope?: { kind: 'component'; rootTag: string; outsideScopeOmitted: true }
  formatVersion: number
  text: string
  maxChars: number
  returnedChars: number
  truncated: boolean
  omitted: { headings: boolean; controls: boolean; bodyText: boolean; characters: boolean }
  targetNames: [string, string][]
  /** Where the page's text starts in `text`, or -1 when it shows none. */
  textAt: number
  frames: SnapshotFrame[]
}

/** A visible frame the page embeds, as main finds the document in it: its ref, its place in the page's frame list and its size. */
export interface SnapshotFrame {
  ref: string
  name: string
  /** The frame's place among the page's `count` frames, or -1 for one in a shadow root, which that list leaves out. */
  index: number
  count: number
  source: string
  frameName: string
}

type SnapshotPage = typeof globalThis & { __hronautSnapshotIdentity?: { next: number; refs: WeakMap<Element, string> } }

/**
 * Runs in the snapshot's isolated world: the page's URL, title, visible headings and controls, each control with a ref
 * the agent can act on, and the rendered text, within `maxChars`. Editor content and form field values are never read.
 * Controls inside open shadow roots get refs too, named by the text they show, and so do elements the page lets a
 * person press without marking them as controls. The headings and text of open shadow roots are read where a person sees
 * them. The text keeps its lines, with a table row on one. With a root
 * selector, only that one visible light-DOM component is captured.
 */
export function snapshotInPage(
  config: SnapshotPageConfig,
  createSnapshotText: (options: SnapshotTextOptions, maxChars: number) => SnapshotText,
  createRenderedVisibility: () => RenderedVisibility,
  urlWithoutDetail: (value: string) => string
): SnapshotPageResult {
  const { maxChars, rootSelector, find } = config
  const maxHeadings = find ? 5000 : 80
  // Past the first 500 controls a search lists those it matches, at most 500 of them.
  const maxControls = 500
  const maxVisits = find ? 1_000_000 : rootSelector === null ? 30_000 : 10_000
  const snapshotText = createSnapshotText({ keepLines: true, maxVisits }, maxChars)
  let root: Document | Element = document
  if (rootSelector !== null) {
    let matches
    try { matches = document.querySelectorAll(rootSelector) }
    catch { return { scopeError: 'invalid-selector' } }
    if (matches.length !== 1) return { scopeError: matches.length ? 'ambiguous-root' : 'missing-root' }
    root = matches[0]!
    if (root.matches('iframe,frame,input,textarea,select,[contenteditable]') || snapshotText.editingContext(root)) return { scopeError: 'unsupported-root' }
  }
  const select = (selector: string): Element[] => root === document ? [...document.querySelectorAll(selector)]
    : [...((root as Element).matches(selector) ? [root as Element] : []), ...root.querySelectorAll(selector)]
  const interactive = 'a,button,input,textarea,select,summary,[contenteditable]:not([contenteditable="false" i]),'
    + ['button', 'link', 'checkbox', 'radio', 'tab', 'switch', 'combobox', 'textbox', 'searchbox', 'slider', 'spinbutton', 'option', 'treeitem',
      'menuitem', 'menuitemcheckbox', 'menuitemradio'].map(role => `[role="${role}"]`).join(',')
  const safeUrl = (value: string): string => {
    try {
      const url = new URL(value, location.href)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return url.protocol + '//'
      url.username = ''
      url.password = ''
      url.hash = ''
      url.pathname = url.pathname.replace(/;(jsessionid)=[^;/]*/gi, ';$1=[REDACTED]')
      for (const key of [...url.searchParams.keys()]) {
        if (/(api[-_]?key|authorization|auth[-_]?token|cookie|credential|csrf|password|passwd|passwrd|passcode|passphrase|pwd|secret|session|token)/i.test(key)
          || /^(?:sig|signature|jwt|q-signature|x-[a-z0-9]+-signature|hdnt[sla]|tempauth|hm|hmac|md5|oh|key|access[-_]?key|subscription[-_]?key|auth|authkey|rlkey|resourcekey|sid|phpsessid)$/i.test(key)
          || /(?:^|[[_-])(?:pass|pw)\d?(?:[\][]|$)/i.test(key)) {
          url.searchParams.set(key, '[REDACTED]')
        }
      }
      return url.href
    } catch {
      return ''
    }
  }
  const visible = (element: Element): boolean => {
    // First, as measuring what a closed <details> holds has Chromium lay it out for every single element.
    if (typeof element.checkVisibility === 'function' && !element.checkVisibility()) return false
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0
  }
  if (root !== document) {
    const renderedVisibility = createRenderedVisibility()
    // Boxless component roots can have visible descendants. Keep explicit
    // hidden roots excluded and reject an incomplete bounded observation.
    if (getComputedStyle(root as Element).visibility !== 'visible') return { scopeError: 'hidden-root' }
    try { if (!renderedVisibility.visible(root)) return { scopeError: 'hidden-root' } }
    catch (error) { if (error === renderedVisibility.limit) return { scopeError: 'visibility-limit' }; throw error }
  }
  // One comparison identity per observed element for this document. Surviving
  // controls keep their ref across captures, so inserting or removing an
  // earlier control does not renumber later ones. The weak map lives in the
  // isolated snapshot world, outside page JavaScript; the DOM attribute is
  // only the published handle and is never read back as identity.
  const page = globalThis as SnapshotPage
  // A frame has no such world: there the page can see the map, which holds nothing but its own elements.
  const identity = page.__hronautSnapshotIdentity ?? { next: 0, refs: new WeakMap<Element, string>() }
  if (!page.__hronautSnapshotIdentity) Object.defineProperty(page, '__hronautSnapshotIdentity', { configurable: true, value: identity })
  if (identity.next > config.refLimit - 2 * maxControls) { identity.next = 0; identity.refs = new WeakMap() }
  // Open shadow roots, outermost first, at most 2,000; a ref is cleared in each and controls are read in the first 200.
  const shadowRoots: ShadowRoot[] = []
  for (let index = -1; index < shadowRoots.length && shadowRoots.length < 2000; index++) {
    const scope: Document | ShadowRoot = index < 0 ? document : shadowRoots[index]!
    for (const element of scope.querySelectorAll('*')) if (element.shadowRoot && shadowRoots.length < 2000) shadowRoots.push(element.shadowRoot)
  }
  // Chromium searches the whole document each time a field is asked for its labels, so they are gathered once.
  const labelsOf = new Map<Element, Element[]>()
  for (const scope of [document, ...shadowRoots]) {
    for (const element of scope.querySelectorAll('[data-hronaut-ref]')) {
      // A copy the page made of an element took its ref along, which names only the original.
      if (config.keepRefs && identity.refs.get(element) === element.getAttribute('data-hronaut-ref')) continue
      element.removeAttribute('data-hronaut-ref')
    }
    for (const label of scope.querySelectorAll('label')) {
      if (label.control) labelsOf.set(label.control, [...labelsOf.get(label.control) ?? [], label])
    }
  }
  const lines: string[] = []
  // The name of each control the agent was shown, for the shell's plain-words steps such as Clicking "Review order".
  // A form field is named only by its label, never by its value, its text or its options.
  const targetNames: [string, string][] = []
  // Label text is read node by node, at most 200 nodes per label and 5,000 per capture.
  let stepLabelVisits = 5000
  const stepLabelText = (node: Element): string => {
    let text = ''
    let visits = 200
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    while (text.length < 240 && --visits > 0 && --stepLabelVisits > 0 && walker.nextNode()) {
      if (walker.currentNode.nodeType !== Node.TEXT_NODE) continue
      const parent = walker.currentNode.parentElement
      if (!parent || parent.closest('input,textarea,select,option,script,style,[contenteditable]')) continue
      text += walker.currentNode.textContent + ' '
    }
    return text
  }
  const stepTargetName = (element: Element, label: string): string => {
    if (!element.matches('input,textarea,select,[contenteditable]')) return label
    if (element.matches('input[type="submit" i],input[type="button" i],input[type="reset" i]')) return (element as HTMLInputElement).value || label
    const aria = element.getAttribute('aria-label')
    if (aria && aria.trim()) return aria
    const labelledBy = String(element.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).slice(0, 5)
      .map((id) => (element.getRootNode() as Document | ShadowRoot).getElementById(id))
      .filter((labelElement): labelElement is HTMLElement => Boolean(labelElement)).map(stepLabelText).join(' ')
    if (labelledBy.trim()) return labelledBy
    const labels = (labelsOf.get(element) ?? []).slice(0, 2).map(stepLabelText).join(' ')
    if (labels.trim()) return labels
    return element.getAttribute('title') || element.getAttribute('placeholder') || ''
  }
  // What an agent needs to know before acting on a control and its tag and role leave out: the kind of an input that is
  // not typed into as text, and the states the page or the browser gives it. Never what a field holds.
  const controlState = (element: Element): string => {
    const is = (name: string): boolean => element.getAttribute(name) === 'true'
    const role = element.getAttribute('role')
    const type = !role && element.matches('input') ? String((element as HTMLInputElement).type) : ''
    const kind = type && !/^(?:text|search|email|tel|url|submit|button|reset|image|hidden)$/.test(type)
      ? ' type=' + type : ''
    const expanded = element.matches('details > summary')
      ? String((element.parentElement as HTMLDetailsElement).open) : element.getAttribute('aria-expanded')
    return kind + (element.closest('[inert]') ? ' inert' : '')
      + (element.matches(':disabled') ? ' disabled' : is('aria-disabled') ? ' aria-disabled' : '')
      + ((element as HTMLInputElement).checked || is('aria-checked') ? ' checked' : '')
      + (is('aria-pressed') ? ' pressed' : '') + (is('aria-selected') ? ' selected' : '')
      + (expanded === 'true' ? ' expanded' : expanded === 'false' ? ' collapsed' : '')
  }
  const omitted = { headings: false, controls: false, bodyText: false, characters: false }
  // The length of the lines joined, kept up as each is added.
  let shownChars = 0
  const add = (line: string): void => {
    const separator = lines.length ? 1 : 0
    if (shownChars + separator + line.length > maxChars) omitted.characters = true
    if (shownChars >= maxChars) return
    lines.push(line)
    shownChars += separator + line.length
  }
  if (rootSelector !== null) add('SCOPE: component; content outside the root is omitted, including global dialogs and navigation controls')
  add(config.omitUrlDetail ? 'URL: ' + urlWithoutDetail(location.href) + ' ' + config.urlDetailNote : 'URL: ' + safeUrl(location.href))
  add('TITLE: ' + document.title)
  // Controls, headings and text in open shadow roots, such as those of a web component wallet modal, are read in their
  // host's place. Closed roots stay unread, and so do the text and options of a form field in a shadow root.
  const readRoots = new Set(root === document ? shadowRoots.slice(0, 1000) : shadowRoots.slice(0, 200))
  if (root === document) snapshotText.readShadowRoots(readRoots)
  if (shadowRoots.length > readRoots.size) omitted.controls = omitted.bodyText = true
  // The elements found in a document or root, with those `inside` finds in each shadow root in the place of its host.
  const placed = (light: Element[], scope: Document | ShadowRoot, inside: (shadow: ShadowRoot) => Element[]): Element[] => {
    if (!readRoots.size) return light
    const hosts = (scope === document ? select('*') : [...scope.querySelectorAll('*')])
      .filter(element => element.shadowRoot && readRoots.has(element.shadowRoot))
    if (!hosts.length) return light
    const found = new Set(light)
    const ordered = [...new Set([...light, ...hosts])]
      .sort((left, right) => left === right ? 0 : left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
    return ordered.flatMap(element => [
      ...(found.has(element) ? [element] : []),
      ...(element.shadowRoot && readRoots.has(element.shadowRoot) ? inside(element.shadowRoot) : [])
    ])
  }
  // A component capture is of light DOM, whose headings and text alone it reads.
  const headingsIn = (selector: string, scope: Document | ShadowRoot = document): Element[] => {
    const light = scope === document ? select(selector) : [...scope.querySelectorAll(selector)]
    return root === document ? placed(light, scope, shadow => headingsIn(selector, shadow)) : light
  }
  const visibleHeadings = headingsIn('h1,h2,h3').filter(element => visible(element) && !snapshotText.editingContext(element))
  omitted.headings = visibleHeadings.length > maxHeadings
  const headings = visibleHeadings.slice(0, maxHeadings)
  for (const heading of headings) {
    const text = snapshotText.safeText(heading).replace(/\s+/g, ' ').trim()
    if (text.length > 300) omitted.headings = true
    if (text) add(heading.tagName.toLowerCase() + ': ' + text.slice(0, 300))
  }
  // Elements that show the pointer cursor from themselves on, have an onclick attribute or listen for a press, and are
  // not part of a control: a page that lets a row or an icon be pressed often marks it no other way.
  const clickables = new Set<Element>()
  // Those only a listener tells. The page may have changed since they were listed, and then their places mean nothing.
  const listening = new Set<Element>()
  if (config.listeners) {
    const places = new Set(config.listeners.places)
    let place = 0
    for (const scope of [document, ...shadowRoots]) {
      for (const element of scope.querySelectorAll('*')) if (places.has(place++)) listening.add(element)
    }
    if (place !== config.listeners.count) listening.clear()
  }
  // A listener on a wrapper often serves what is inside it, such as a list for its rows or an app's root for all of it.
  const wrapsWhatIsPressed = (element: Element): boolean => {
    if (element.querySelector(interactive)) return true
    const { width, height } = element.getBoundingClientRect()
    return width * height > innerWidth * innerHeight / 2
  }
  let clickableVisits = find ? 200_000 : 20_000
  const pressedAs = (element: Element): boolean => {
    if (element.closest(interactive)) return true
    const host = element.getRootNode()
    if (host instanceof ShadowRoot && host.host.closest(interactive)) return true
    const field = element.closest('label')?.control
    return Boolean(field && visible(field))
  }
  const withClickables = (controls: Element[], elements: Element[]): Element[] => {
    const known = new Set(controls)
    const pointing = new Set<Element>()
    const onlyListening = new Set<Element>()
    const found = elements.filter(element => {
      if (known.has(element)) return true
      if (element.localName === 'html' || element.localName === 'body') return false
      if (--clickableVisits < 0) { omitted.controls = true; return false }
      if (!(element instanceof HTMLElement) && element.localName !== 'svg') return false
      if (typeof element.checkVisibility === 'function' && !element.checkVisibility()) return false
      const style = getComputedStyle(element)
      const points = style.cursor === 'pointer' && style.pointerEvents !== 'none'
      if (points) pointing.add(element)
      const marked = (points && !(element.parentElement && pointing.has(element.parentElement))) || element.hasAttribute('onclick')
      if (!marked && !(listening.has(element) && !wrapsWhatIsPressed(element))) return false
      // A wrapper around many controls is not itself what a person presses.
      if (pressedAs(element) || element.querySelectorAll(interactive).length > 10) return false
      clickables.add(element)
      if (!marked) onlyListening.add(element)
      return true
    })
    if (!onlyListening.size) return found
    for (const element of found) {
      for (let around = element.parentElement; around; around = around.parentElement) {
        if (onlyListening.delete(around)) clickables.delete(around)
      }
    }
    return found.filter(element => known.has(element) || clickables.has(element))
  }
  const shadowControls = (scope: ShadowRoot): Element[] =>
    controlsIn(withClickables([...scope.querySelectorAll(interactive)], [...scope.querySelectorAll('*')]), scope)
  const controlsIn = (light: Element[], scope: Document | ShadowRoot): Element[] => placed(light, scope, shadowControls)
  // A control in a shadow root is often named by text a slot shows, which its own text leaves out.
  const shownText = (element: Element): string => {
    let text = ''
    let visits = 200
    const walk = (node: Node): void => {
      if (--visits < 0 || text.length > 300) return
      if (node.nodeType === Node.TEXT_NODE) { text += node.textContent + ' '; return }
      if (!(node instanceof Element) || node.matches('input,textarea,select,script,style,[contenteditable]')) return
      if (getComputedStyle(node).display === 'none') return
      const children = node instanceof HTMLSlotElement ? node.assignedNodes({ flatten: true })
        : node.shadowRoot ? [...node.shadowRoot.childNodes] : [...node.childNodes]
      for (const child of children) walk(child)
    }
    walk(element)
    return text
  }
  // What tells a control without a name apart: a name something inside it has, else the words its markup gives it.
  const innerName = (element: Element): string => {
    for (const inner of [...element.querySelectorAll('[aria-label],[alt],[title],svg>title')].slice(0, 20)) {
      const name = inner.localName === 'title' ? inner.textContent
        : inner.getAttribute('aria-label') || inner.getAttribute('alt') || inner.getAttribute('title')
      if (name?.trim() && !snapshotText.editingContext(inner)) return name
    }
    return ''
  }
  const markupHint = (element: Element): string => {
    const parts = [element, ...[...element.querySelectorAll('*')].slice(0, 20)]
    const words = (value: string | null | undefined): string => value && value.length <= 80 && /[a-z]{3}/i.test(value) ? value : ''
    for (const part of parts) {
      const icon = /(?:^|[\s_-])(?:icon|fa|lucide|bi|mdi|ti|ri|codicon|octicon)[-_]+([a-z][\w-]{2,40})/i.exec(part.getAttribute('class') ?? '')
      const hint = words(part.getAttribute('data-testid')) || words(part.getAttribute('data-icon'))
        || (part.localName === 'use' ? words((part as SVGUseElement).href.baseVal.split('#')[1]) : '')
        || words(icon?.[1])
      if (hint) return hint
    }
    return words(element.getAttribute('name')) || words(element.id)
  }
  const visibleElements = controlsIn(withClickables(select(interactive), select('*')), document)
    .filter(element => visible(element) && !snapshotText.editingContext(element.parentElement))
  if (!find) omitted.controls ||= visibleElements.length > maxControls
  const foundIn = (text: string): boolean => find !== null && (find.caseSensitive ? text.includes(find.query)
    : text.toLowerCase().includes(find.query.toLowerCase()))
  let furtherMatches = 0
  for (const [index, element] of (find ? visibleElements : visibleElements.slice(0, maxControls)).entries()) {
    const role = element.getAttribute('role') || (clickables.has(element) ? 'clickable' : element.tagName.toLowerCase())
    // In a shadow root, a form field is named only by its label, never by its text or options, as a component capture.
    const inShadow = element.getRootNode() instanceof ShadowRoot
    // Elsewhere a field's <label> names it, and a list keeps its choices after the name.
    const named = element.matches('input,textarea,select') ? stepTargetName(element, '') : ''
    const choices = !inShadow && named && element.matches('select') ? snapshotText.safeText(element) : ''
    const label = element.getAttribute('aria-label') || (choices ? named.trim() + ': ' + choices : named)
      || element.getAttribute('title') || element.getAttribute('placeholder')
      || (inShadow && element.matches('input,textarea,select') ? '' : snapshotText.safeText(element) || (inShadow ? shownText(element) : ''))
    const isField = element.matches('input,textarea,select,[contenteditable]')
    const name = (String(label).trim() || (isField ? '' : innerName(element))).replace(/\s+/g, ' ').trim()
    const hint = name ? '' : markupHint(element).replace(/\s+/g, ' ').trim()
    const href = element instanceof HTMLAnchorElement ? ' href=' + JSON.stringify(safeUrl(element.href)) : ''
    const line = role + ' ' + JSON.stringify(name.slice(0, 300)) + (hint ? ' hint=' + JSON.stringify(hint) : '') + href
      + controlState(element)
    if (index >= maxControls) {
      if (!foundIn(line)) continue
      if (++furtherMatches > maxControls) { omitted.controls = true; break }
    }
    if (name.length > 300) omitted.controls = true
    let ref = identity.refs.get(element)
    if (!ref) { ref = 'e' + (++identity.next); identity.refs.set(element, ref) }
    element.setAttribute('data-hronaut-ref', ref)
    const shown = lines.length
    add('[' + ref + '] ' + line)
    if (lines.length > shown) {
      const stepName = String(stepTargetName(element, String(label).trim() ? label : name) || '').replace(/\s+/g, ' ').trim().slice(0, 120)
      if (stepName) targetNames.push([ref, stepName])
    }
  }
  // The frames a person sees, each with a ref as a control has, so that main can name what is in it.
  const frames: SnapshotFrame[] = []
  const embedded = [...select('iframe,frame'), ...[...readRoots].filter(() => root === document).flatMap(scope => [...scope.querySelectorAll('iframe')])]
  for (const element of embedded.slice(0, 200) as HTMLIFrameElement[]) {
    const rect = element.getBoundingClientRect()
    if (!visible(element) || rect.width < 10 || rect.height < 10 || snapshotText.editingContext(element)) continue
    const style = getComputedStyle(element)
    if (Number(style.opacity) === 0) continue
    let ref = identity.refs.get(element)
    if (!ref) { ref = 'e' + (++identity.next); identity.refs.set(element, ref) }
    element.setAttribute('data-hronaut-ref', ref)
    let index = -1
    for (let place = 0; place < window.length && index < 0; place++) if (window[place] === element.contentWindow) index = place
    frames.push({ ref, index, count: window.length, source: element.src, frameName: element.name,
      name: (element.getAttribute('aria-label') || element.title || element.name).replace(/\s+/g, ' ').trim().slice(0, 120) })
  }
  // The text as lines: a table row is one, its cells apart, and a heading is marked where it stands. A preformatted text
  // may hold tabs of its own.
  const textLines = (raw: string): string[] => {
    const rows = raw.includes('\t') && !(root as Element).querySelector('pre') ? raw.replace(/\n*\t\n*/g, '\t') : raw
    return rows.split('\n').map(line => line.split('\t').map(cell => cell.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ')).filter(Boolean)
  }
  const shownLines = textLines(snapshotText.safeText(root === document ? document.body : root as Element))
  const titles = headingsIn('h1,h2,h3,h4,h5,h6').slice(0, 500).filter(element => visible(element) && !snapshotText.editingContext(element))
    .map(element => ({ mark: '#'.repeat(Number(element.tagName[1])) + ' ', line: textLines(snapshotText.safeText(element))[0] ?? '' }))
    .filter(title => title.line)
  for (let line = 0, next = 0; line < shownLines.length && next < titles.length; line++) {
    // A heading whose line the text shows differently is passed over once a later one is met.
    const ahead = titles.slice(next, next + 5).findIndex(title => title.line === shownLines[line])
    if (ahead < 0) continue
    shownLines[line] = titles[next + ahead]!.mark + shownLines[line]!
    next += ahead + 1
  }
  // Lines after the first are set in, so that no text can pass for a control of the snapshot.
  const bodyText = shownLines.join('\n  ')
  const textStart = shownChars + (lines.length ? 1 : 0)
  const linesBefore = lines.length
  omitted.bodyText = bodyText.length > Math.max(0, maxChars - shownChars - (lines.length ? 1 : 0) - 6)
  if (bodyText) add('TEXT: ' + bodyText.slice(0, Math.max(0, maxChars - shownChars)))
  const textAt = lines.length > linesBefore ? textStart : -1
  if (snapshotText.limited()) omitted.characters = true
  const text = lines.join('\n').slice(0, maxChars)
  if (root !== document && !(root as Element).isConnected) return { scopeError: 'detached-root' }
  return { ...(rootSelector === null ? {} : { scope: { kind: 'component', rootTag: (root as Element).localName, outsideScopeOmitted: true } }), formatVersion: config.formatVersion, text, maxChars,
    returnedChars: text.length, truncated: Object.values(omitted).some(Boolean), omitted, targetNames, textAt, frames }
}
