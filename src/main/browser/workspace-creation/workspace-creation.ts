import type { BrowserState, BrowserWorkspaceCreateOptions } from '../../../shared/types.js'
import { LocalizedError } from '../../localized-error.js'
import { RetainedBrowserWorkspaceError } from '../workspace-errors.js'
import type { Browser } from '../browser.js'
import { browserState } from '../browser-state/browser-state.js'
import { createMcpTabGroup, type WorkspaceForkChoice } from '../mcp-tab-groups/create-mcp-tab-group.js'
import { updateMcpTabGroup } from '../mcp-tab-groups/mcp-tab-groups.js'
import { closeMcpTabGroup } from '../mcp-tab-groups/close-mcp-tab-group.js'

/**
 * Creates a workspace from the workspace editor and shows its first tab,
 * opening a blank one when it has none. When that fails the workspace is
 * closed again; when closing fails too, it stays listed so its isolated data
 * can be deleted. `onProgress` hears how much of the source workspace's data is
 * copied, from 0 to 1.
 */
export async function createWorkspace(
  browser: Browser,
  options: BrowserWorkspaceCreateOptions,
  onProgress?: (done: number) => void
): Promise<BrowserState> {
  if (!options.name.trim()) throw new LocalizedError('appErrors.workspace.nameEmpty')
  let incompleteSites: string[] = []
  const choice: WorkspaceForkChoice = {
    ...(options.sites ? { sites: options.sites } : {}),
    ...(onProgress ? { onProgress } : {}),
    onIncomplete: (sites) => { incompleteSites = sites }
  }
  const workspace = await createMcpTabGroup(browser, options.name, options.color, options.storage, choice, false, options.navigationPolicy, options.sourceWorkspaceId, options.description, options.contextClass)
  if (options.agentAccess !== undefined) updateMcpTabGroup(browser, workspace.id, { agentAccess: options.agentAccess })
  try {
    if (workspace.activeTabId) browser.selectTab(workspace.activeTabId)
    else await browser.createTab({ url: 'about:blank', active: true, mcpGroupId: workspace.id })
    updateMcpTabGroup(browser, workspace.id, { hiddenFromSidebar: options.hiddenFromSidebar === true, deletionProtected: options.deletionProtected === true })
    // The workspace is there and the editor closes, so what is missing from it is told as a failed action is.
    if (incompleteSites.length) {
      const sites = incompleteSites.join(', ')
      browser.options.onActionFailed?.('copy website data', new LocalizedError('workspaceEditor.dataSkipped', { sites }))
    }
    return browserState(browser)
  } catch (error) {
    try {
      await closeMcpTabGroup(browser, workspace.id)
    } catch (cleanupError) {
      throw new RetainedBrowserWorkspaceError(
        [error, cleanupError],
        workspace.id,
        `Workspace ${workspace.id} could not be created or cleaned up. It remains listed so its isolated data can be deleted safely.`
      )
    }
    throw error
  }
}
