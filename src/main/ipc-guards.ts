import { app, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import type { IpcHandler, SenderCheck, TypedIpcMain } from './typed-ipc.js'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { WorkspaceStartupState } from './workspace-startup.js'
import type { WorkspaceStartupReads } from './workspace-startup-reads.js'
import type { MainWindowRefs } from './windows/main-window.js'
import type { PanelWindowRefs } from './windows/panel-window.js'
import { isHronautHomeUrl } from '../shared/home-url.js'
import { LocalizedError } from './localized-error.js'
import { isLoopbackHost } from '../shared/mcp-network.js'
import { EMULATION_FRAME_IPC, PAGE_CARD_IPC, SPLIT_DIVIDER_IPC } from '../shared/ipc/page-geometry.js'
import { TABS_IPC } from '../shared/ipc/tabs.js'
import type { InvokeChannel } from '../shared/ipc/channel.js'

/** The trusted shell document: the development server on a loopback host, or the packaged renderer file. */
export function trustedShellUrl(): string {
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL)
    if (url.protocol !== 'http:' || !isLoopbackHost(url.hostname)) {
      throw new Error('ELECTRON_RENDERER_URL must use HTTP on a loopback host')
    }
    return url.href
  }
  return pathToFileURL(join(__dirname, '../renderer/index.html')).href
}

/** Whether a frame's address is the expected trusted page, with or without a fragment. */
export function trustedUrlMatches(actual: string | undefined, expected: string): boolean {
  return Boolean(actual && (actual === expected || actual.startsWith(`${expected}#`)))
}

interface IpcGuardsHost {
  /** Registers invoke handlers; the browser IPC helper wraps each one in the readiness check. */
  ipcMain: Pick<TypedIpcMain, 'handle'>
  /** How far the saved workspaces got: every check rejects once they failed, and reads wait while they initialize. */
  workspaceStartup: WorkspaceStartupState
  /** The main window, whose shell document the main and trusted checks admit; read on every check. */
  mainWindowRefs: Pick<MainWindowRefs, 'window'>
  /** The detached panel window and the document it loaded, which the panel and trusted checks admit. */
  panelWindowRefs: Pick<PanelWindowRefs, 'window' | 'url'>
  /** Holds workspace reads that arrive while saved workspaces initialize, until they can run or must fail. */
  workspaceStartupReads: Pick<WorkspaceStartupReads, 'run'>
}

/**
 * The checks trusted IPC channels run before their handlers: which shell document sent the message, the main window's or the detached
 * panel window's, and whether saved workspaces are ready for browser changes. Readiness is separate from sender
 * trust; each register*Ipc module names the check of every channel it registers.
 */
export function createIpcGuards(host: IpcGuardsHost): {
  assertTrustedShellSender(event: IpcMainInvokeEvent | IpcMainEvent): undefined
  isShellWindowSender(event: IpcMainInvokeEvent | IpcMainEvent): boolean
  isMainShellSender(event: IpcMainInvokeEvent | IpcMainEvent): boolean
  assertMainShellSender(event: IpcMainInvokeEvent | IpcMainEvent): undefined
  acceptMainShellMessage(event: IpcMainEvent): boolean
  assertPanelShellSender(event: IpcMainInvokeEvent | IpcMainEvent): undefined
  isHronautPageSender(event: IpcMainInvokeEvent): boolean
  assertWorkspaceInitialized(): void
  assertInitializedMainShellSender(event: IpcMainInvokeEvent): undefined
  assertInitializedTrustedShellSender(event: IpcMainInvokeEvent): undefined
  runWorkspaceRead<T>(event: IpcMainInvokeEvent, assertSender: SenderCheck, read: () => T): Promise<T>
  handleBrowserIpc: TypedIpcMain['handle']
} {
  /**
   * Whether a message came from the shell of the main window or of the detached panel, whether or not saved workspaces
   * started; for answers that must still arrive when they did not, such as to a dialog shown while they initialized.
   */
  function isShellWindowSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
    const actual = event.senderFrame?.url
    const fromMain = Boolean(host.mainWindowRefs.window && event.sender === host.mainWindowRefs.window.webContents && trustedUrlMatches(actual, trustedShellUrl()))
    const fromPanel = Boolean(host.panelWindowRefs.window
      && host.panelWindowRefs.url
      && event.sender === host.panelWindowRefs.window.webContents
      && trustedUrlMatches(actual, host.panelWindowRefs.url))
    return fromMain || fromPanel
  }

  function assertTrustedShellSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): undefined {
    if (host.workspaceStartup.failure) throw host.workspaceStartup.failure
    if (!isShellWindowSender(event)) throw new Error('Rejected IPC from an untrusted renderer')
  }

  /** Whether a message came from the main window's shell document, whether or not saved workspaces started. */
  function isMainShellSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
    const actual = event.senderFrame?.url
    return Boolean(host.mainWindowRefs.window && event.sender === host.mainWindowRefs.window.webContents && trustedUrlMatches(actual, trustedShellUrl()))
  }

  function assertMainShellSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): undefined {
    if (host.workspaceStartup.failure) throw host.workspaceStartup.failure
    if (!isMainShellSender(event)) throw new Error('Rejected IPC from a non-primary renderer')
  }

  /**
   * Admits a message the main window's shell sends without waiting for an answer. Once saved workspaces failed to start
   * every message is dropped, since an error would reach nobody; before that another sender still throws.
   */
  function acceptMainShellMessage(event: Electron.IpcMainEvent): boolean {
    if (host.workspaceStartup.failure) return false
    assertMainShellSender(event)
    return true
  }

  function assertPanelShellSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): undefined {
    if (host.workspaceStartup.failure) throw host.workspaceStartup.failure
    const actual = event.senderFrame?.url
    if (!host.panelWindowRefs.window || !host.panelWindowRefs.url || event.sender !== host.panelWindowRefs.window.webContents || !trustedUrlMatches(actual, host.panelWindowRefs.url)) {
      throw new Error('Rejected IPC from a non-panel renderer')
    }
  }

  /** Whether a message came from one of Hronaut's own pages: the shell of either window, or Home. Never throws. */
  function isHronautPageSender(event: Electron.IpcMainInvokeEvent): boolean {
    try {
      return isShellWindowSender(event) || isHronautHomeUrl(event.senderFrame?.url)
    } catch {
      return false
    }
  }

  // Readiness is separate from sender trust. Never admit browser mutations into
  // the partially initialized model, including while metadata IO is pending.
  function assertWorkspaceInitialized(): void {
    if (host.workspaceStartup.failure) throw host.workspaceStartup.failure
    if (host.workspaceStartup.initialization) throw new LocalizedError('appErrors.startup.initializing')
    if (!host.workspaceStartup.initialized) throw new LocalizedError('appErrors.startup.unavailable')
  }

  function assertInitializedMainShellSender(event: Electron.IpcMainInvokeEvent): undefined {
    assertMainShellSender(event)
    assertWorkspaceInitialized()
  }

  function assertInitializedTrustedShellSender(event: Electron.IpcMainInvokeEvent): undefined {
    assertTrustedShellSender(event)
    assertWorkspaceInitialized()
  }

  function runWorkspaceRead<T>(event: Electron.IpcMainInvokeEvent, assertSender: SenderCheck, read: () => T): Promise<T> {
    return host.workspaceStartupReads.run(event, host.workspaceStartup.initialization, () => assertSender(event), assertWorkspaceInitialized, read)
  }

  /**
   * The reads handleBrowserIpc admits while saved workspaces are restored, each waiting for the restore in
   * runWorkspaceRead; it refuses every other channel until then.
   */
  const admittedDuringRestore: readonly string[] = [
    TABS_IPC.getState, SPLIT_DIVIDER_IPC.get, EMULATION_FRAME_IPC.get, PAGE_CARD_IPC.get
  ]

  function handleBrowserIpc<Args extends unknown[], Result>(
    channel: InvokeChannel<Args, Result>, sender: SenderCheck, listener: NoInfer<IpcHandler<Result>>
  ): void {
    host.ipcMain.handle(channel, sender, (event, ...args) => {
      if (host.workspaceStartup.failure) throw host.workspaceStartup.failure
      if (!admittedDuringRestore.includes(channel)) assertWorkspaceInitialized()
      return listener(event, ...args)
    })
  }

  return {
    assertTrustedShellSender,
    isShellWindowSender,
    isMainShellSender,
    assertMainShellSender,
    acceptMainShellMessage,
    assertPanelShellSender,
    isHronautPageSender,
    assertWorkspaceInitialized,
    assertInitializedMainShellSender,
    assertInitializedTrustedShellSender,
    runWorkspaceRead,
    handleBrowserIpc
  }
}
