import type { AgentServicesState } from './agent-services.js'
import type { BookmarksAndHistoryState } from './bookmarks-history/bookmarks-and-history.js'
import type { BrowserSessionState } from './browser-session.js'
import type { CommercialLicenseRuntimeState } from './license/commercial-license-runtime.js'
import type { CredentialRuntimeState } from './credentials/credential-runtime.js'
import type { McpRuntimeState } from './mcp-runtime/mcp-runtime.js'
import type { SettingsState } from './settings/settings-runtime.js'
import type { TabRuntimeState } from './tab-runtime-startup.js'
import type { UndoOffers } from './undo-offers.js'
import type { WalletRuntimeState } from './wallet/runtime.js'
import { destroyBrowser } from './browser/browser-lifecycle/destroy-browser.js'
import { drainWorkspaceOperations, flushWorkspaceProfiles, flushBrowserForQuit } from './browser/quit-flush/quit-flush.js'
import { stopTabLabelEdits } from './browser/tab-labels/tab-labels.js'

interface RuntimeShutdownHost {
  /** The tab runtime, whose label edits stop, operations drain and state is flushed; destroyed and cleared last. */
  tabRuntime: Pick<TabRuntimeState, 'tabs'>
  /** The MCP listener, cleared as shutdown starts and stopped first. */
  mcpRuntime: Pick<McpRuntimeState, 'server'>
  /** The wallets, whose broker shuts down once the tab runtime drained; disposed and cleared last. */
  walletRuntime: Pick<WalletRuntimeState, 'service' | 'broker'>
  /** The bookmarks and the visit history, whose files are flushed. */
  bookmarksAndHistory: BookmarksAndHistoryState
  /** The receipts of what agents did in each workspace, which stop before the Undo offers close. */
  agentServices: Pick<AgentServicesState, 'auditReceipts'>
  /** The person's latest reversible action; a workspace closed with Undo still on offer is deleted on closing. */
  undoOffers: Pick<UndoOffers, 'close'>
  /** The password, site permission and license stores, whose files are flushed. */
  credentialRuntime: Pick<CredentialRuntimeState, 'store'>
  browserSessionState: Pick<BrowserSessionState, 'sitePermissionStore'>
  commercialLicenseRuntime: Pick<CommercialLicenseRuntimeState, 'store'>
  /** The settings updates still running, which shutdown waits for. */
  settingsState: Pick<SettingsState, 'mutationQueue'>
  /** Write both windows' last bounds, at once and again at the end, and the browser profile's session data at the end. */
  flushWindowState(): Promise<void>
  flushPanelWindowState(): Promise<void>
  flushBrowserProfile(): Promise<void>
}

/**
 * Saves the bookmarks and the history, and then the pages' icons, so a clear of the history or a bookmark removal that
 * ends meanwhile takes its pages' icons too. Each save's failure is its own.
 */
function flushBookmarksAndHistory(state: BookmarksAndHistoryState): (Promise<void> | undefined)[] {
  const bookmarksSaved = state.bookmarks?.flush()
  const historySaved = state.history?.flush()
  // A removal lets go of its pages' icons only once its bookmarks or history are saved, a few steps later, so the icons
  // are saved a turn after both.
  const iconsSaved = Promise.allSettled([bookmarksSaved, historySaved])
    .then(() => new Promise<void>((resolve) => setImmediate(resolve)))
    .then(() => state.siteIcons?.flush())
  return [bookmarksSaved, historySaved, iconsSaved]
}

/**
 * The runtime's orderly shutdown: what is otherwise saved a while after it changed is saved at once, since the steps
 * after it can last until the exit is forced (see registerAppLifecycle); the MCP listener stops, agents' receipts stop, the Undo offers close, the tab
 * runtime's workspace operations drain and the wallet broker shuts down, one after another; then every store, both
 * windows' state and the browser profile are flushed together, and the tab runtime and wallets are destroyed. A failed
 * step is logged and the rest still run. Later calls share the first shutdown.
 */
export function createRuntimeShutdown(host: RuntimeShutdownHost): { releaseRuntimeResources(): Promise<void> } {
  let runtimeShutdown: Promise<void> | null = null

  async function releaseRuntimeResources(): Promise<void> {
    if (runtimeShutdown) return runtimeShutdown
    const manager = host.tabRuntime.tabs
    if (manager) stopTabLabelEdits(manager)
    const server = host.mcpRuntime.server
    const wallets = host.walletRuntime.service
    const broker = host.walletRuntime.broker
    host.mcpRuntime.server = null
    runtimeShutdown = (async () => {
      // The visits of the last second, the tabs with their history and both windows' places are saved at once: the steps
      // below can last until the exit is forced. What changes meanwhile is saved with the other stores.
      const history = host.bookmarksAndHistory.history
      const savedAtOnce = Promise.allSettled([
        history?.flush(),
        manager ? flushBrowserForQuit(manager) : undefined,
        host.flushWindowState(),
        host.flushPanelWindowState()
      ])
      history?.dispose()
      // Tabs closing no longer change the pages' icons; the icons changed before are saved with the other stores.
      host.bookmarksAndHistory.siteIcons?.dispose()
      const results = [
        ...await Promise.allSettled([server?.stop()]),
        ...await Promise.allSettled([host.agentServices.auditReceipts?.stopAll()]),
        // A workspace closed with Undo still on offer is deleted now, and so is one closed while quitting.
        ...await Promise.allSettled([host.undoOffers.close()]),
        ...await Promise.allSettled([manager ? drainWorkspaceOperations(manager) : undefined]),
        ...await Promise.allSettled([broker?.shutdown()]),
        ...await Promise.allSettled([
          manager ? flushBrowserForQuit(manager) : undefined,
          manager ? flushWorkspaceProfiles(manager) : undefined,
          ...flushBookmarksAndHistory(host.bookmarksAndHistory),
          host.credentialRuntime.store?.flush(),
          host.browserSessionState.sitePermissionStore?.flush(),
          host.commercialLicenseRuntime.store?.flush(),
          host.settingsState.mutationQueue,
          host.flushWindowState(),
          host.flushPanelWindowState(),
          host.flushBrowserProfile()
        ]),
        ...await savedAtOnce
      ]
      for (const result of results) {
        if (result.status === 'rejected') console.error('[shutdown] Runtime cleanup failed:', result.reason)
      }
      if (manager) destroyBrowser(manager)
      wallets?.dispose()
      if (host.tabRuntime.tabs === manager) host.tabRuntime.tabs = null
      if (host.walletRuntime.service === wallets) host.walletRuntime.service = null
      if (host.walletRuntime.broker === broker) host.walletRuntime.broker = null
    })()
    return runtimeShutdown
  }

  return { releaseRuntimeResources }
}
