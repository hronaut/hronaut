import type { BrowserCommentedRequest, BrowserElementComment } from './types/element-comments.js'

export const ELEMENT_COMMENT_LIMITS = {
  textChars: 2_000,
  nameChars: 120,
  messages: 50,
  commentsPerTab: 100,
  styleChanges: 50,
  styleTextChars: 300
} as const

/** Whether the person wrote last on an open comment, so an agent has yet to answer it. */
export function commentWaitsForAgent(comment: Pick<BrowserElementComment, 'messages' | 'resolved'>): boolean {
  return !comment.resolved && comment.messages.at(-1)?.from === 'person'
}

/** A commented request in one line, such as "POST https://shop.example/api/cart (500)". */
export function commentedRequestLine({ method, url, status, error }: BrowserCommentedRequest): string {
  const outcome = status ?? error
  return `${method} ${url}${outcome === undefined ? '' : ` (${outcome})`}`
}
