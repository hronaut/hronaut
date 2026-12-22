import { randomUUID } from 'node:crypto'
import { ELEMENT_COMMENT_LIMITS } from '../../../shared/element-comments.js'
import type { BrowserElementInspection } from '../../../shared/types.js'
import type { BrowserCommentedElement, BrowserElementComment } from '../../../shared/types/element-comments.js'
import { LocalizedError } from '../../localized-error.js'
import { getTab } from '../browser-core.js'
import { publishChange } from '../browser-state/browser-state.js'
import type { BrowserTab } from '../browser-tab.js'
import type { Browser } from '../browser.js'
import { selectElement } from '../element-picker/element-picker.js'
import { commentPage, currentCommentTarget } from './element-comments-state.js'

// A person comments on elements of a tab's page; the agents of the tab's workspace read, answer and resolve the
// comments over MCP. They live with the tab, in memory only.

function commentedElement(inspection: BrowserElementInspection): BrowserCommentedElement {
  const name = (inspection.accessibility.name || inspection.text || '').replace(/\s+/gu, ' ').trim()
  return {
    selector: inspection.selector,
    tag: inspection.tag,
    role: inspection.accessibility.role,
    name: name.length > ELEMENT_COMMENT_LIMITS.nameChars ? `${name.slice(0, ELEMENT_COMMENT_LIMITS.nameChars - 1)}…` : name
  }
}

function messageText(text: string): string {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > ELEMENT_COMMENT_LIMITS.textChars) {
    throw new TypeError(`A comment needs 1 to ${ELEMENT_COMMENT_LIMITS.textChars} characters`)
  }
  return trimmed
}

function findComment(tab: BrowserTab, id: string): BrowserElementComment {
  const comment = tab.elementComments?.comments.find(candidate => candidate.id === id)
  if (!comment) throw new Error('This tab has no such comment; the person may have deleted it')
  return comment
}

function addMessage(comment: BrowserElementComment, from: 'person' | 'agent', text: string): void {
  // The person's first message says what the thread is about, so it stays.
  if (comment.messages.length >= ELEMENT_COMMENT_LIMITS.messages) comment.messages.splice(1, 1)
  comment.messages.push({ from, text, at: Date.now() })
}

/** Lets the person pick the element the next comment on the tab is about. */
export async function pickCommentTarget(browser: Browser, tabId?: string): Promise<{ canceled: boolean }> {
  const tab = getTab(browser, tabId)
  const { documentGeneration } = tab
  const inspection = await selectElement(browser, tab.id, 'comment')
  if (!inspection || tab.documentGeneration !== documentGeneration) return { canceled: true }
  tab.elementComments = {
    comments: tab.elementComments?.comments ?? [],
    target: { element: commentedElement(inspection), url: inspection.url, documentGeneration, page: commentPage(tab.url) }
  }
  publishChange(browser, false)
  return { canceled: false }
}

/** Forgets the element picked for the next comment. */
export function dropCommentTarget(browser: Browser, tabId?: string): void {
  const tab = getTab(browser, tabId)
  if (!tab.elementComments?.target) return
  tab.elementComments.target = undefined
  publishChange(browser, false)
}

/** Comments on the picked element. */
export function addElementComment(browser: Browser, text: string, tabId?: string): void {
  const tab = getTab(browser, tabId)
  const state = tab.elementComments
  const target = currentCommentTarget(tab)
  if (!state || !target) {
    throw new LocalizedError('appErrors.pageTools.commentTargetGone')
  }
  const message = messageText(text)
  if (state.comments.length >= ELEMENT_COMMENT_LIMITS.commentsPerTab) {
    const settled = state.comments.findIndex(comment => comment.resolved)
    if (settled < 0) throw new LocalizedError('appErrors.pageTools.tooManyComments', { count: state.comments.length })
    state.comments.splice(settled, 1)
  }
  const { element, url } = target
  state.target = undefined
  state.comments.push({ id: randomUUID(), url, element, messages: [{ from: 'person', text: message, at: Date.now() }], resolved: false })
  publishChange(browser, false)
}

/** The person answers on a comment, which opens it again when the agent had resolved it. */
export function replyToAgent(browser: Browser, id: string, text: string, tabId?: string): void {
  const comment = findComment(getTab(browser, tabId), id)
  addMessage(comment, 'person', messageText(text))
  comment.resolved = false
  publishChange(browser, false)
}

export function removeElementComment(browser: Browser, id: string, tabId?: string): void {
  const tab = getTab(browser, tabId)
  if (!tab.elementComments) return
  tab.elementComments.comments = tab.elementComments.comments.filter(comment => comment.id !== id)
  publishChange(browser, false)
}

/** An agent answers on a comment, resolves it, or both. */
export function answerElementComment(browser: Browser, tabId: string, id: string, answer: { text?: string; resolve: boolean }): BrowserElementComment {
  const comment = findComment(getTab(browser, tabId), id)
  if (answer.text !== undefined) addMessage(comment, 'agent', messageText(answer.text))
  if (answer.resolve) comment.resolved = true
  publishChange(browser, false)
  return structuredClone(comment)
}
