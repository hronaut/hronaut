import type { BrowserWindow } from 'electron'
import { sendTo, type SenderCheck, type TypedIpcMain } from './typed-ipc.js'
import type { PanelWindowRefs } from './windows/panel-window.js'
import { DETACHABLE_PANEL_IDS, PANEL_DOCKS, type DetachablePanelId, type PanelDock } from '../shared/types.js'
import { PANEL_WINDOW_IPC } from '../shared/ipc/panel-window.js'
import { SHELL_IPC } from '../shared/ipc/shell.js'

interface PanelWindowIpcHost {
  /** Admits only the main window's shell document, not a detached panel window. */
  assertMainShellSender: SenderCheck
  assertTrustedSender: SenderCheck
  /** Admits only the detached panel window's shell document. */
  assertPanelShellSender: SenderCheck
  /** Opens the panel in its own window, or shows it in the one already open. */
  openPanelWindow(panel: DetachablePanelId): Promise<void>
  /** Closes the panel window, or keeps one that is still being opened from opening. */
  closePanelWindow(): void
  /**
   * The detached window, the panel it shows and whether it is closing to dock its panel again, so the shell is not
   * told it simply closed; createRuntime creates the record, and the panel window's own module opens and resets it.
   */
  panelWindowRefs: Pick<PanelWindowRefs, 'window' | 'panel' | 'redocking'>
  detachedPanelTitle(panel: DetachablePanelId): string
  mainWindow(): Pick<BrowserWindow, 'isDestroyed' | 'webContents'> | null
  sendToPanelWindow(channel: string, ...args: unknown[]): void
}

function isDetachablePanelId(value: unknown): value is DetachablePanelId {
  return typeof value === 'string' && (DETACHABLE_PANEL_IDS as readonly string[]).includes(value)
}

function isPanelDock(value: unknown): value is PanelDock {
  return typeof value === 'string' && (PANEL_DOCKS as readonly string[]).includes(value)
}

/**
 * The detached panel window: open it, close it, switch its panel and dock the panel again. Dependencies stay
 * lazy because handlers are registered before the window loads.
 */
export function registerPanelWindowIpc(ipcMain: Pick<TypedIpcMain, 'handle'>, host: PanelWindowIpcHost): void {
  ipcMain.handle(PANEL_WINDOW_IPC.open, host.assertMainShellSender, async (_event, panel: unknown) => {
    if (!isDetachablePanelId(panel)) throw new TypeError('Invalid detachable panel')
    await host.openPanelWindow(panel)
  })
  ipcMain.handle(PANEL_WINDOW_IPC.close, host.assertTrustedSender, () => {
    host.closePanelWindow()
  })
  ipcMain.handle(PANEL_WINDOW_IPC.setActive, host.assertPanelShellSender, (_event, panel: unknown) => {
    if (!isDetachablePanelId(panel)) throw new TypeError('Invalid detachable panel')
    host.panelWindowRefs.panel = panel
    host.panelWindowRefs.window?.setTitle(host.detachedPanelTitle(panel))
    if (host.mainWindow() && !host.mainWindow()!.isDestroyed() && !host.mainWindow()!.webContents.isDestroyed()) {
      sendTo(host.mainWindow()!.webContents, PANEL_WINDOW_IPC.activePanel, panel)
    }
  })
  // Bookmark all tabs with Bookmarks in its own window: the name is asked for there, once it shows Bookmarks. Main
  // sends the request after the window has loaded and been told to show Bookmarks, on the same channel as a tab's menu.
  ipcMain.handle(PANEL_WINDOW_IPC.bookmarkAllTabs, host.assertMainShellSender, async (_event, workspaceId: unknown) => {
    if (workspaceId !== null && typeof workspaceId !== 'string') throw new TypeError('Invalid workspace')
    await host.openPanelWindow('bookmarks')
    host.sendToPanelWindow(SHELL_IPC.bookmarkAllTabsRequested, workspaceId)
  })
  ipcMain.handle(PANEL_WINDOW_IPC.redock, host.assertPanelShellSender, (_event, panel: unknown, dock: unknown) => {
    if (!isDetachablePanelId(panel) || !isPanelDock(dock) || dock === 'window') throw new TypeError('Invalid panel redock request')
    host.panelWindowRefs.redocking = true
    if (host.mainWindow() && !host.mainWindow()!.isDestroyed() && !host.mainWindow()!.webContents.isDestroyed()) {
      sendTo(host.mainWindow()!.webContents, PANEL_WINDOW_IPC.redockRequested, { panel, dock })
    }
    host.panelWindowRefs.window?.close()
  })
}
