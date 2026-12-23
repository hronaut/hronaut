import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import { ReleaseHistoryService } from './release-history.js'
import type { AppUpdateState } from '../../shared/types.js'
import { UPDATES_IPC } from '../../shared/ipc/updates.js'

interface UpdatesIpcHost {
  assertTrustedSender: SenderCheck
  /** The current update state; read on every use because each update replaces the object. */
  updateState(): AppUpdateState
  checkForUpdates(): Promise<AppUpdateState>
  downloadUpdate(): Promise<AppUpdateState>
  installDownloadedUpdate(): Promise<boolean>
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerUpdatesIpc(ipcMain: Pick<TypedIpcMain, 'handle'>, host: UpdatesIpcHost): void {
  const releaseHistoryService = new ReleaseHistoryService()
  ipcMain.handle(UPDATES_IPC.getState, host.assertTrustedSender, () => { return { ...host.updateState() } })
  ipcMain.handle(UPDATES_IPC.getReleaseHistory, host.assertTrustedSender, (_event, page: unknown, bypassCache: unknown) => {
    if (typeof page !== 'number' || typeof bypassCache !== 'boolean') {
      throw new TypeError('Invalid release history request.')
    }
    return releaseHistoryService.getPage(page, bypassCache)
  })
  ipcMain.handle(UPDATES_IPC.check, host.assertTrustedSender, () => { return host.checkForUpdates() })
  ipcMain.handle(UPDATES_IPC.download, host.assertTrustedSender, () => { return host.downloadUpdate() })
  ipcMain.handle(UPDATES_IPC.install, host.assertTrustedSender, () => { return host.installDownloadedUpdate() })
}
