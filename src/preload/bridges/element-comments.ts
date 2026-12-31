import { ELEMENT_COMMENTS_IPC } from '../../shared/ipc/element-comments.js'
import type { HronautElementCommentsApi } from '../../shared/types.js'
import { invoke } from './ipc.js'

/** window.hronaut's comments for the agent on elements of a tab's page. */
export const elementCommentsApi: HronautElementCommentsApi = {
  pickCommentTarget: (tabId) => invoke(ELEMENT_COMMENTS_IPC.pick, tabId),
  commentOnRequest: (options) => invoke(ELEMENT_COMMENTS_IPC.targetRequest, options),
  dropCommentTarget: (tabId) => invoke(ELEMENT_COMMENTS_IPC.dropTarget, tabId),
  showCommentMarks: (tabId) => invoke(ELEMENT_COMMENTS_IPC.showMarks, tabId),
  addElementComment: (options) => invoke(ELEMENT_COMMENTS_IPC.add, options),
  replyToElementComment: (options) => invoke(ELEMENT_COMMENTS_IPC.reply, options),
  removeElementComment: (options) => invoke(ELEMENT_COMMENTS_IPC.remove, options)
}
