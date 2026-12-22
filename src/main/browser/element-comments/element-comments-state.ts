import type { BrowserCommentedElement, BrowserElementComment, BrowserElementComments } from '../../../shared/types/element-comments.js'
import type { BrowserTab } from '../browser-tab.js'

/** A tab's comments, and the element picked for the next one with the page it was picked on. */
export interface TabElementComments {
  target?: { element: BrowserCommentedElement; url: string; documentGeneration: number; page: string }
  comments: BrowserElementComment[]
}

/** A page's address without its fragment, which a reload keeps. */
export const commentPage = (url: string): string => url.split('#', 1)[0]!

/**
 * The element picked for the next comment, while its page is shown. It outlives a reload, such as the one an agent's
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
  const currentTarget = currentCommentTarget(tab)?.element
  if (!currentTarget && !comments.length) return undefined
  return { ...(currentTarget ? { target: currentTarget } : {}), comments: structuredClone(comments) }
}
