import { randomUUID } from 'node:crypto'
import { ELEMENT_COMMENT_LIMITS } from '../../../shared/element-comments.js'
import type { BrowserElementInspection } from '../../../shared/types.js'
import type { BrowserCommentedElement, BrowserCommentSubject, BrowserElementComment } from '../../../shared/types/element-comments.js'
import { redactNetworkUrl } from '../../../shared/network-details.js'
import { LocalizedError } from '../../localized-error.js'
import { getTab } from '../browser-core.js'
import { publishChange } from '../browser-state/browser-state.js'
import type { BrowserTab } from '../browser-tab.js'
import type { Browser } from '../browser.js'
import { currentNetworkRequests } from '../network-inspection/network-request-records.js'
import { networkRequestSummary } from '../network-inspection/network-request-summary.js'
import { selectElement } from '../element-picker/element-picker.js'
import { drawCommentMarks } from './comment-marks.js'
import { commentPage, currentCommentTarget } from './element-comments-state.js'

// A person comments on elements of a tab's page, its requests and their own style changes; the agents of the tab's workspace read, answer and resolve the
// comments over MCP. They live with the tab, and come back with it after a restart.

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

function setTarget(browser: Browser, tab: BrowserTab, subject: BrowserCommentSubject, url: string): void {
  tab.elementComments = {
    ...tab.elementComments,
    comments: tab.elementComments?.comments ?? [],
    target: { subject, url, documentGeneration: tab.documentGeneration, page: commentPage(tab.url) }
  }
  publishChange(browser, false)
}

/** Lets the person pick the element the next comment on the tab is about. */
export async function pickCommentTarget(browser: Browser, tabId?: string): Promise<{ canceled: boolean }> {
  const tab = getTab(browser, tabId)
  const { documentGeneration } = tab
  const inspection = await selectElement(browser, tab.id, 'comment')
  if (!inspection || tab.documentGeneration !== documentGeneration) return { canceled: true }
  setTarget(browser, tab, { element: commentedElement(inspection) }, inspection.url)
  return { canceled: false }
}

/** Makes one of the tab's recorded requests what the next comment is about. */
export function commentOnRequest(browser: Browser, requestId: string, tabId?: string): void {
  const tab = getTab(browser, tabId)
  const record = currentNetworkRequests(tab).find(request => request.id === requestId)
  if (!record) throw new LocalizedError('appErrors.pageTools.commentRequestGone')
  const { id, method, url, resourceType, status, error } = networkRequestSummary(record)
  setTarget(browser, tab, { request: {
    id, method, url, resourceType, ...(status === undefined ? {} : { status }), ...(error === undefined ? {} : { error })
  } }, redactNetworkUrl(tab.url))
}

/** Forgets what the next comment is about. */
export function dropCommentTarget(browser: Browser, tabId?: string): void {
  const tab = getTab(browser, tabId)
  if (!tab.elementComments?.target) return
  tab.elementComments.target = undefined
  publishChange(browser, false)
}

function commentsChanged(browser: Browser, tab: BrowserTab): void {
  publishChange(browser)
  drawCommentMarks(browser, tab)
}

/** Comments on the picked element, request or style changes. */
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
  const { subject, url } = target
  state.target = undefined
  const number = Math.max(0, ...state.comments.map(comment => comment.number)) + 1
  state.comments.push({ id: randomUUID(), number, url, ...subject, messages: [{ from: 'person', text: message, at: Date.now() }], resolved: false })
  commentsChanged(browser, tab)
}

/** The person answers on a comment, which opens it again when the agent had resolved it. */
export function replyToAgent(browser: Browser, id: string, text: string, tabId?: string): void {
  const tab = getTab(browser, tabId)
  const comment = findComment(tab, id)
  addMessage(comment, 'person', messageText(text))
  comment.resolved = false
  commentsChanged(browser, tab)
}

export function removeElementComment(browser: Browser, id: string, tabId?: string): void {
  const tab = getTab(browser, tabId)
  if (!tab.elementComments) return
  tab.elementComments.comments = tab.elementComments.comments.filter(comment => comment.id !== id)
  commentsChanged(browser, tab)
}

/** An agent answers on a comment, resolves it, or both. */
export function answerElementComment(browser: Browser, tabId: string, id: string, answer: { text?: string; resolve: boolean }): BrowserElementComment {
  const tab = getTab(browser, tabId)
  const comment = findComment(tab, id)
  if (answer.text !== undefined) addMessage(comment, 'agent', messageText(answer.text))
  if (answer.resolve) comment.resolved = true
  commentsChanged(browser, tab)
  return structuredClone(comment)
}
