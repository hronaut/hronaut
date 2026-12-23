import type { WorkspaceMetadataError } from './browser/tab-store.js'

/**
 * How far the saved workspaces got in starting. openWorkspaces records their initialization and how it ended, and shutdown
 * takes `initialized` back; the IPC checks, the overlays, Home, the tray and the menus read the fields when they run.
 */
export interface WorkspaceStartupState {
  /** The saved workspaces' initialization while it runs; reads wait for it and changes are refused meanwhile. */
  initialization: Promise<void> | null
  /** Whether the saved workspaces are up. */
  initialized: boolean
  /** Why saved workspaces could not start, once their metadata was rejected; the app then only explains it and quits. */
  failure: WorkspaceMetadataError | undefined
}

/**
 * Runs a browser action from native UI, the tray or the application menu, and reports its failure to the shell; skipped
 * until saved workspaces are up.
 */
export function createNativeBrowserActions(host: {
  workspaceStartup: Pick<WorkspaceStartupState, 'initialized'>
  /** Tells the shell that a browser action failed. */
  reportBrowserActionFailure(action: string, error: unknown): void
}): (action: string, callback: () => unknown) => void {
  return (action, callback) => {
    if (!host.workspaceStartup.initialized) return
    try {
      void Promise.resolve(callback()).catch((error) => host.reportBrowserActionFailure(action, error))
    } catch (error) {
      host.reportBrowserActionFailure(action, error)
    }
  }
}
