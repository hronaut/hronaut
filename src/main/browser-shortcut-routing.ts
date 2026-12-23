import { pinnedWorkspaceAt } from '../shared/workspace-shortcuts.js'
import type { Browser } from './browser/browser.js'
import type { TakeOverOffers } from './agents/take-over-offers.js'
import type { MainWindowRefs } from './windows/main-window.js'
import type { AgentPresenceSnapshot } from '../shared/agent-presence.js'
import type { BrowserShortcutAction } from '../shared/browser-shortcuts.js'
import { exitPageFullscreen } from './browser/page-fullscreen/page-fullscreen.js'
import { listMcpTabGroups } from './browser/mcp-tab-groups/mcp-tab-groups.js'
import { isHomeTab, shownTabIsHome } from './browser/home-tabs/home-tabs.js'
import { requestShellShortcut } from './windows/shell-key-handoff.js'
import { perBrowser } from './browser/per-browser.js'

/** Whether History is open in the shell, as the shell last said: its key pressed in a page then closes it. */
export const shellHistoryOf = perBrowser(() => ({ shown: false }))

interface BrowserShortcutRoutingHost {
  /** The take over offers, which a page's take over key asks and acts on. */
  takeOvers: Pick<TakeOverOffers, 'available' | 'takeOverFromPage'>
  /** The tab runtime, whose Home tab and workspaces decide which keys a page keeps. */
  tabs(): Browser
  /** The agents in each workspace; a page keeps the agent card key while its workspace has none. */
  agentPresenceSnapshot(): AgentPresenceSnapshot
  /** The main window, whose shell runs a shortcut pressed in a page; read when the key is pressed. */
  mainWindowRefs: Pick<MainWindowRefs, 'window'>
}

/**
 * Browser shortcuts pressed while a page has focus: which of them the page keeps for itself, and handing the others to
 * the shell, or taking the page over when its take over key is pressed there.
 */
export function createBrowserShortcutRouting(host: BrowserShortcutRoutingHost): {
  pageShortcutAvailable(action: BrowserShortcutAction, workspaceId: string | undefined, tabId: string): boolean
  runPageShortcut(action: BrowserShortcutAction, page?: { tabId: string; workspaceId: string | undefined }): void
  runPageNextPane(): void
} {
  /** Whether the browser takes a shortcut pressed in a page; the page keeps the key otherwise. */
  function pageShortcutAvailable(action: BrowserShortcutAction, workspaceId: string | undefined, tabId: string): boolean {
    const browser = host.tabs()
    // Ctrl/Cmd+Shift+O takes the page over only while an agent is working on it; the page keeps it otherwise.
    return action === 'take-over' ? host.takeOvers.available(tabId, workspaceId) !== undefined
      // Ctrl/Cmd+K is a common website key, such as for a site's own search, so websites keep it; Home does not use it.
      : action === 'switch-workspace' ? isHomeTab(browser, tabId)
      // A page keeps a workspace key while there is no workspace for it to go to.
      : action === 'previous-workspace' ? listMcpTabGroups(browser).some((workspace) => workspace.id !== workspaceId)
      : action.startsWith('select-workspace-') ? pinnedWorkspaceAt(listMcpTabGroups(browser), Number(action.slice(-1))) !== undefined
      : action !== 'agent-card' || (workspaceId !== undefined && (host.agentPresenceSnapshot().workspaces[workspaceId]?.length ?? 0) > 0)
  }

  /** Runs a shortcut the browser took from a page, or while trusted chrome covers it: the shell runs all but take over. */
  function runPageShortcut(action: BrowserShortcutAction, page?: { tabId: string; workspaceId: string | undefined }): void {
    // From a page, the key takes over that page's tab, which may not be the one the shell shows.
    if (action === 'take-over' && page) {
      host.takeOvers.takeOverFromPage(page.tabId, page.workspaceId)
      return
    }
    // F6 from a page goes to the next pane, as when the page leaves it to the menu; the shell runs the key from its
    // own window, back to the page.
    if (action === 'focus-next-pane' && page) {
      runPageNextPane()
      return
    }
    // A page in full screen covers the toolbar, the Find bar and the shell's other controls, so it leaves full
    // screen first; zooming keeps it there.
    const browser = host.tabs()
    if (!action.startsWith('zoom-')) exitPageFullscreen(browser)
    if (host.mainWindowRefs.window && !host.mainWindowRefs.window.webContents.isDestroyed()) {
      // History's key closes History while it is open, and the page keeps the keyboard and the keys typed next.
      const closesHistory = action === 'visit-history' && shellHistoryOf(browser).shown
      // The page WebContentsView owns native focus when a website shortcut is
      // pressed. Move it to trusted chrome before the renderer focuses a
      // field, otherwise the DOM selection is visible while typed keys keep
      // going to the website. Bookmark all tabs asks for a collection's name, and History puts the keyboard in its
      // search, as Chrome's History page does.
      if (action === 'find' || action === 'find-next' || action === 'find-previous' || action === 'focus-address'
        || action === 'bookmark-all-tabs' || (action === 'visit-history' && !closesHistory)) {
        host.mainWindowRefs.window.webContents.focus()
      }
      if (closesHistory) requestShellShortcut(host.mainWindowRefs.window.webContents, action, false)
      else requestShellShortcut(host.mainWindowRefs.window.webContents, action)
    }
  }

  /**
   * F6 or Shift+F6 that the page in focus left alone. The next pane is the address bar, as in Chrome. Home has none,
   * and the address bar's keys leave Home for a website tab, so from Home it is Hronaut's window instead.
   */
  function runPageNextPane(): void {
    if (!shownTabIsHome(host.tabs())) {
      runPageShortcut('focus-address')
      return
    }
    const window = host.mainWindowRefs.window
    if (window && !window.webContents.isDestroyed()) window.webContents.focus()
  }

  return { pageShortcutAvailable, runPageShortcut, runPageNextPane }
}
