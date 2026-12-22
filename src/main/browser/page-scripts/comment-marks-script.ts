import { pageScript } from '../../../shared/page-script.js'
import { commentMarksInPage, type PageCommentMark } from './comment-marks.page.js'

export type { PageCommentMark } from './comment-marks.page.js'

const FOLLOW_MS = 250

/** Marks the comments' elements on the page with their numbers; none take the marks off. */
export function commentMarksScript(marks: PageCommentMark[]): string {
  return pageScript(commentMarksInPage, marks, '#6757e8', '#ffffff', FOLLOW_MS)
}
