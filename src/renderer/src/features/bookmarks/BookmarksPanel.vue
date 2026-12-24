<script setup lang="ts">
import UiButton from "../../ui/UiButton.vue"
import { computed, nextTick, onBeforeUnmount, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ignoreHeldEnter } from '../../held-enter.js'
import IconBackground from '~icons/material-symbols/tab-unselected-rounded'
import IconCopy from '~icons/material-symbols/content-copy-outline-rounded'
import IconCheck from '~icons/material-symbols/check-rounded'
import IconClose from '~icons/material-symbols/close-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconEdit from '~icons/material-symbols/edit-rounded'
import IconLink from '~icons/material-symbols/link-rounded'
import IconSearch from '~icons/material-symbols/search-rounded'
import IconStarOutline from '~icons/material-symbols/star-outline-rounded'
import type { BookmarkImportResult, BrowserBookmark, HronautBookmarkCollectionsApi, PanelDock } from '../../../../shared/types.js'
import type { SiteIconIndex } from '../../../../shared/site-icons.js'
import { useGrowingList } from '../../composables/useGrowingList.js'
import { useBookmarksPanelController } from './useBookmarksPanelController.js'
import { isImeCompositionEvent } from '../../keyboard-composition.js'
import { asMiddleClick, openClickTab } from '../../open-click.js'
import BookmarkCollectionsToolbar from './BookmarkCollectionsToolbar.vue'
import BookmarksFileActions from './BookmarksFileActions.vue'
import BookmarksOpenAll from './BookmarksOpenAll.vue'
import { useBookmarkCollectionsController } from './useBookmarkCollectionsController.js'
import { useBookmarksOpenAll } from './useBookmarksOpenAll.js'
import PanelDockPicker from '../panels/PanelDockPicker.vue'
import { vTooltip } from '../../ui/tooltip.js'
import SiteIcon from '../../components/SiteIcon.vue'

const props = defineProps<{
  collectionsApi?: HronautBookmarkCollectionsApi
  activeUrl: string | null
  activeTitle: string
  currentBookmark?: BrowserBookmark
  listBookmarks: () => Promise<BrowserBookmark[]>
  /** Saves a page; a new bookmark goes into the collection named, if it is still there. */
  addBookmark: (url: string, title: string, collectionId?: string) => Promise<BrowserBookmark[]>
  renameBookmark: (id: string, title: string) => Promise<BrowserBookmark[]>
  updateBookmarkDestination: (id: string, url: string) => Promise<BrowserBookmark[]>
  removeBookmark: (id: string) => Promise<BrowserBookmark[]>
  openBookmark: (bookmark: BrowserBookmark) => Promise<void>
  copyBookmarkAddress: (bookmark: BrowserBookmark) => Promise<void>
  openBookmarkInBackground: (bookmark: BrowserBookmark) => Promise<void>
  exportBookmarks: () => Promise<number | null>
  importBookmarks: () => Promise<BookmarkImportResult | null>
  formatNumber: (value: number) => string
  /** The icons tabs showed for the pages. */
  siteIcons?: SiteIconIndex
}>()

const open = defineModel<boolean>('open', { required: true })
const bookmarks = defineModel<BrowserBookmark[]>('bookmarks', { required: true })
const dock = defineModel<PanelDock>('dock', { required: true })
const panelRoot = ref<HTMLElement | null>(null)
let focusGeneration = 0
let removalFocusRow: Element | null = null
const stopFocusSessionTracking = watch(open, () => { focusGeneration += 1 }, { flush: 'sync' })
const { t, locale } = useI18n({ useScope: 'global' })
const {
  query,
  sortOrder,
  error,
  copyFeedback,
  copyAddress,
  resetCopyFeedback,
  pendingAction,
  editingBookmarkId,
  editingBookmarkTitle,
  editingBookmarkUrl,
  editingDestination,
  setEditingInput,
  filteredBookmarks,
  cancelRename: cancelRenameDraft,
  toggle,
  toggleCurrent,
  openEntry,
  openInBackground,
  beginRename,
  commitRename: saveRenameDraft,
  remove: removeEntry,
  handleEscape: handlePanelEscape,
  dispose
} = useBookmarksPanelController({
  locale,
  open,
  bookmarks,
  activeUrl: toRef(props, 'activeUrl'),
  activeTitle: toRef(props, 'activeTitle'),
  currentBookmark: toRef(props, 'currentBookmark'),
  listBookmarks: props.listBookmarks,
  addBookmark: addCurrentBookmark,
  renameBookmark: props.renameBookmark,
  updateBookmarkDestination: props.updateBookmarkDestination,
  removeBookmark: props.removeBookmark,
  openBookmark: props.openBookmark,
  copyBookmarkAddress: props.copyBookmarkAddress,
  openBookmarkInBackground: props.openBookmarkInBackground,
  translate: (key) => t(key)
})

const mac = window.hronautShell?.windowChrome?.platform === 'darwin'

/**
 * A middle-click or Ctrl+click (⌘-click on a Mac) on a bookmark opens it in a new tab behind and keeps the list open,
 * as in Chrome; with Shift it opens in front, as a click does. The bookmark is disabled until it has opened, and
 * Chromium then drops its focus, so it gets the focus back, or Search or Close when it can no longer be used, unless you
 * have moved the focus, gone to the website or another app, or closed the panel meanwhile.
 */
async function clickBookmark(event: MouseEvent, bookmark: BrowserBookmark): Promise<void> {
  if (openClickTab(event, mac) !== 'new-background-tab') return openEntry(bookmark)
  const generation = focusGeneration
  const panel = panelRoot.value
  const focused = event.currentTarget instanceof HTMLElement && document.activeElement === event.currentTarget
    ? event.currentTarget : null
  await openInBackground(bookmark)
  await nextTick()
  if (!focused || !panel || generation !== focusGeneration || !open.value || panel !== panelRoot.value || !panel.isConnected) return
  if (!document.hasFocus() || (document.activeElement !== document.body && document.activeElement !== focused)) return
  const target = [focused,
    panel.querySelector<HTMLInputElement>('.bookmark-search-field input'),
    panel.querySelector<HTMLButtonElement>('.panel-close')
  ].find(element => element?.isConnected && !element.matches(':disabled'))
  target?.focus()
}

const collectionController = useBookmarkCollectionsController({
  api: props.collectionsApi, open, blocked: computed(() => pendingAction.value !== null), translate: (key) => t(key)
})
const { pending: collectionsPending, collections, selection } = collectionController

/**
 * Saves the current page. One saved while the list shows a collection goes into it, as a page added in Chrome's
 * bookmark manager goes into the folder it shows, so that the list shows the new bookmark.
 */
function addCurrentBookmark(url: string, title: string): Promise<BrowserBookmark[]> {
  return props.addBookmark(url, title, collectionController.selected.value?.id)
}
const visibleBookmarks = computed(() => filteredBookmarks.value.filter(bookmark => collectionController.includes(bookmark.id)))
// The bookmark edited last stays shown, as a new name can move it far down the list while it has the focus.
const editedBookmarkId = ref<string | null>(null)
watch(editingBookmarkId, (id) => { if (id) editedBookmarkId.value = id }, { flush: 'sync' })
const { shown: shownBookmarks, more: moreBookmarks, end: listEnd } = useGrowingList(visibleBookmarks, [open, query, sortOrder, selection],
  () => editedBookmarkId.value ? visibleBookmarks.value.findIndex(bookmark => bookmark.id === editedBookmarkId.value) : -1)
const openAll = useBookmarksOpenAll({
  bookmarks: visibleBookmarks,
  open,
  blocked: computed(() => pendingAction.value !== null || collectionsPending.value),
  openInBackground: props.openBookmarkInBackground,
  translate: (key) => t(key)
})
const { pending: openAllPending } = openAll
const anyPending = computed(() => pendingAction.value !== null || collectionsPending.value || openAllPending.value)
const collectionsToolbar = ref<{ cancelEdit: () => void; beginTabs: (workspaceId: string | null, name: string) => Promise<void> } | null>(null)
watch(selection, () => { cancelRenameDraft(); resetCopyFeedback() }, { flush: 'sync' })
watch(() => visibleBookmarks.value.map(bookmark => `${bookmark.id}:${bookmark.url}`).join('\n'), resetCopyFeedback, { flush: 'sync' })

// A collection can disappear through a live update while its toolbar is focused.
// Recover only a removed control; retained controls and newer human focus win.
const stopCollectionFocusTracking = watch(
  [() => collectionController.selected.value?.id, collectionController.editor],
  async (_current, _previous, onCleanup) => {
    const panel = panelRoot.value
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || !panel?.querySelector('.bookmark-collections')?.contains(focused)) return
    const generation = focusGeneration
    let superseded = false
    onCleanup(() => { superseded = true })
    await nextTick()
    if (superseded || generation !== focusGeneration || !open.value || panel !== panelRoot.value
      || !panel.isConnected || focused.isConnected) return
    if (document.activeElement !== document.body && document.activeElement !== focused) return
    panel.querySelector<HTMLSelectElement>('.bookmark-collection-filter select')?.focus()
  }, { flush: 'pre' }
)

// Authoritative bookmark and collection updates can move or remove a focused row
// without running one of this panel's action handlers.
const stopVisibleTracking = watch(() => visibleBookmarks.value.map(bookmark => bookmark.id), async (_ids, _previous, onCleanup) => {
  const focused = document.activeElement
  const panel = panelRoot.value
  const row = focused instanceof HTMLElement && panel?.contains(focused)
    ? focused.closest('.bookmark-item') : null
  if (!row || !panel || !(focused instanceof HTMLElement) || row === removalFocusRow) return
  const generation = focusGeneration
  let superseded = false
  onCleanup(() => { superseded = true })
  const assignment = focused.matches('.bookmark-collection-assignment select')
  const editing = focused.closest('.bookmark-editor') || focused.matches('.bookmark-action.confirm')
  const selector = assignment || editing ? null
    : focused.matches('.bookmark-open') ? 'button.bookmark-open'
      : focused.matches('.bookmark-background') ? '.bookmark-background'
        : focused.matches('.bookmark-copy-address') ? '.bookmark-copy-address'
        : focused.matches('.bookmark-destination') ? '.bookmark-destination'
          : focused.matches('.danger') ? '.bookmark-action.danger'
            : '.bookmark-action:not(.danger):not(.confirm):not(.bookmark-background):not(.bookmark-destination):not(.bookmark-copy-address)'
  const next = selector ? row.nextElementSibling?.querySelector<HTMLElement>(selector) : null
  const previous = selector ? row.previousElementSibling?.querySelector<HTMLElement>(selector) : null
  await nextTick()
  if (superseded || generation !== focusGeneration || !open.value || panel !== panelRoot.value
    || !panel.isConnected) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  if (row.isConnected) {
    // Moving a keyed row can blur its retained control during DOM insertion.
    // aria-disabled actions intentionally remain focusable while pending.
    if (focused.isConnected && !focused.matches(':disabled')) focused.focus()
    return
  }
  const target = [next, previous,
    assignment ? panel.querySelector<HTMLSelectElement>('.bookmark-collection-filter select') : null,
    panel.querySelector<HTMLInputElement>('.bookmark-search-field input'),
    panel.querySelector<HTMLButtonElement>('.panel-close')
  ].find(element => element?.isConnected && !element.matches(':disabled, [aria-disabled="true"]'))
  target?.focus()
}, { flush: 'pre' })

onBeforeUnmount(() => {
  focusGeneration += 1
  stopCollectionFocusTracking()
  stopVisibleTracking()
  stopFocusSessionTracking()
  collectionController.dispose()
  dispose()
})

async function assignCollection(bookmarkId: string, event: Event): Promise<void> {
  const generation = focusGeneration
  const select = event.currentTarget instanceof HTMLSelectElement ? event.currentTarget : null
  if (!select) return
  const panel = select.closest('.bookmarks-panel')
  const focused = document.activeElement === select
  await collectionController.assign(bookmarkId, select.value || null)
  await nextTick()
  if (generation !== focusGeneration || !focused || !open.value || !panel?.isConnected) return
  if (document.activeElement !== document.body && document.activeElement !== select) return
  if (select.isConnected) select.focus()
  else panel.querySelector<HTMLSelectElement>('.bookmark-collection-filter select')?.focus()
}

// Changing the current page's bookmark disables the panel's controls while it is saved, and Chromium then drops the
// focus of the one you used, whether you pressed Add current or Remove current or the shortcut. Once it is saved or
// fails, that control gets the focus back, or Close when it cannot be used, unless you have moved the focus, gone to
// the website or another app, or closed the panel meanwhile.
async function toggleCurrentPage(): Promise<void> {
  // As the button is, the shortcut is unavailable while another bookmark change, such as Open all, is under way.
  if (anyPending.value) return
  const generation = focusGeneration
  const panel = panelRoot.value
  const active = document.activeElement
  const focused = panel && active instanceof HTMLElement && panel.contains(active) ? active : null
  await toggleCurrent()
  await nextTick()
  if (!focused || !panel || generation !== focusGeneration || !open.value || panel !== panelRoot.value || !panel.isConnected) return
  if (!document.hasFocus() || (document.activeElement !== document.body && document.activeElement !== focused)) return
  const target = [focused, panel.querySelector<HTMLButtonElement>('.panel-close')]
    .find(element => element?.isConnected && !element.matches(':disabled'))
  target?.focus()
}

/**
 * Bookmark all tabs: the panel opens, if it is closed, to ask what to call the new collection, as Chrome's dialog asks
 * for the folder's name.
 */
async function bookmarkAllTabs(workspaceId: string | null, suggestedName?: string): Promise<void> {
  const opening = open.value ? Promise.resolve() : toggle()
  await nextTick()
  await collectionsToolbar.value?.beginTabs(workspaceId, suggestedName || t('bookmarks.allTabs.defaultName'))
  await opening
}

defineExpose({ toggle, toggleCurrent: toggleCurrentPage, bookmarkAllTabs, handleEscape })

async function finishRename(operation: () => void | Promise<void>): Promise<void> {
  const generation = focusGeneration
  const focused = document.activeElement
  const row = focused instanceof HTMLElement
    && (focused.closest('.bookmark-editor') || focused.closest('.bookmark-action.confirm'))
    ? focused.closest('.bookmark-item')
    : null
  const panel = row?.closest('.bookmarks-panel')
  const wasDestination = editingDestination.value
  await operation()
  await nextTick()
  if (generation !== focusGeneration || !open.value || editingBookmarkId.value || !panel?.isConnected) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  if (row?.isConnected) row.querySelector<HTMLButtonElement>(wasDestination ? '.bookmark-destination' : '.bookmark-action:not(.danger)')?.focus()
  else panel.querySelector<HTMLInputElement>('.bookmark-search-field input')?.focus()
}

function cancelRename(): void {
  void finishRename(cancelRenameDraft)
}

function commitRename(bookmarkId: string): Promise<void> {
  return finishRename(() => saveRenameDraft(bookmarkId))
}

async function remove(bookmarkId: string, event: MouseEvent): Promise<void> {
  const generation = focusGeneration
  const focused = event.currentTarget instanceof HTMLButtonElement
    && document.activeElement === event.currentTarget ? event.currentTarget : null
  const row = focused?.closest('.bookmark-item')
  const panel = row?.closest('.bookmarks-panel')
  const next = row?.nextElementSibling?.querySelector<HTMLButtonElement>('.bookmark-action.danger')
  const previous = row?.previousElementSibling?.querySelector<HTMLButtonElement>('.bookmark-action.danger')
  // A published list can arrive before the request completes and controls enable.
  // Keep the live-update watcher from taking this action's focus recovery.
  if (row) removalFocusRow = row
  try {
    await removeEntry(bookmarkId)
    await nextTick()
  } finally {
    if (removalFocusRow === row) removalFocusRow = null
  }
  if (generation !== focusGeneration || !open.value || !panel?.isConnected) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  const target = [focused, next, previous,
    panel.querySelector<HTMLInputElement>('.bookmark-search-field input'),
    panel.querySelector<HTMLButtonElement>('.panel-close')
  ].find(element => element?.isConnected && !element.matches(':disabled'))
  target?.focus()
}

function handleEscape(): void {
  // Open all's question has the keyboard while it asks, so it goes first unless the keyboard went elsewhere since.
  const question = panelRoot.value?.querySelector('.bookmarks-open-all-ask')
  if (question?.contains(document.activeElement) && openAll.cancel()) return
  if (collectionController.editor.value) collectionsToolbar.value?.cancelEdit()
  else if (editingBookmarkId.value) cancelRename()
  else if (!openAll.cancel()) handlePanelEscape()
}

function handleRenameKeydown(event: KeyboardEvent, bookmarkId: string): void {
  if (isImeCompositionEvent(event)) return
  if (event.key === 'Enter') {
    event.preventDefault()
    // The Enter held on Rename or Edit address repeats into the field it opens, which would save it before the person types.
    if (!event.repeat) void commitRename(bookmarkId)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelRename()
  }
}
</script>

<template>
  <section
    v-if="open"
    ref="panelRoot"
    class="bookmarks-panel"
    data-shell-docked-panel
    role="dialog"
    aria-modal="false"
    aria-labelledby="bookmarks-title"
    :aria-busy="anyPending"
  >
    <header>
      <div>
        <span class="eyebrow">{{ t('bookmarks.kicker') }}</span>
        <h2 id="bookmarks-title">{{ t('bookmarks.heading') }}</h2>
      </div>
      <div class="bookmarks-header-actions">
        <PanelDockPicker v-model="dock" :label="t('panels.dockNamed', { panel: t('bookmarks.heading') })" />
        <UiButton appearance="application"
          type="button"
          :disabled="!activeUrl || anyPending"
          @keydown="ignoreHeldEnter"
          @click="toggleCurrentPage"
        >{{ currentBookmark ? t('bookmarks.removeCurrent') : t('bookmarks.addCurrent') }}</UiButton>
        <UiButton appearance="application" class="panel-close" type="button" :aria-label="t('bookmarks.close')" @keydown="ignoreHeldEnter" @click="open = false"><IconClose aria-hidden="true" /></UiButton>
      </div>
    </header>
    <BookmarkCollectionsToolbar v-if="collectionsApi" ref="collectionsToolbar" :controller="collectionController" :blocked="anyPending" :format-number="formatNumber" />
    <div v-if="bookmarks.length" class="bookmark-search-field">
      <IconSearch aria-hidden="true" />
      <input v-model="query" type="search" :aria-label="t('bookmarks.search')" autocomplete="off" spellcheck="false" :placeholder="t('bookmarks.search')" />
    </div>
    <label v-if="bookmarks.length" class="bookmark-sort-order">
      <span>{{ t('bookmarks.sortOrder') }}</span>
      <select v-model="sortOrder" :disabled="anyPending">
        <option value="updated">{{ t('bookmarks.sortUpdated') }}</option>
        <option value="title">{{ t('bookmarks.sortTitle') }}</option>
      </select>
    </label>
    <BookmarksOpenAll v-if="visibleBookmarks.length" :controller="openAll" :count="visibleBookmarks.length" :blocked="anyPending" :format-number="formatNumber" />
    <div v-if="!bookmarks.length" class="bookmarks-empty">
      <IconStarOutline aria-hidden="true" />
      <strong>{{ t('bookmarks.empty') }}</strong>
      <span>{{ t('bookmarks.emptyDescription') }}</span>
    </div>
    <div v-else-if="!visibleBookmarks.length" class="bookmarks-empty compact">
      <IconSearch aria-hidden="true" />
      <strong>{{ t(!query.trim() && selection !== 'all' ? 'bookmarks.emptyCollection' : 'bookmarks.noMatches') }}</strong>
      <span>{{ t(!query.trim() && selection !== 'all' ? 'bookmarks.collectionEmptyHint' : 'bookmarks.tryAnother') }}</span>
    </div>
    <div v-else class="bookmarks-list">
      <article v-for="bookmark in shownBookmarks" :key="bookmark.id" class="bookmark-item" :class="{ current: bookmark.id === currentBookmark?.id, editing: editingBookmarkId === bookmark.id }">
        <div v-if="editingBookmarkId === bookmark.id" class="bookmark-open bookmark-editor">
          <span class="bookmark-site-icon" aria-hidden="true"><SiteIcon :url="bookmark.url" :icons="siteIcons" /></span>
          <span class="bookmark-copy">
            <input
              v-if="editingDestination"
              :ref="setEditingInput"
              v-model="editingBookmarkUrl"
              type="url"
              :aria-label="t('bookmarks.destinationAria', { title: bookmark.title })"
              :disabled="anyPending"
              maxlength="32768"
              autocomplete="off"
              spellcheck="false"
              @keydown="handleRenameKeydown($event, bookmark.id)"
            />
            <input
              v-else
              :ref="setEditingInput"
              v-model="editingBookmarkTitle"
              :aria-label="t('bookmarks.renameAria', { title: bookmark.title })"
              :disabled="anyPending"
              maxlength="200"
              @keydown="handleRenameKeydown($event, bookmark.id)"
            />
            <span>{{ editingDestination ? bookmark.title : bookmark.url }}</span>
          </span>
        </div>
        <UiButton appearance="application" v-else class="bookmark-open" type="button" v-tooltip="bookmark.url" :disabled="anyPending"
          @keydown="ignoreHeldEnter" @click="clickBookmark($event, bookmark)" @auxclick="asMiddleClick($event, (click) => clickBookmark(click, bookmark))">
          <span class="bookmark-site-icon" aria-hidden="true"><SiteIcon :url="bookmark.url" :icons="siteIcons" /></span>
          <span class="bookmark-copy">
            <strong>{{ bookmark.title }}</strong>
            <span>{{ bookmark.url }}</span>
          </span>
        </UiButton>
        <UiButton appearance="application" v-if="editingBookmarkId === bookmark.id" class="bookmark-action confirm" type="button" :disabled="anyPending" :aria-label="t(editingDestination ? 'bookmarks.saveDestinationAria' : 'bookmarks.saveAria', { title: bookmark.title })" v-tooltip="t(editingDestination ? 'bookmarks.saveDestination' : 'bookmarks.save')" @click="commitRename(bookmark.id)"><IconCheck aria-hidden="true" /></UiButton>
        <UiButton appearance="application" v-else class="bookmark-action" type="button" :disabled="anyPending"
          :aria-label="t('bookmarks.renameAria', { title: bookmark.title })"
          v-tooltip="t('bookmarks.rename')"
          @keydown="ignoreHeldEnter"
          @click="beginRename(bookmark)"><IconEdit aria-hidden="true" /></UiButton>
        <UiButton appearance="application" v-if="editingBookmarkId !== bookmark.id" class="bookmark-action bookmark-destination" type="button"
          :disabled="anyPending"
          :aria-label="t('bookmarks.destinationAria', { title: bookmark.title })"
          v-tooltip="t('bookmarks.destination')"
          @keydown="ignoreHeldEnter"
          @click="beginRename(bookmark, true)"><IconLink aria-hidden="true" /></UiButton>
        <UiButton appearance="application" v-if="editingBookmarkId !== bookmark.id" class="bookmark-action bookmark-background" type="button"
          :aria-disabled="anyPending"
          :aria-label="t('bookmarks.backgroundAria', { title: bookmark.title })"
          v-tooltip="t('bookmarks.background')"
          @keydown="ignoreHeldEnter"
          @click="!anyPending && openInBackground(bookmark)"><IconBackground aria-hidden="true" /></UiButton>
        <UiButton appearance="application" v-if="editingBookmarkId !== bookmark.id" class="bookmark-action bookmark-copy-address" type="button"
          :aria-disabled="anyPending"
          :aria-label="t('bookmarks.copyAddressAria', { title: bookmark.title })"
          v-tooltip="t('bookmarks.copyAddress')"
          @click="!anyPending && copyAddress(bookmark)"><IconCopy aria-hidden="true" /></UiButton>
        <UiButton appearance="application" variant="danger" class="bookmark-action danger" type="button" :disabled="anyPending" @keydown="ignoreHeldEnter" :aria-label="t('bookmarks.removeAria', { title: bookmark.title })" v-tooltip="t('bookmarks.remove')" @click="remove(bookmark.id, $event)"><IconDelete aria-hidden="true" /></UiButton>
        <label v-if="collectionsApi && collections.length && editingBookmarkId !== bookmark.id" class="bookmark-collection-assignment">
          <span>{{ t('bookmarks.collection') }}</span>
          <select :value="collectionController.assignment(bookmark.id)" :disabled="anyPending" :aria-label="t('bookmarks.assignCollection', { title: bookmark.title })" @change="assignCollection(bookmark.id, $event)">
            <option value="">{{ t('bookmarks.unfiled') }}</option>
            <option v-for="collection in collections" :key="collection.id" :value="collection.id">{{ collection.name }}</option>
          </select>
        </label>
      </article>
      <div v-if="moreBookmarks" ref="listEnd" aria-hidden="true"></div>
    </div>
    <!-- As in Chrome's bookmark manager, bookmarks move to and from other browsers in an HTML bookmarks file. -->
    <BookmarksFileActions :count="bookmarks.length" :blocked="anyPending" :export-bookmarks="exportBookmarks" :import-bookmarks="importBookmarks" :format-number="formatNumber" />
    <p v-if="copyFeedback === 'success'" class="bookmarks-feedback" role="status">{{ t('bookmarks.addressCopied') }}</p>
    <p v-if="copyFeedback === 'error'" class="bookmarks-error" role="alert">{{ t('bookmarks.copyFailed') }}</p>
    <p v-if="error" class="bookmarks-error" role="alert">{{ error }}</p>
  </section>
</template>
