import type { BrowserCommentedElement, BrowserElementComment, BrowserElementComments } from '../../../shared/types/element-comments.js'
import type { BrowserTab } from '../browser-tab.js'

/** A tab's comments, and the element picked for the next one with the document it was picked in. */
export interface TabElementComments {
  target?: { element: BrowserCommentedElement; url: string; documentGeneration: number }
  comments: BrowserElementComment[]
}

/** A tab's comments as its state shows them. An element picked on an earlier document is gone with it. */
export function elementCommentsState(tab: BrowserTab): BrowserElementComments | undefined {
  const { target, comments = [] } = tab.elementComments ?? {}
  const currentTarget = target?.documentGeneration === tab.documentGeneration ? target.element : undefined
  if (!currentTarget && !comments.length) return undefined
  return { ...(currentTarget ? { target: currentTarget } : {}), comments: structuredClone(comments) }
}
