export type AddressSuggestionKind = 'bookmark' | 'history' | 'tab'
export type AddressSuggestionScope = 'all' | 'bookmarks' | 'history' | 'tabs'

export interface AddressSuggestion {
  id: string
  kind: AddressSuggestionKind
  title: string
  url: string
  visitCount?: number
  /**
   * The open tab that shows this page, which Switch to this tab goes to, as in Chrome: a bookmark or visit open in
   * another tab, or the tab itself for an open tab found with @tabs.
   */
  openTabId?: string
}

interface SuggestionBookmark {
  id: string
  title: string
  url: string
}

interface SuggestionHistoryEntry {
  id: string
  title: string
  url: string
  visitCount: number
  /** When the page was last visited (ISO); without it the visit counts as one from now. */
  visitedAt?: string
}

interface SuggestionTab {
  id: string
  title: string
  url: string
}

export interface AddressSuggestionInput {
  query: string
  bookmarks: SuggestionBookmark[]
  history: SuggestionHistoryEntry[]
  /** The open tabs other than the one shown, in the tab strip's order. */
  tabs?: SuggestionTab[]
  limit?: number
  /** The time the visits are ranked at (ms). */
  now?: number
}

export interface AddressSuggestionOverlayBounds {
  x: number
  y: number
  width: number
  maxHeight: number
}

export type AddressSuggestionOverlayTheme = Exclude<import('./types.js').ThemeName, 'system'>

export interface AddressSuggestionOverlayState {
  sessionId: number
  suggestions: AddressSuggestion[]
  selectedIndex: number
  /** Tab in the address field went on from the highlighted row to its Switch to this tab button. */
  selectedAction?: 'switch-tab'
  theme: AddressSuggestionOverlayTheme
  locale: import('./locale.js').SupportedLocale
}

export interface AddressSuggestionOverlayRequest extends AddressSuggestionOverlayState {
  bounds: AddressSuggestionOverlayBounds
}

export interface AddressSuggestionSelection {
  sessionId: number
  suggestionId: string
  /** A middle-click on the row opens it in a new tab behind the current one, as in Chrome. */
  disposition?: 'new-background-tab'
  /** A click on the row's Switch to this tab button. */
  action?: 'switch-tab'
}

/** The address field's suggestions, which main draws over the page; main takes these only from the main window's shell. */
export interface HronautAddressOverlayApi {
  show(request: AddressSuggestionOverlayRequest): void
  hide(): void
  /** Gives the keyboard back to the address field after a middle-click on a suggestion took it. */
  returnFocus(): void
  onSelected(listener: (selection: AddressSuggestionSelection) => void): () => void
  onDismissed(listener: (sessionId: number) => void): () => void
}

/** The longest address and title a row of the suggestions view takes; a longer one is shortened for the view. */
export const ADDRESS_SUGGESTION_URL_MAX_LENGTH = 32_768
export const ADDRESS_SUGGESTION_TITLE_MAX_LENGTH = 4_096

function parseQuery(rawQuery: string): { scope: AddressSuggestionScope; terms: string[] } {
  const query = rawQuery.trim()
  const match = query.match(/^@(bookmarks|history|tabs)(?:\s+|$)/i)
  const scope = (match?.[1]?.toLowerCase() ?? 'all') as AddressSuggestionScope
  const content = match ? query.slice(match[0].length) : query
  return {
    scope,
    terms: content.toLowerCase().split(/\s+/).filter(Boolean)
  }
}

function canonicalUrl(url: string, kind: AddressSuggestionKind): string {
  try {
    const parsed = new URL(url)
    // Visits represent pages; saved bookmarks can target distinct page sections.
    if (kind === 'history' && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) parsed.hash = ''
    return parsed.href
  } catch {
    return url
  }
}

function matches(title: string, url: string, terms: string[]): boolean {
  if (!terms.length) return true
  const searchable = `${title} ${url}`.toLowerCase()
  return terms.every((term) => searchable.includes(term))
}

/** Whether the address's website starts with the text, with or without `www.`; read as text, as thousands are for a key. */
function startsWithHost(url: string, term: string): boolean {
  const scheme = url.indexOf('://')
  if (scheme < 0) return false
  const host = url.startsWith('www.', scheme + 3) ? scheme + 7 : scheme + 3
  return !term.includes('/') && url.toLowerCase().startsWith(term.replace(/^www\./, ''), host)
}

/** The source a query limits the suggestions to, such as @tabs for the open tabs. */
export function addressSuggestionScope(query: string): AddressSuggestionScope {
  return parseQuery(query).scope
}

/** The id of the history entry a history suggestion shows; none for a bookmark or an open tab. */
export function historySuggestionEntryId(suggestion: AddressSuggestion): string | undefined {
  return suggestion.kind === 'history' ? suggestion.id.slice('history:'.length) : undefined
}

/** Whether a bookmark or visit row has a Switch to this tab button; an open tab's own row switches to it. */
export function hasSwitchToTabButton(suggestion: AddressSuggestion | undefined): suggestion is AddressSuggestion & { openTabId: string } {
  return suggestion !== undefined && suggestion.kind !== 'tab' && suggestion.openTabId !== undefined
}

/** How long it takes a page's visits to count for half as much. */
const VISIT_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1_000

/**
 * The visits in the order the person is likely to want them: the pages visited often come first, and each two weeks
 * since the last visit halves what the visits count, so a page used daily last month gives way to this week's. Pages
 * that count the same stay as they were, the last visited first.
 */
function mostUsedFirst(history: readonly SuggestionHistoryEntry[], now: number): SuggestionHistoryEntry[] {
  return history
    .map((entry) => {
      const age = entry.visitedAt === undefined ? 0 : Math.max(0, now - Date.parse(entry.visitedAt))
      return { entry, use: entry.visitCount * 0.5 ** (age / VISIT_HALF_LIFE_MS) }
    })
    .sort((left, right) => right.use - left.use)
    .map(({ entry }) => entry)
}

export function buildLocalAddressSuggestions(input: AddressSuggestionInput): AddressSuggestion[] {
  const { scope, terms } = parseQuery(input.query)
  const limit = Math.max(1, Math.min(20, Math.trunc(input.limit ?? 8)))
  const suggestions: AddressSuggestion[] = []
  const seen = new Set<string>()

  // The first other tab that shows each page, by the address a bookmark or a visit is matched with.
  const tabs = input.tabs ?? []
  const openTabs = (kind: 'bookmark' | 'history'): Map<string, string> => {
    const byUrl = new Map<string, string>()
    for (const tab of tabs) {
      const key = canonicalUrl(tab.url, kind)
      if (!byUrl.has(key)) byUrl.set(key, tab.id)
    }
    return byUrl
  }
  const openTabsByUrl = { bookmark: openTabs('bookmark'), history: openTabs('history') }

  // Open tabs, found only with @tabs, are ranked as visits are.
  const hostFirst = <Page extends { url: string }>(pages: Page[]): Page[] => {
    const term = terms.length === 1 ? terms[0]! : undefined
    if (term === undefined) return pages
    const matching = pages.map((page) => startsWithHost(page.url, term))
    return [...pages.filter((_page, index) => matching[index]), ...pages.filter((_page, index) => !matching[index])]
  }
  // Ranks every match before the limit, and reads the addresses of only those that are listed.
  const addPages = <Page extends { title: string; url: string }>(
    pages: readonly Page[],
    suggestion: (page: Page) => AddressSuggestion,
    rank?: (found: Page[]) => Page[]
  ): void => {
    const found = pages.filter((page) => matches(page.title, page.url, terms))
    for (const page of hostFirst(rank ? rank(found) : found)) {
      if (suggestions.length >= limit) return
      const row = suggestion(page)
      // Each open tab is a row of its own; a bookmark or a visit is one row for each page.
      const key = row.kind === 'tab' ? row.id : canonicalUrl(row.url, row.kind)
      if (seen.has(key)) continue
      seen.add(key)
      const openTabId = row.kind === 'tab' ? undefined : openTabsByUrl[row.kind].get(key)
      suggestions.push(openTabId ? { ...row, openTabId } : row)
    }
  }

  // Visited pages are the primary address-bar suggestions, including while typing, and saved bookmarks fill the
  // remaining slots without repeating a page. Within each, the websites whose address starts with the typed text lead.
  if (scope === 'all' || scope === 'history') {
    // @history alone lists the visits as the history does, the last first.
    const rank = scope === 'history' && !terms.length ? undefined : (found: SuggestionHistoryEntry[]) => mostUsedFirst(found, input.now ?? Date.now())
    addPages(input.history, ({ id, title, url, visitCount }) => ({ id: `history:${id}`, kind: 'history', title, url, visitCount }), rank)
  }
  if (scope === 'all' || scope === 'bookmarks') {
    addPages(input.bookmarks, ({ id, title, url }) => ({ id: `bookmark:${id}`, kind: 'bookmark', title, url }))
  }
  // As Chrome's @tabs, the open tabs, each of which the row switches to.
  if (scope === 'tabs') addPages(tabs, ({ id, title, url }) => ({ id: `tab:${id}`, kind: 'tab', title, url, openTabId: id }))
  return suggestions
}
