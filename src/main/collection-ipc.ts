import type { IpcMainInvokeEvent } from 'electron'
import type { SenderCheck, TypedIpcMain } from './typed-ipc.js'
import type { BookmarkStore, RemovedBookmark, RemovedCollection } from './bookmarks-history/bookmark-store.js'
import type { HistoryStore } from './bookmarks-history/history-store.js'
import type { Browser } from './browser/browser.js'
import type { BookmarkCollectionSnapshot, BrowserBookmark, BrowserHistoryEntry } from '../shared/types.js'
import { isHronautHomeUrl } from '../shared/home-url.js'
import { BOOKMARKS_IPC, BOOKMARK_COLLECTIONS_IPC } from '../shared/ipc/bookmarks.js'
import { DOWNLOADS_IPC } from '../shared/ipc/downloads.js'
import { HISTORY_IPC } from '../shared/ipc/history.js'
import type { InvokeChannel } from '../shared/ipc/channel.js'
import type { SiteIcons } from '../shared/site-icons.js'

interface CollectionIpcHost {
  /** Admits the shell while saved workspaces are still restored, which its reads wait for; the changes are refused then. */
  assertReadSender: SenderCheck
  runRead<T>(event: IpcMainInvokeEvent, read: () => T): Promise<T>
  assertTrustedSender: SenderCheck
  bookmarks(): Pick<BookmarkStore, 'list' | 'add' | 'addIfMissing' | 'rename' | 'updateDestination' | 'removeRestorably' | 'collectionSnapshot' | 'createCollection' | 'renameCollection' | 'removeCollection' | 'assignCollection' | 'bookmarkTabs'>
  /** The open tabs, in the tab strip's order. */
  tabs(): readonly { url: string; title: string; mcpGroupId?: string }[]
  /** The person removed a bookmark from Hronaut's own controls; Undo can put it back. */
  bookmarkRemoved?(removed: RemovedBookmark): void
  /** The person removed a collection; Undo can put it back. */
  collectionRemoved?(removed: RemovedCollection): void
  history(): Pick<HistoryStore, 'list' | 'remove' | 'clear'>
  /** The icons tabs showed for the pages in the history and bookmarks. */
  siteIcons(): SiteIcons
  /** The person cleared their history, so anything else that names visited pages goes too. */
  historyCleared?(): void
  /** The person removed one page from their history, so anything else that names it goes too. */
  historyEntryRemoved?(url: string): void
  downloads(): { downloadController: Pick<Browser['downloadController'], 'listDownloads' | 'listDownloadsCheckingFiles' | 'removeFinishedDownload' | 'manageDownloads' | 'showDownloadInFolder' | 'startDownloadDrag'> }
  publishBookmarks(): BrowserBookmark[]
  publishVisitHistory(): BrowserHistoryEntry[]
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerCollectionIpc(ipcMain: Pick<TypedIpcMain, 'handle'>, host: CollectionIpcHost): void {
  // Files are checked only when asked, as when the Downloads panel opens, not by the shell's list at startup.
  ipcMain.handle(DOWNLOADS_IPC.list, host.assertReadSender, (event, checkFiles: unknown) => host.runRead(event, () => (
    checkFiles === true ? host.downloads().downloadController.listDownloadsCheckingFiles() : host.downloads().downloadController.listDownloads()
  )))
  for (const action of ['cancel', 'pause', 'resume', 'retry'] as const) {
    ipcMain.handle(DOWNLOADS_IPC[action], host.assertTrustedSender, (_event, downloadId: unknown) => {
      if (typeof downloadId !== 'string') throw new TypeError('Invalid download ID')
      return host.downloads().downloadController.manageDownloads(action, downloadId)
    })
  }
  ipcMain.handle(DOWNLOADS_IPC.removeFinished, host.assertTrustedSender, (_event, downloadId: unknown) => {
    if (typeof downloadId !== 'string' || !downloadId) throw new TypeError('Invalid download ID')
    return host.downloads().downloadController.removeFinishedDownload(downloadId)
  })
  ipcMain.handle(DOWNLOADS_IPC.clearFinished, host.assertTrustedSender, () => {
    return host.downloads().downloadController.manageDownloads('clear')
  })
  ipcMain.handle(DOWNLOADS_IPC.showInFolder, host.assertTrustedSender, async (_event, downloadId: unknown) => {
    if (typeof downloadId !== 'string') throw new TypeError('Invalid download ID')
    await host.downloads().downloadController.showDownloadInFolder(downloadId)
  })
  // The person drags a completed download out of the panel, so the drag starts from the window it is in.
  ipcMain.handle(DOWNLOADS_IPC.startDrag, host.assertTrustedSender, async (event, downloadId: unknown) => {
    if (typeof downloadId !== 'string') throw new TypeError('Invalid download ID')
    await host.downloads().downloadController.startDownloadDrag(downloadId, event.sender)
  })
  ipcMain.handle(BOOKMARKS_IPC.list, host.assertReadSender, (event) => host.runRead(event, () => host.bookmarks().list()))
  ipcMain.handle(BOOKMARKS_IPC.add, host.assertTrustedSender, async (_event, url: unknown, title: unknown, collectionId: unknown) => {
    if (typeof url !== 'string' || typeof title !== 'string' || (collectionId !== undefined && typeof collectionId !== 'string')) {
      throw new TypeError('Invalid bookmark')
    }
    await host.bookmarks().add({ url, title, ...(collectionId === undefined ? {} : { collectionId }) })
    return host.publishBookmarks()
  })
  ipcMain.handle(BOOKMARKS_IPC.addIfMissing, host.assertTrustedSender, async (_event, url: unknown, title: unknown) => {
    if (typeof url !== 'string' || typeof title !== 'string') throw new TypeError('Invalid bookmark')
    await host.bookmarks().addIfMissing({ url, title })
    return host.publishBookmarks()
  })
  ipcMain.handle(BOOKMARKS_IPC.rename, host.assertTrustedSender, async (_event, id: unknown, title: unknown) => {
    if (typeof id !== 'string' || typeof title !== 'string') throw new TypeError('Invalid bookmark update')
    await host.bookmarks().rename(id, title)
    return host.publishBookmarks()
  })
  ipcMain.handle(BOOKMARKS_IPC.updateDestination, host.assertTrustedSender, async (_event, id: unknown, url: unknown) => {
    if (typeof id !== 'string' || typeof url !== 'string') throw new TypeError('Invalid bookmark destination update')
    await host.bookmarks().updateDestination(id, url)
    return host.publishBookmarks()
  })
  ipcMain.handle(BOOKMARKS_IPC.remove, host.assertTrustedSender, async (_event, id: unknown) => {
    if (typeof id !== 'string') throw new TypeError('Invalid bookmark ID')
    const removed = await host.bookmarks().removeRestorably(id)
    const bookmarks = host.publishBookmarks()
    if (removed) host.bookmarkRemoved?.(removed)
    return bookmarks
  })
  ipcMain.handle(BOOKMARK_COLLECTIONS_IPC.list, host.assertReadSender, (event) => host.runRead(event, () => host.bookmarks().collectionSnapshot()))
  for (const action of ['create', 'rename', 'remove', 'assign'] as const) {
    // The four channels take different arguments and all answer with the collections.
    const channel: InvokeChannel<unknown[], BookmarkCollectionSnapshot> = BOOKMARK_COLLECTIONS_IPC[action]
    ipcMain.handle(channel, host.assertTrustedSender, async (_event, first: unknown, second: unknown) => {
      if (typeof first !== 'string'
        || (action === 'rename' && typeof second !== 'string')
        || (action === 'assign' && second !== null && typeof second !== 'string')) {
        throw new TypeError('Invalid bookmark collection arguments')
      }
      const store = host.bookmarks()
      let removed: RemovedCollection | undefined
      if (action === 'create') await store.createCollection(first)
      else if (action === 'rename') await store.renameCollection(first, second as string)
      else if (action === 'remove') removed = await store.removeCollection(first)
      else await store.assignCollection(first, second as string | null)
      host.publishBookmarks()
      if (removed) host.collectionRemoved?.(removed)
      return store.collectionSnapshot()
    })
  }
  // Bookmark all tabs: main reads the tabs, so the window names only whose and what to call the collection.
  ipcMain.handle(BOOKMARK_COLLECTIONS_IPC.bookmarkTabs, host.assertTrustedSender, async (_event, workspaceId: unknown, name: unknown) => {
    if ((workspaceId !== null && typeof workspaceId !== 'string') || typeof name !== 'string') {
      throw new TypeError('Invalid bookmark collection arguments')
    }
    const store = host.bookmarks()
    // The workspace's tabs, or the tabs in no workspace for null; Home is not one of them.
    const tabs = host.tabs().filter(tab => (tab.mcpGroupId ?? null) === workspaceId && !isHronautHomeUrl(tab.url))
    const result = await store.bookmarkTabs(name, tabs.map(tab => ({ url: tab.url, title: tab.title })))
    host.publishBookmarks()
    return { snapshot: store.collectionSnapshot(), result }
  })
  ipcMain.handle(HISTORY_IPC.list, host.assertReadSender, (event) => host.runRead(event, () => host.history().list()))
  ipcMain.handle(HISTORY_IPC.siteIcons, host.assertReadSender, (event) => host.runRead(event, () => host.siteIcons()))
  ipcMain.handle(HISTORY_IPC.remove, host.assertTrustedSender, async (_event, id: unknown) => {
    if (typeof id !== 'string') throw new TypeError('Invalid history entry ID')
    const removed = await host.history().remove(id)
    if (removed) host.historyEntryRemoved?.(removed.url)
    return host.publishVisitHistory()
  })
  ipcMain.handle(HISTORY_IPC.clear, host.assertTrustedSender, async () => {
    await host.history().clear()
    host.historyCleared?.()
    return host.publishVisitHistory()
  })
}
