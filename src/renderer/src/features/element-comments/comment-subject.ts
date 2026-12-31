import { commentedRequestLine } from '../../../../shared/element-comments.js'
import type { BrowserCommentSubject } from '../../../../shared/types.js'

type Translate = (key: string, named: Record<string, unknown>) => string

/** What a comment is about, as the panel and its messages name it. */
export function commentSubjectName({ element, request, styles }: BrowserCommentSubject, translate: Translate): string {
  if (request) return commentedRequestLine(request)
  if (styles) return translate('elementComments.styleChanges', { count: styles.length })
  return element.name || element.selector
}
