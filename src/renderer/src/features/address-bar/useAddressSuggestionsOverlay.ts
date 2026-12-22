import type { Ref } from 'vue'
import {
  ADDRESS_SUGGESTION_TITLE_MAX_LENGTH,
  ADDRESS_SUGGESTION_URL_MAX_LENGTH,
  type AddressSuggestion,
  type AddressSuggestionOverlayRequest,
  type AddressSuggestionOverlayTheme,
  type AddressSuggestionSelection
} from '../../../../shared/address-suggestions.js'
import type { SupportedLocale } from '../../../../shared/locale.js'

/**
 * The toolbar's address field fills the free space (styles/shell/toolbar.css). The take-over prompt takes room from it
 * only while it stays at least this wide, and its suggestions are never narrower than this.
 */
export const ADDRESS_FIELD_COMFORT_WIDTH = 520

export interface AddressOverlayApi {
  show(request: AddressSuggestionOverlayRequest): void
  hide(): void
  returnFocus(): void
  onSelected(listener: (selection: AddressSuggestionSelection) => void): () => void
  onDismissed(listener: (sessionId: number) => void): () => void
}

interface AddressSuggestionsOverlayOptions {
  overlay?: AddressOverlayApi
  form: Readonly<Ref<HTMLFormElement | null>>
  visible(): boolean
  suggestions(): readonly AddressSuggestion[]
  selectedIndex(): number
  switchFocused(): boolean
  activeTabId(): string | undefined
  theme(): AddressSuggestionOverlayTheme
  locale(): SupportedLocale
}

let nextOverlaySessionId = 0

// The suggestions view shows at most so much of an address or title. An open tab's address can be longer, as a data:
// page's or one kept in the fragment is; the field keeps the whole one to open.
function forSuggestionsView(suggestion: AddressSuggestion): AddressSuggestion {
  if (suggestion.url.length <= ADDRESS_SUGGESTION_URL_MAX_LENGTH && suggestion.title.length <= ADDRESS_SUGGESTION_TITLE_MAX_LENGTH) {
    return suggestion
  }
  return {
    ...suggestion,
    url: suggestion.url.slice(0, ADDRESS_SUGGESTION_URL_MAX_LENGTH),
    title: suggestion.title.slice(0, ADDRESS_SUGGESTION_TITLE_MAX_LENGTH)
  }
}

/**
 * The view main draws under the address field with its suggestions: where it goes, what it shows, and which of the
 * shown suggestions a pick there means, which belongs to the tab they were shown for and to the time they were open.
 */
export function useAddressSuggestionsOverlay(options: AddressSuggestionsOverlayOptions) {
  const { overlay, form } = options
  let presented: AddressSuggestion[] = []
  let ownerTabId: string | undefined
  let shown = false
  let sessionId = 0

  function discard(): void {
    presented = []
    ownerTabId = undefined
  }

  /** Forgets what an earlier opening showed, so a late pick or dismissal of it does nothing. */
  function startSession(): void {
    sessionId = ++nextOverlaySessionId
    discard()
    overlay?.hide()
  }

  function sync(): void {
    if (!overlay) return
    if (!options.visible() || !form.value) {
      // The rows change with each page that loads, and each hide is a message to main: hide only what was shown.
      if (shown) overlay.hide()
      shown = false
      return
    }
    const formBounds = form.value.getBoundingClientRect()
    const viewportMargin = 12
    const availableWidth = Math.max(1, window.innerWidth - viewportMargin * 2)
    // As wide as the address field, and never narrower than its comfortable width, so a field squeezed by a narrow
    // window still gets readable suggestions.
    const width = Math.min(availableWidth, Math.max(formBounds.width + 2, Math.min(ADDRESS_FIELD_COMFORT_WIDTH + 2, availableWidth)))
    const x = Math.max(viewportMargin, Math.min(formBounds.left - 1, window.innerWidth - width - viewportMargin))
    const y = Math.ceil(formBounds.bottom + 7)
    const maxHeight = Math.max(1, Math.min(440, window.innerHeight - y - viewportMargin))
    presented = options.suggestions().map((suggestion) => ({ ...suggestion }))
    ownerTabId = options.activeTabId()
    overlay.show({
      sessionId,
      bounds: { x, y, width, maxHeight },
      suggestions: presented.map(forSuggestionsView),
      selectedIndex: options.selectedIndex(),
      ...(options.switchFocused() ? { selectedAction: 'switch-tab' as const } : {}),
      theme: options.theme(),
      locale: options.locale()
    })
    shown = true
  }

  return {
    startSession,
    discard,
    sync,
    isCurrentSession: (candidate: number): boolean => candidate === sessionId,
    /** The shown suggestion, unless another tab is shown than the one it was offered for. */
    presentedForActiveTab(suggestionId: string): AddressSuggestion | undefined {
      const activeTabId = options.activeTabId()
      if (!activeTabId || activeTabId !== ownerTabId) return undefined
      return presented.find((candidate) => candidate.id === suggestionId)
    }
  }
}
