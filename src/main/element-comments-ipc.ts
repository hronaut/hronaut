import type { IpcMainInvokeEvent, WebContents } from 'electron'
import { ELEMENT_COMMENTS_IPC } from '../shared/ipc/element-comments.js'
import type { Browser } from './browser/browser.js'
import { addElementComment, dropCommentTarget, pickCommentTarget, removeElementComment, replyToAgent } from './browser/element-comments/element-comments.js'
import { showCommentMarks } from './browser/element-comments/comment-marks.js'
import type { TypedIpcMain } from './typed-ipc.js'

interface ElementCommentsIpcHost {
  assertTrustedSender(event: IpcMainInvokeEvent): void
  /** Registers a handler that is refused while saved workspaces are still initializing or failed to start. */
  handleBrowserIpc: TypedIpcMain['handle']
  tabs(): Browser | null
}

function optionalTabId(value: unknown): string | undefined {
  if (value !== undefined && typeof value !== 'string') throw new TypeError('Invalid tab ID')
  return value
}

/** The request's fields, each named one a string. */
function commentRequest<Field extends 'id' | 'text'>(value: unknown, fields: readonly Field[]): { tabId?: string } & Record<Field, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid element comment request')
  const request = value as Record<string, unknown>
  if (fields.some(field => typeof request[field] !== 'string')) throw new TypeError('Invalid element comment request')
  optionalTabId(request.tabId)
  return request as { tabId?: string } & Record<Field, string>
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerElementCommentsIpc(host: ElementCommentsIpcHost): void {
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.pick, async (event, tabId: unknown) => {
    host.assertTrustedSender(event)
    const result = await pickCommentTarget(host.tabs()!, optionalTabId(tabId))
    // The click left the keyboard in the page, and the person writes the comment next.
    if (!result.canceled && !event.sender.isDestroyed()) event.sender.focus()
    return result
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.dropTarget, (event, tabId: unknown) => {
    host.assertTrustedSender(event)
    dropCommentTarget(host.tabs()!, optionalTabId(tabId))
  })
  const watchedWindows = new WeakSet<WebContents>()
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.showMarks, (event, tabId: unknown) => {
    host.assertTrustedSender(event)
    if (tabId !== null && typeof tabId !== 'string') throw new TypeError('Invalid tab ID')
    const shell = event.sender
    const shellId = shell.id
    showCommentMarks(host.tabs()!, shellId, tabId)
    if (tabId === null || watchedWindows.has(shell)) return
    watchedWindows.add(shell)
    // A panel's own window that closes, or a shell that reloads, shows no comments any more.
    const hide = (): void => {
      const browser = host.tabs()
      if (browser) showCommentMarks(browser, shellId, null)
    }
    shell.on('did-start-loading', hide)
    shell.once('destroyed', hide)
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.add, (event, value: unknown) => {
    host.assertTrustedSender(event)
    const { tabId, text } = commentRequest(value, ['text'])
    addElementComment(host.tabs()!, text, tabId)
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.reply, (event, value: unknown) => {
    host.assertTrustedSender(event)
    const { tabId, id, text } = commentRequest(value, ['id', 'text'])
    replyToAgent(host.tabs()!, id, text, tabId)
  })
  host.handleBrowserIpc(ELEMENT_COMMENTS_IPC.remove, (event, value: unknown) => {
    host.assertTrustedSender(event)
    const { tabId, id } = commentRequest(value, ['id'])
    removeElementComment(host.tabs()!, id, tabId)
  })
}
