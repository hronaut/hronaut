import type { WebContents } from 'electron'
import { ELEMENT_COMMENTS_IPC } from '../shared/ipc/element-comments.js'
import type { Browser } from './browser/browser.js'
import {
  addElementComment, commentOnRequest, dropCommentTarget, pickCommentTarget, removeElementComment, replyToAgent
} from './browser/element-comments/element-comments.js'
import { showCommentMarks } from './browser/element-comments/comment-marks.js'
import type { SenderCheck, TypedIpcMain } from './typed-ipc.js'

interface ElementCommentsIpcHost {
  assertTrustedSender: SenderCheck
  /** Registers a handler that is refused while saved workspaces are still initializing or failed to start. */
  handleBrowserIpc: TypedIpcMain['handle']
  tabs(): Browser
}

function optionalTabId(value: unknown): string | undefined {
  if (value !== undefined && typeof value !== 'string') throw new TypeError('Invalid tab ID')
  return value
}

/** The request's fields, each named one a string. */
function commentRequest<Field extends 'id' | 'text' | 'requestId'>(value: unknown, fields: readonly Field[]): { tabId?: string } & Record<Field, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid element comment request')
  const request = value as Record<string, unknown>
  if (fields.some(field => typeof request[field] !== 'string')) throw new TypeError('Invalid element comment request')
  optionalTabId(request.tabId)
  return request as { tabId?: string } & Record<Field, string>
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerElementCommentsIpc(host: ElementCommentsIpcHost): void {
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.pick, host.assertTrustedSender, async (event, tabId: unknown) => {
    const result = await pickCommentTarget(host.tabs(), optionalTabId(tabId))
    // The click left the keyboard in the page, and the person writes the comment next.
    if (!result.canceled && !event.sender.isDestroyed()) event.sender.focus()
    return result
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.dropTarget, host.assertTrustedSender, (_event, tabId: unknown) => {
    dropCommentTarget(host.tabs(), optionalTabId(tabId))
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.targetRequest, host.assertTrustedSender, (_event, value: unknown) => {
    const { tabId, requestId } = commentRequest(value, ['requestId'])
    commentOnRequest(host.tabs(), requestId, tabId)
  })
  const watchedWindows = new WeakSet<WebContents>()
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.showMarks, host.assertTrustedSender, (event, tabId: unknown) => {
    if (tabId !== null && typeof tabId !== 'string') throw new TypeError('Invalid tab ID')
    const shell = event.sender
    const shellId = shell.id
    showCommentMarks(host.tabs(), shellId, tabId)
    if (tabId === null || watchedWindows.has(shell)) return
    watchedWindows.add(shell)
    // A panel's own window that closes, or a shell that reloads, shows no comments any more.
    const hide = (): void => {
      showCommentMarks(host.tabs(), shellId, null)
    }
    shell.on('did-start-loading', hide)
    shell.once('destroyed', hide)
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.add, host.assertTrustedSender, (_event, value: unknown) => {
    const { tabId, text } = commentRequest(value, ['text'])
    addElementComment(host.tabs(), text, tabId)
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.reply, host.assertTrustedSender, (_event, value: unknown) => {
    const { tabId, id, text } = commentRequest(value, ['id', 'text'])
    replyToAgent(host.tabs(), id, text, tabId)
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.remove, host.assertTrustedSender, (_event, value: unknown) => {
    const { tabId, id } = commentRequest(value, ['id'])
    removeElementComment(host.tabs(), id, tabId)
  })
}
