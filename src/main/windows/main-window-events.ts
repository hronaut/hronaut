import type { BrowserWindow } from 'electron'
import type { AppQuitState } from '../app-lifecycle.js'
import type { createQuitRequest } from '../quit-with-downloads.js'
import type { SettingsState } from '../settings/settings-runtime.js'
import type { TabRuntimeState } from '../tab-runtime-startup.js'
import type { UndoOffers } from '../undo-offers.js'
import type { createAddressSuggestionOverlay } from './address-suggestion-overlay.js'
import type { createMainWindow, MainWindowRefs } from './main-window.js'
import type { PanelWindowRefs } from './panel-window.js'
import type { createShellOverlays } from './shell-overlays.js'
import type { createWindowStatePersistence } from './window-state-persistence.js'

interface MainWindowEventsHost {
  mainWindowRefs: MainWindowRefs
  panelWindowRefs: PanelWindowRefs
  tabRuntime: TabRuntimeState
  settingsState: SettingsState
  appQuitState: AppQuitState
  undoOffers: UndoOffers
  addressSuggestionOverlay: ReturnType<typeof createAddressSuggestionOverlay>
  shellOverlays: ReturnType<typeof createShellOverlays>
  clearWindowControlsScrim: ReturnType<typeof createMainWindow>['clearWindowControlsScrim']
  scheduleWindowStateSave: ReturnType<typeof createWindowStatePersistence>['scheduleSave']
  requestQuit: ReturnType<typeof createQuitRequest>
}

/** Keeps what is drawn over the shell, the split divider and the saved window state in step with the main window. */
export function followMainWindow(window: BrowserWindow, host: MainWindowEventsHost): void {
  const {
    mainWindowRefs, panelWindowRefs, tabRuntime, settingsState, appQuitState, undoOffers, addressSuggestionOverlay,
    clearWindowControlsScrim, scheduleWindowStateSave, requestQuit
  } = host
  const {
    agentCardView, agentCards, shellTooltips, sidebarOverlay, sidebarOverlayView, statusBubble, statusBubbleView,
    toastOverlay, toastOverlayView, tooltipView
  } = host.shellOverlays

  window.on('blur', () => tabRuntime.tabs?.splitDivider.cancel())
  window.webContents.on('render-process-gone', () => {
    tabRuntime.tabs?.splitDivider.cancel()
    clearWindowControlsScrim()
    shellTooltips.hide()
    agentCards.shellReset()
    toastOverlay.shellReset()
    sidebarOverlay.shellReset()
    // Its Undo toast is gone with the shell.
    void undoOffers.end()
  })
  // The previous shell document can still ask for a toast until the new one commits; the new one has none.
  window.webContents.on('did-navigate', () => {
    toastOverlay.shellReset()
    sidebarOverlay.shellReset()
  })
  // A new shell document has no dialog or toast open, whatever the previous one reported.
  window.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) {
      clearWindowControlsScrim()
      shellTooltips.hide()
      agentCards.shellReset()
      toastOverlay.shellReset()
      sidebarOverlay.shellReset()
      void undoOffers.end()
    }
  })
  // A tooltip belongs beside a control that just moved, or in a window that is no longer in front.
  for (const change of ['blur', 'resize', 'minimize', 'hide', 'enter-full-screen', 'leave-full-screen'] as const) {
    window.on(change as 'blur', () => shellTooltips.hide())
    // The card belongs under an avatar that may have moved, in a window that is in front.
    window.on(change as 'blur', () => agentCards.dismiss())
  }
  window.on('resize', () => tabRuntime.tabs?.layout())
  // A capture while the window is minimized hands the page back to layout, which hides it there. Restoring shows it again.
  window.on('restore', () => tabRuntime.tabs?.layout())
  // The toast stays at the bottom of the page area, which moves with the window's size.
  for (const change of ['resize', 'maximize', 'unmaximize', 'restore', 'show', 'enter-full-screen', 'leave-full-screen'] as const) {
    window.on(change as 'resize', () => toastOverlay.relayout())
    // The rail opened over the page runs down to the window's bottom edge, and comes down over a page in full screen.
    window.on(change as 'resize', () => sidebarOverlay.relayout())
  }
  // The rail opened over the page belongs to a window in front; the shell opens it again when the pointer comes back.
  window.on('blur', () => sidebarOverlay.dismiss('blur'))
  for (const change of ['minimize', 'hide'] as const) {
    window.on(change as 'minimize', () => sidebarOverlay.dismiss('window'))
    // The link under the pointer is no longer pointed at; the next one shows its own bubble.
    window.on(change as 'minimize', () => statusBubble.hide())
  }
  window.on('resize', scheduleWindowStateSave)
  window.on('move', scheduleWindowStateSave)
  window.on('maximize', scheduleWindowStateSave)
  window.on('unmaximize', scheduleWindowStateSave)
  window.on('enter-full-screen', scheduleWindowStateSave)
  window.on('leave-full-screen', scheduleWindowStateSave)
  window.on('close', (event) => {
    if (!appQuitState.quitting && settingsState.current.hideInTray) {
      event.preventDefault()
      panelWindowRefs.window?.hide()
      mainWindowRefs.window?.hide()
      return
    }
    if (!appQuitState.quitting) {
      event.preventDefault()
      requestQuit()
    }
  })
  window.on('closed', () => {
    if (panelWindowRefs.window && !panelWindowRefs.window.isDestroyed()) panelWindowRefs.window.close()
    addressSuggestionOverlay.mainWindowClosed()
    shellTooltips.hide()
    tooltipView.close()
    agentCards.hide()
    agentCardView.close()
    toastOverlay.hide()
    toastOverlayView.close()
    sidebarOverlay.shellReset()
    sidebarOverlayView.close()
    statusBubble.hide()
    statusBubbleView.close()
    mainWindowRefs.controlsScrim = null
    mainWindowRefs.window = null
  })
}
