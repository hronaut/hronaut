import type { BrowserElementComment } from './types/element-comments.js'

export const ELEMENT_COMMENT_LIMITS = {
  textChars: 2_000,
  nameChars: 120,
  messages: 50,
  commentsPerTab: 100
} as const

/** Whether the person wrote last on an open comment, so an agent has yet to answer it. */
export function commentWaitsForAgent(comment: Pick<BrowserElementComment, 'messages' | 'resolved'>): boolean {
  return !comment.resolved && comment.messages.at(-1)?.from === 'person'
}
