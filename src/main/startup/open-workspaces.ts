import { app, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { AppQuitState } from '../app-lifecycle.js'
import { initializeBrowser } from '../browser/browser-lifecycle/initialize-browser.js'
import { forgetRemovedWorkspacesVisualBaselines } from '../browser/visual-compare/visual-baseline-store.js'
import type { Browser } from '../browser/browser.js'
import { listMcpTabGroups } from '../browser/mcp-tab-groups/mcp-tab-groups.js'
import { WorkspaceMetadataError } from '../browser/tab-store.js'
import { trustedShellUrl } from '../ipc-guards.js'
import type { WorkspaceStartupState } from '../workspace-startup.js'

interface OpenWorkspacesHost {
  window: BrowserWindow
  browser: Browser
  workspaceStartup: WorkspaceStartupState
  quit: AppQuitState
  forgetRemovedWorkspacesSitePermissions(currentWorkspaces: () => Iterable<string> | null): Promise<void>
}

/**
 * Loads the shell's page and restores the saved workspaces under it. Reads from the shell wait for the restore, and
 * changes are refused, until this ends. Rejects with a WorkspaceMetadataError when the workspaces cannot be restored.
 */
export async function openWorkspaces(host: OpenWorkspacesHost): Promise<void> {
  const { window, browser, workspaceStartup } = host
  let settle = (): void => undefined
  workspaceStartup.initialization = new Promise<void>((resolve) => { settle = resolve })
  try {
    if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) await window.loadURL(trustedShellUrl())
    else await window.loadFile(join(__dirname, '../renderer/index.html'))
    await initializeBrowser(browser)
    workspaceStartup.initialized = true
  } catch (error) {
    if (error instanceof WorkspaceMetadataError) workspaceStartup.failure = error
    throw error
  } finally {
    settle()
    workspaceStartup.initialization = null
  }
  // Only workspaces that loaded can tell which decisions belong to none: a forget that failed, or a crash, leaves those.
  // Quitting lets go of the workspaces, so from then on none is forgotten.
  const currentWorkspaces = (): string[] | null => host.quit.quitting ? null : [
    ...listMcpTabGroups(browser).map((workspace) => workspace.id),
    ...browser.listSavedTabGroups().map((workspace) => workspace.id)
  ]
  void host.forgetRemovedWorkspacesSitePermissions(currentWorkspaces)
  void forgetRemovedWorkspacesVisualBaselines(browser.options.profilePath, currentWorkspaces)
}
