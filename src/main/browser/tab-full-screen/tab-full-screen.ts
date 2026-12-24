import type { WebContents } from 'electron'
import type { FullScreenEdge } from '../../../shared/full-screen-edge.js'
import { SHELL_IPC } from '../../../shared/ipc/shell.js'
import { sendTo } from '../../typed-ipc.js'
import type { BrowserTab } from '../browser-tab.js'
import type { Browser } from '../browser.js'
import { perBrowser } from '../per-browser.js'
import { focusActivePage } from '../trusted-chrome-focus/trusted-chrome-focus.js'
import { pagesFillScreen } from '../window-layout/content-area.js'

interface TabFullScreenState {
  /** The person asked for the tab in full screen and the window is still going there. */
  entering: boolean
  /** The window edge the pointer rests on over a page that fills the screen, as the shell last heard. */
  edge: FullScreenEdge
}

const tabFullScreenOf = perBrowser((): TabFullScreenState => ({ entering: false, edge: null }))

/** How close to the window's edge the pointer counts as on it, in window pixels: a screen's edge stops it there. */
const EDGE_REACH = 2

function tellShell(browser: Browser, on: boolean): void {
  if (browser.window.webContents.isDestroyed()) return
  sendTo(browser.window.webContents, SHELL_IPC.tabFullScreenChanged, on)
  // The page has the screen, so it has the keyboard too, such as for scrolling.
  if (on) focusActivePage(browser, browser.window.webContents)
}

/**
 * Puts the window in full screen for the page in view, whose shell then hides the tabs and the toolbar, or takes the
 * window out of full screen. The shell hears of it once the window is in full screen, so a window manager that refuses
 * it leaves everything as it was.
 */
export function setTabFullScreen(browser: Browser, on: boolean): void {
  if (browser.destroyed || browser.window.isDestroyed()) return
  if (on && browser.window.isFullScreen()) {
    tellShell(browser, true)
    return
  }
  tabFullScreenOf(browser).entering = on
  browser.window.setFullScreen(on)
}

/** What the full screen key does: as in Chrome, the page in view gets the whole screen, or any full screen ends. */
export function toggleTabFullScreen(browser: Browser): void {
  setTabFullScreen(browser, !browser.window.isFullScreen())
}

/** Tells the shell when the window enters full screen for the tab, and when it leaves full screen for any reason. */
export function watchTabFullScreen(browser: Browser): void {
  browser.window.on('enter-full-screen', () => {
    if (browser.destroyed || browser.window.isDestroyed()) return
    if (tabFullScreenOf(browser).entering) tellShell(browser, true)
    tabFullScreenOf(browser).entering = false
  })
  browser.window.on('leave-full-screen', () => {
    if (browser.destroyed || browser.window.isDestroyed()) return
    tabFullScreenOf(browser).entering = false
    tabFullScreenOf(browser).edge = null
    tellShell(browser, false)
    // The window may report its size before it reports that it left full screen.
    browser.layout()
  })
}

/**
 * Tells the shell when the person's pointer is on the window's top or left edge over a page that fills the screen: the
 * page covers the shell there, which otherwise hears nothing to bring its tabs and toolbar back for. An agent's pointer
 * does not count. Once the bars show, the page has moved from under the pointer, which is no leaving of the edge.
 */
export function attachFullScreenEdgeEvents(browser: Browser, tab: BrowserTab, webContents: WebContents): void {
  webContents.on('before-mouse-event', (_event, mouse) => {
    const state = tabFullScreenOf(browser)
    if (mouse.type !== 'mouseMove' && mouse.type !== 'mouseLeave') return
    const fills = pagesFillScreen(browser)
    if ((!fills && !state.edge) || browser.agentInputWebContents.has(webContents.id)) return
    if (mouse.type === 'mouseLeave' && !fills) return
    const { x, y } = tab.view.getBounds()
    const edge = !fills || mouse.type === 'mouseLeave' ? null
      : y + mouse.y < EDGE_REACH ? 'top'
      : x + mouse.x < EDGE_REACH ? 'left'
      : null
    if (edge === state.edge) return
    state.edge = edge
    if (!browser.window.webContents.isDestroyed()) sendTo(browser.window.webContents, SHELL_IPC.fullScreenEdge, edge)
  })
}
