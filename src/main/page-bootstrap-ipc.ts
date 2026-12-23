import type { IpcMainEvent } from 'electron'
import type { TypedIpcMain } from './typed-ipc.js'
import type { PageBootstrap } from '../shared/page-bootstrap.js'
import type { Browser } from './browser/browser.js'
import { reactInspectionBootstrap } from './browser/react-inspection/browser-react-inspection.js'
import { PAGE_IPC } from '../shared/ipc/page.js'

interface PageBootstrapIpcHost {
  ipcMain: Pick<TypedIpcMain, 'onSync'>
  tabs(): Browser
}

/** Any website may ask, but only from its tab's own document, never from a frame in it. */
function fromTopLevelDocument(event: IpcMainEvent): boolean {
  return event.senderFrame !== null && event.senderFrame === event.sender.mainFrame
}

/**
 * Answers the page preload of each new top-level HTTP(S) document, before its
 * scripts run, with what Hronaut installs in it: React inspection when it is on
 * for the tab, and the fixed Date staged for its tab and origin. One answer
 * holds both, since the page waits for it while the main process may be busy
 * with many pages loading. Embedded frames are never answered with either.
 */
export function registerPageBootstrapIpc(host: PageBootstrapIpcHost): void {
  const nothing: PageBootstrap = { reactInspection: { enabled: false }, fixedDate: { enabled: false } }
  host.ipcMain.onSync(PAGE_IPC.bootstrap, fromTopLevelDocument, nothing, (event) => {
    const tabs = host.tabs()
    return {
      reactInspection: reactInspectionBootstrap(tabs, event.sender),
      fixedDate: tabs.fixedDateController.bootstrap(event.sender, event.senderFrame!.origin)
    }
  })
}
