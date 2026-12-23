import { app } from 'electron'
import { join } from 'node:path'
import { openAgentServices, type AgentServicesState } from '../agent-services.js'
import { openBookmarksAndHistory, type BookmarksAndHistoryState } from '../bookmarks-history/bookmarks-and-history.js'
import type { BrowserOptions } from '../browser/browser.js'
import { DownloadHistoryStore } from '../browser/download-history/download-history.js'
import { TabStateStore } from '../browser/tab-store.js'
import { openCommercialLicense, type CommercialLicenseRuntimeState } from '../license/commercial-license-runtime.js'
import { createMcpRuntimeState, type McpRuntimeState } from '../mcp-runtime/mcp-runtime.js'
import { loadMcpToken } from '../mcp-runtime/mcp-token-store.js'
import type { SettingsState } from '../settings/settings-runtime.js'
import { SitePermissionStore } from '../site-data/site-permission-store.js'
import { WindowStateStore, type SavedWindowState } from '../window-state.js'

/**
 * Everything the app reads from its profile before it creates anything: each store is read, so whoever gets one never
 * has to ask whether it is there yet. Saved passwords and wallets are the exception: they wait for the operating
 * system's secure storage, so the running app opens them.
 */
export interface Profile {
  settings: SettingsState
  mcpRuntime: McpRuntimeState
  agentServices: AgentServicesState
  bookmarksAndHistory: BookmarksAndHistoryState
  commercialLicense: CommercialLicenseRuntimeState
  sitePermissionStore: SitePermissionStore
  downloadHistory: NonNullable<BrowserOptions['downloadHistory']>
  mainWindowStateStore: WindowStateStore
  savedMainWindowState: SavedWindowState | null
  panelWindowStateStore: WindowStateStore
  /** Whether saved workspaces were there: a snapshot accepted here must still exist when the tabs load. */
  requireExistingWorkspaceMetadata: boolean
}

/**
 * Reads the profile once the settings are read. Workspace metadata is checked first, alone, so rejected metadata stops
 * startup before anything else of the profile is opened: it rejects with a WorkspaceMetadataError.
 */
export async function openProfile(settings: SettingsState, mcpHost: string): Promise<Profile> {
  const inProfile = (name: string): string => join(app.getPath('userData'), name)
  const savedWorkspaces = await new TabStateStore(inProfile('tabs.json')).load({ persistRepairs: false })
  const sitePermissionStore = new SitePermissionStore(inProfile('site-permissions.json'), () => settings.current.sitePermissionsBlockedByDefault)
  const downloads = new DownloadHistoryStore(inProfile('download-history.json'))
  const mainWindowStateStore = new WindowStateStore(inProfile('window-state.json'))
  const [token, agentServices, bookmarksAndHistory, commercialLicense, savedDownloads, savedMainWindowState] = await Promise.all([
    loadMcpToken(inProfile('mcp-token'), process.env.HRONAUT_MCP_TOKEN),
    openAgentServices(),
    openBookmarksAndHistory(),
    openCommercialLicense(),
    downloads.load(),
    mainWindowStateStore.load(),
    sitePermissionStore.load()
  ])
  return {
    settings,
    mcpRuntime: createMcpRuntimeState(mcpHost, settings.current, token),
    agentServices,
    bookmarksAndHistory,
    commercialLicense,
    sitePermissionStore,
    downloadHistory: { store: downloads, saved: savedDownloads },
    mainWindowStateStore,
    savedMainWindowState,
    panelWindowStateStore: new WindowStateStore(inProfile('panel-window-state.json')),
    requireExistingWorkspaceMetadata: savedWorkspaces !== null
  }
}
