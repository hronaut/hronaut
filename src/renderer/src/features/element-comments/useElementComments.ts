import { computed, ref, watch, type Ref } from 'vue'
import { isHronautHomeUrl } from '../../../../shared/home-url.js'
import { commentWaitsForAgent } from '../../../../shared/element-comments.js'
import type { BrowserElementComment, BrowserTabState, HronautElementCommentsApi } from '../../../../shared/types.js'

type ElementCommentsBrowserApi = Pick<
  HronautElementCommentsApi,
  'commentOnRequest' | 'dropCommentTarget' | 'showCommentMarks' | 'addElementComment' | 'replyToElementComment' | 'removeElementComment'
>

export interface ElementCommentsOptions {
  activeTab: Readonly<Ref<BrowserTabState | undefined>>
  tabs: Readonly<Ref<readonly BrowserTabState[]>>
  browser: ElementCommentsBrowserApi
  /** Whether the person picks the element for a comment now. */
  picking: Readonly<Ref<boolean>>
  /** Starts picking the element for a comment, or cancels that pick. */
  togglePicker: () => Promise<void>
  closeTransientPanels: () => void
  keepsSeparatePanelOpen: () => boolean
  reportFailure: (error: unknown) => void
  /** An agent answered or resolved a comment the person does not see now. */
  onAgentAnswered: (tab: BrowserTabState, comment: BrowserElementComment) => void
  /** Developer Tools closed with styles the person changed, which wait as the next comment while the panel is closed. */
  onStylesChanged: () => void
  /** What a comment on changed styles says until the person writes something else. */
  stylesDraft: () => string
}

/** The panel of the person's comments for the agent on the tab's page, which the tab's state lists. */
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

  async function commentOnRequest(requestId: string): Promise<void> {
    if (await change(tabId => options.browser.commentOnRequest({ tabId, requestId }))) open()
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

  // Comments stay with their tab through its navigations, so only another tab closes the panel. What the person was
  // writing waits for them on the tab they wrote it for.
  const drafts = new Map<string, string>()
  const stopTabWatcher = watch(() => options.activeTab.value?.id, (tabId, previousTabId) => {
    if (previousTabId) {
      if (draft.value.trim()) drafts.set(previousTabId, draft.value)
      else drafts.delete(previousTabId)
    }
    draft.value = (tabId && drafts.get(tabId)) || ''
    startReply(null)
    if (!options.keepsSeparatePanelOpen()) panelOpen.value = false
  })

  // Changed styles come as a comment ready to send, announced once for each tab.
  const announcedStyles = new Map<string, string>()
  const changedStyles = computed(() => target.value?.styles && JSON.stringify(target.value.styles))
  const stopStylesWatcher = watch([() => options.activeTab.value?.id, changedStyles], ([tabId, styles]) => {
    if (!styles) {
      if (draft.value === options.stylesDraft()) draft.value = ''
      return
    }
    if (!draft.value.trim()) draft.value = options.stylesDraft()
    if (!tabId || announcedStyles.get(tabId) === styles) return
    announcedStyles.set(tabId, styles)
    if (!panelOpen.value) options.onStylesChanged()
  }, { immediate: true })

  // The page carries the comments' numbers while they are read here.
  const stopMarksWatcher = watch(() => panelOpen.value ? options.activeTab.value?.id ?? null : null, (tabId) => {
    void options.browser.showCommentMarks(tabId).catch(options.reportFailure)
  })

  // The comments an agent has answered, by tab and comment, so that only an answer new to the shell is announced.
  const answers = (): Map<string, { tab: BrowserTabState; comment: BrowserElementComment }> => new Map(options.tabs.value.flatMap(tab =>
    (tab.elementComments?.comments ?? []).filter(comment => comment.resolved || comment.messages.at(-1)?.from === 'agent')
      .map(comment => [`${tab.id} ${comment.id} ${comment.resolved} ${comment.messages.at(-1)?.at}`, { tab, comment }] as const)))
  let knownAnswers = answers()
  const stopAnswerWatcher = watch(options.tabs, () => {
    const current = answers()
    for (const [key, { tab, comment }] of current) {
      if (!knownAnswers.has(key) && !(panelOpen.value && options.activeTab.value?.id === tab.id)) options.onAgentAnswered(tab, comment)
    }
    knownAnswers = current
    for (const tabId of drafts.keys()) if (!options.tabs.value.some(tab => tab.id === tabId)) drafts.delete(tabId)
    for (const tabId of announcedStyles.keys()) if (!options.tabs.value.some(tab => tab.id === tabId)) announcedStyles.delete(tabId)
  })

  return {
    panelOpen, picking: options.picking, draft, replyingTo, replyDraft, busy, target, comments, openCount,
    waitsForAgent: commentWaitsForAgent,
    open, toggle, togglePicker: options.togglePicker, commentOnRequest, send, discard, startReply, sendReply, remove,
    dispose: () => {
      stopTabWatcher()
      stopStylesWatcher()
      stopMarksWatcher()
      stopAnswerWatcher()
    }
  }
}

export type ElementCommentsController = ReturnType<typeof useElementComments>
