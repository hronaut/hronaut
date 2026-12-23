import type { AgentServicesState } from './agent-services.js'
import type { BookmarksAndHistoryState } from './bookmarks-history/bookmarks-and-history.js'
import type { McpRuntimeState } from './mcp-runtime/mcp-runtime.js'
import type { Browser } from './browser/browser.js'
import type { WorkspaceStartupState } from './workspace-startup.js'
import type { UndoOffers } from './undo-offers.js'
import type { WalletRuntimeState } from './wallet/runtime.js'
import { destroyBrowser } from './browser/browser-lifecycle/destroy-browser.js'
import { drainWorkspaceOperations, flushWorkspaceProfiles, flushBrowserForQuit } from './browser/quit-flush/quit-flush.js'
import { stopTabLabelEdits } from './browser/tab-labels/tab-labels.js'
import { finishFileSaves } from './file-saves.js'

interface RuntimeShutdownHost {
  /** The tab runtime, whose label edits stop, operations drain and state is flushed; destroyed last. */
  browser: Browser
  /** Whether the saved workspaces are up, which ends as the tab runtime is destroyed. */
  workspaceStartup: Pick<WorkspaceStartupState, 'initialized'>
  /** The MCP listener, cleared as shutdown starts and stopped first. */
  mcpRuntime: Pick<McpRuntimeState, 'server'>
  /** The wallets, whose broker shuts down once the tab runtime drained; disposed and cleared last. */
  walletRuntime: Pick<WalletRuntimeState, 'service' | 'broker'>
  /** The visit history and the pages' icons, whose timers stop. */
  bookmarksAndHistory: Pick<BookmarksAndHistoryState, 'history' | 'siteIcons'>
  /** The receipts of what agents did in each workspace, which stop before the Undo offers close. */
  agentServices: Pick<AgentServicesState, 'auditReceipts'>
  /** The person's latest reversible action; a workspace closed with Undo still on offer is deleted on closing. */
  undoOffers: Pick<UndoOffers, 'close'>
  /** Write both windows' last bounds, at once and again at the end, and the browser profile's session data at the end. */
  flushWindowState(): Promise<void>
  flushPanelWindowState(): Promise<void>
  flushBrowserProfile(): Promise<void>
}

/**
 * The runtime's orderly shutdown: what is otherwise saved a while after it changed is saved at once, since the steps
 * after it can last until the exit is forced (see registerAppLifecycle); the MCP listener stops, agents' receipts stop, the Undo offers close, the tab
 * runtime's workspace operations drain and the wallet broker shuts down, one after another; then every store's file, both
 * windows' state and the browser profile are flushed together, and the tab runtime and wallets are destroyed. A failed
 * step is logged and the rest still run. Later calls share the first shutdown.
 */
export function createRuntimeShutdown(host: RuntimeShutdownHost): { releaseRuntimeResources(): Promise<void> } {
  let runtimeShutdown: Promise<void> | null = null

  async function releaseRuntimeResources(): Promise<void> {
    if (runtimeShutdown) return runtimeShutdown
    stopTabLabelEdits(host.browser)
    const server = host.mcpRuntime.server
    const wallets = host.walletRuntime.service
    const broker = host.walletRuntime.broker
    host.mcpRuntime.server = null
    runtimeShutdown = (async () => {
      // The visits of the last second, the tabs with their history and both windows' places are saved at once: the steps
      // below can last until the exit is forced. What changes meanwhile is saved with the other stores.
      const history = host.bookmarksAndHistory.history
      const savedAtOnce = Promise.allSettled([
        history.flush(),
        flushBrowserForQuit(host.browser),
        host.flushWindowState(),
        host.flushPanelWindowState()
      ])
      history.dispose()
      // Tabs closing no longer change the pages' icons; the icons changed before are saved with the other stores.
      host.bookmarksAndHistory.siteIcons.dispose()
      const results = [
        ...await Promise.allSettled([server?.stop()]),
        ...await Promise.allSettled([host.agentServices.auditReceipts.stopAll()]),
        // A workspace closed with Undo still on offer is deleted now, and so is one closed while quitting.
        ...await Promise.allSettled([host.undoOffers.close()]),
        ...await Promise.allSettled([drainWorkspaceOperations(host.browser)]),
        ...await Promise.allSettled([broker?.shutdown()])
      ]
      // Every store's file, whichever store it is, beside what is not one store's.
      const [unsaved, flushed] = await Promise.all([
        finishFileSaves(),
        Promise.allSettled([
          flushBrowserForQuit(host.browser),
          flushWorkspaceProfiles(host.browser),
          host.flushWindowState(),
          host.flushPanelWindowState(),
          host.flushBrowserProfile()
        ])
      ])
      for (const result of [...results, ...flushed, ...await savedAtOnce]) {
        if (result.status === 'rejected') console.error('[shutdown] Runtime cleanup failed:', result.reason)
      }
      for (const reason of unsaved) console.error('[shutdown] Runtime cleanup failed:', reason)
      host.workspaceStartup.initialized = false
      destroyBrowser(host.browser)
      wallets?.dispose()
      if (host.walletRuntime.service === wallets) host.walletRuntime.service = null
      if (host.walletRuntime.broker === broker) host.walletRuntime.broker = null
    })()
    return runtimeShutdown
  }

  return { releaseRuntimeResources }
}
