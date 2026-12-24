import { MAX_BROWSER_TABS, type BrowserState, type BrowserWorkspaceCreateOptions } from '../../../shared/types.js'
import type { WorkspaceTemplateImportResult } from '../../../shared/workspace-template.js'
import { LocalizedError } from '../../localized-error.js'
import { RetainedBrowserWorkspaceError } from '../workspace-errors.js'
import { WorkspaceTemplateImporter } from '../workspace-template-import.js'
import type { Browser } from '../browser.js'
import { openWorkspaceRoom } from './workspace-capacity.js'
import { browserState } from '../browser-state/browser-state.js'
import { createMcpTabGroup, type WorkspaceForkChoice } from '../mcp-tab-groups/create-mcp-tab-group.js'
import { updateMcpTabGroup } from '../mcp-tab-groups/mcp-tab-groups.js'
import { closeMcpTabGroup } from '../mcp-tab-groups/close-mcp-tab-group.js'
import { perBrowser } from '../per-browser.js'

const templateImporter = perBrowser((browser) => new WorkspaceTemplateImporter({
  existingWorkspaces: () => [...browser.mcpTabGroups.values(), ...browser.savedTabGroups.values()]
    .map(({ id, name }) => ({ id, name })),
  room: () => ({ tabs: MAX_BROWSER_TABS - browser.tabs.size, workspaces: openWorkspaceRoom(browser) }),
  create: async (entry) => {
    const workspace = await createMcpTabGroup(browser, entry.name, entry.color, 'scratch', undefined, false, undefined, undefined, entry.description)
    updateMcpTabGroup(browser, workspace.id, { agentAccess: false })
    return workspace.id
  },
  openStartPages: async (workspaceId, urls) => {
    // A template can open many pages at once; they load a few at a time.
    for (const url of urls) {
      await browser.createTab({ url, active: false, focus: false, mcpGroupId: workspaceId, loadsInTurn: true })
    }
  },
  remove: async (workspaceId) => { await closeMcpTabGroup(browser, workspaceId) }
}))

/**
 * Creates the workspaces a template describes, each without agent access
 * and with its start pages open in the background, using one importer for
 * every template.
 */
export async function importWorkspaceTemplate(browser: Browser, text: string): Promise<WorkspaceTemplateImportResult> {
  return templateImporter(browser).import(text)
}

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
