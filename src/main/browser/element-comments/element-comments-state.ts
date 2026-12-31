import type { StyleSheetText } from '../../../shared/css-rule-changes.js'
import type { BrowserCommentSubject, BrowserElementComment, BrowserElementComments } from '../../../shared/types/element-comments.js'
import type { BrowserTab } from '../browser-tab.js'

/** A tab's comments, and what the next one is about with the page it was chosen on. */
export interface TabElementComments {
  target?: { subject: BrowserCommentSubject; url: string; documentGeneration: number; page: string }
  comments: BrowserElementComment[]
  /** The page's stylesheets by their ids as Developer Tools opened, to tell what the person changed there. */
  stylesBefore?: { sheets: Map<string, StyleSheetText & { mutable: boolean }>; documentGeneration: number }
}

/** A page's address without its fragment, which a reload keeps. */
export const commentPage = (url: string): string => url.split('#', 1)[0]!

/**
 * What the next comment is about, while its page is shown. It outlives a reload, such as the one an agent's
 * edit of the site causes while the person still writes, and is gone once the tab shows another page.
 */
export function currentCommentTarget(tab: BrowserTab): TabElementComments['target'] {
  const target = tab.elementComments?.target
  if (!target) return undefined
  return target.documentGeneration === tab.documentGeneration || target.page === commentPage(tab.url) ? target : undefined
}

/** A tab's comments as its state shows them. */
export function elementCommentsState(tab: BrowserTab): BrowserElementComments | undefined {
  const comments = tab.elementComments?.comments ?? []
  const currentTarget = currentCommentTarget(tab)?.subject
  if (!currentTarget && !comments.length) return undefined
  return { ...(currentTarget ? { target: structuredClone(currentTarget) } : {}), comments: structuredClone(comments) }
}
