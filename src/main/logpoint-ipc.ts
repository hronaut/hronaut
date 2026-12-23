import type { SenderCheck, TypedIpcMain } from './typed-ipc.js'
import type { Browser } from './browser/browser.js'
import { stopLogpoints } from './browser/logpoints/browser-logpoints.js'
import { LOGPOINTS_IPC } from '../shared/ipc/logpoints.js'

interface LogpointIpcHost {
  assertTrustedSender: SenderCheck
  /** Registers a handler that is refused while saved workspaces are still initializing or failed to start. */
  handleBrowserIpc: TypedIpcMain['handle']
  tabs(): Browser
}

/** The address bar's stop for an agent's logpoints. Dependencies stay lazy because handlers are registered before the window loads. */
export function registerLogpointIpc(host: LogpointIpcHost): void {
  host.handleBrowserIpc(LOGPOINTS_IPC.stop, host.assertTrustedSender, (_event, tabId: unknown) => {
    if (typeof tabId !== 'string') throw new TypeError('Invalid logpoint tab')
    return stopLogpoints(host.tabs(), tabId)
  })
}
