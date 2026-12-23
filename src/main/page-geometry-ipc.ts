import type { IpcMainInvokeEvent } from 'electron'
import type { SenderCheck, TypedIpcMain } from './typed-ipc.js'
import type { Browser } from './browser/browser.js'
import { getEmulationFrames, getPageCards } from './browser/page-geometry/page-geometry.js'
import { getSplitDivider } from './browser/window-layout/window-layout.js'
import { EMULATION_FRAME_IPC, PAGE_CARD_IPC, SPLIT_DIVIDER_IPC } from '../shared/ipc/page-geometry.js'

interface PageGeometryIpcHost {
  /** Admits only the main window's shell document, not a detached panel window. */
  assertMainShellSender: SenderCheck
  /**
   * Registers a handler that is refused while saved workspaces are still initializing or failed to start;
   * the three geometry reads are admitted and wait in `runWorkspaceRead` instead.
   */
  handleBrowserIpc: TypedIpcMain['handle']
  /** Checks the sender, then reads once saved workspaces are initialized, dropping the read if its sender navigates away. */
  runWorkspaceRead<T>(event: IpcMainInvokeEvent, assertSender: SenderCheck, read: () => T): Promise<T>
  tabs(): Browser
}

/**
 * Where the shell draws over the pages: the split-view divider and its drag gesture, page cards, and the
 * frames around emulated pages. Dependencies stay lazy because handlers are registered before the window loads.
 */
export function registerPageGeometryIpc(host: PageGeometryIpcHost): void {
  host.handleBrowserIpc(SPLIT_DIVIDER_IPC.get, host.assertMainShellSender, (event) => (
    host.runWorkspaceRead(event, host.assertMainShellSender, () => getSplitDivider(host.tabs()))
  ))
  host.handleBrowserIpc(EMULATION_FRAME_IPC.get, host.assertMainShellSender, (event) => (
    host.runWorkspaceRead(event, host.assertMainShellSender, () => getEmulationFrames(host.tabs()))
  ))
  host.handleBrowserIpc(PAGE_CARD_IPC.get, host.assertMainShellSender, (event) => (
    host.runWorkspaceRead(event, host.assertMainShellSender, () => getPageCards(host.tabs()))
  ))
  host.handleBrowserIpc(SPLIT_DIVIDER_IPC.begin, host.assertMainShellSender, (_event, revision: unknown) => {
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw new TypeError('Invalid split revision')
    return host.tabs().splitDivider.begin(revision)
  })
  host.handleBrowserIpc(SPLIT_DIVIDER_IPC.update, host.assertMainShellSender, (_event, token: unknown, ratio: unknown) => {
    if (typeof token !== 'string' || token.length > 64 || typeof ratio !== 'number' || !Number.isFinite(ratio)) throw new TypeError('Invalid split gesture update')
    return host.tabs().splitDivider.update(token, ratio)
  })
  host.handleBrowserIpc(SPLIT_DIVIDER_IPC.finish, host.assertMainShellSender, (_event, token: unknown, commit: unknown, ratio: unknown) => {
    if (typeof token !== 'string' || token.length > 64 || typeof commit !== 'boolean'
      || (ratio !== undefined && (typeof ratio !== 'number' || !Number.isFinite(ratio)))) throw new TypeError('Invalid split gesture completion')
    return host.tabs().splitDivider.finish(token, commit, ratio as number | undefined)
  })
  host.handleBrowserIpc(SPLIT_DIVIDER_IPC.setRatio, host.assertMainShellSender, (_event, revision: unknown, ratio: unknown) => {
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
      || typeof ratio !== 'number' || !Number.isFinite(ratio)) throw new TypeError('Invalid split divider ratio')
    return host.tabs().splitDivider.setRatio(revision, ratio)
  })
}
