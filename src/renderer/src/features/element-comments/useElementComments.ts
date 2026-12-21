import { computed, ref, watch, type Ref } from 'vue'
import { isHronautHomeUrl } from '../../../../shared/home-url.js'
import { commentWaitsForAgent } from '../../../../shared/element-comments.js'
import type { BrowserTabState, HronautElementCommentsApi } from '../../../../shared/types.js'

type ElementCommentsBrowserApi = Pick<
  HronautElementCommentsApi,
  'dropCommentTarget' | 'addElementComment' | 'replyToElementComment' | 'removeElementComment'
>

export interface ElementCommentsOptions {
  activeTab: Readonly<Ref<BrowserTabState | undefined>>
  browser: ElementCommentsBrowserApi
  /** Whether the person picks the element for a comment now. */
  picking: Readonly<Ref<boolean>>
  /** Starts picking the element for a comment, or cancels that pick. */
  togglePicker: () => Promise<void>
  closeTransientPanels: () => void
  keepsSeparatePanelOpen: () => boolean
  reportFailure: (error: unknown) => void
}

/** The panel of the person's comments for the agent on elements of the tab's page, which the tab's state lists. */
export function useElementComments(options: ElementCommentsOptions) {
  const panelOpen = ref(false)
  const draft = ref('')
  const replyingTo = ref<string | null>(null)
  const replyDraft = ref('')
  const busy = ref(false)
  const target = computed(() => options.activeTab.value?.elementComments?.target)
  const comments = computed(() => options.activeTab.value?.elementComments?.comments ?? [])
  const openCount = computed(() => comments.value.filter(comment => !comment.resolved).length)

  function open(): void {
    if (panelOpen.value) return
    options.closeTransientPanels()
    panelOpen.value = true
  }

  function toggle(): void {
    const tab = options.activeTab.value
    if (panelOpen.value) panelOpen.value = false
    else if (tab && !isHronautHomeUrl(tab.url)) open()
  }

  /** Runs one change of the shown tab's comments, resolving whether it was made. */
  async function change(action: (tabId: string) => Promise<void>): Promise<boolean> {
    const tabId = options.activeTab.value?.id
    if (!tabId || busy.value) return false
    busy.value = true
    try {
      await action(tabId)
      return options.activeTab.value?.id === tabId
    } catch (error) {
      options.reportFailure(error)
      return false
    } finally {
      busy.value = false
    }
  }

  async function send(): Promise<void> {
    const text = draft.value.trim()
    if (text && await change(tabId => options.browser.addElementComment({ tabId, text }))) draft.value = ''
  }

  async function discard(): Promise<void> {
    if (await change(tabId => options.browser.dropCommentTarget(tabId))) draft.value = ''
  }

  function startReply(id: string | null): void {
    replyingTo.value = id
    replyDraft.value = ''
  }

  async function sendReply(): Promise<void> {
    const id = replyingTo.value
    const text = replyDraft.value.trim()
    if (id && text && await change(tabId => options.browser.replyToElementComment({ tabId, id, text }))) startReply(null)
  }

  async function remove(id: string): Promise<void> {
    if (await change(tabId => options.browser.removeElementComment({ tabId, id })) && replyingTo.value === id) startReply(null)
  }

  // Comments stay with their tab through its navigations, so only another tab closes the panel.
  const stopTabWatcher = watch(() => options.activeTab.value?.id, () => {
    draft.value = ''
    startReply(null)
    if (!options.keepsSeparatePanelOpen()) panelOpen.value = false
  })

  return {
    panelOpen, picking: options.picking, draft, replyingTo, replyDraft, busy, target, comments, openCount,
    waitsForAgent: commentWaitsForAgent,
    open, toggle, togglePicker: options.togglePicker, send, discard, startReply, sendReply, remove,
    dispose: stopTabWatcher
  }
}

export type ElementCommentsController = ReturnType<typeof useElementComments>
