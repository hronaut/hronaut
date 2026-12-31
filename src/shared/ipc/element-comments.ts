import type { InvokeChannel } from './channel.js'

/**
 * The comments a person leaves for the agent on elements of a tab's page, its requests and their style changes. The shell reads them from the tab's state;
 * these change them. A tab named by no id is the active one.
 */
export const ELEMENT_COMMENTS_IPC = {
  /** Shell → main: lets the person pick the element the next comment is about; resolves whether they picked one. */
  pick: 'browser:element-comment-pick' as InvokeChannel<[tabId?: string], { canceled: boolean }>,
  /** Shell → main: makes a recorded request what the next comment is about. */
  targetRequest: 'browser:element-comment-target-request' as InvokeChannel<[options: { tabId?: string; requestId: string }], void>,
  /** Shell → main: forgets what the next comment is about. */
  dropTarget: 'browser:element-comment-drop-target' as InvokeChannel<[tabId?: string], void>,
  /** Shell → main: the tab whose comments this window shows, so their elements are numbered on the page, or none. */
  showMarks: 'browser:element-comment-show-marks' as InvokeChannel<[tabId: string | null], void>,
  /** Shell → main: comments on the picked element. */
  add: 'browser:element-comment-add' as InvokeChannel<[options: { tabId?: string; text: string }], void>,
  /** Shell → main: answers on a comment, which opens it again when it was resolved. */
  reply: 'browser:element-comment-reply' as InvokeChannel<[options: { tabId?: string; id: string; text: string }], void>,
  /** Shell → main: deletes a comment. */
  remove: 'browser:element-comment-remove' as InvokeChannel<[options: { tabId?: string; id: string }], void>
}
