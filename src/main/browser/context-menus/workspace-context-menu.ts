import { Menu, type MenuItemConstructorOptions } from 'electron'
import { LocalizedError } from '../../localized-error.js'
import type { ActiveWorkspace } from '../workspace-registry/workspace-registry.js'
import type { Browser } from '../browser.js'
import { sleepBlockReason, sleepWorkspaceTabs } from '../tab-sleep/tab-sleep.js'
import { archiveWorkspaceForPerson, closeWorkspaceForPerson } from '../workspace-archive/workspace-archive.js'
import { setWorkspacePinned } from '../mcp-tab-groups/workspace-pinning.js'
import { updateMcpTabGroup } from '../mcp-tab-groups/mcp-tab-groups.js'
import { whenWorkspaceIdle } from '../workspace-operations/workspace-operations.js'
import { copyWorkspaceAgentKey } from '../workspace-agent-key/workspace-agent-key.js'
import { SHELL_IPC } from '../../../shared/ipc/shell.js'
import { sendTo } from '../../typed-ipc.js'

/**
 * The workspace's context menu items: a new tab in it; editing, pinning and copying its key for an agent while agents
 * may use it; importing browser cookies and copying sign-ins from another workspace while there is one; sleeping its
 * tabs, archiving it and protecting it from deletion; and, last behind its own line, deleting it with Undo unless it is
 * protected. The input lock changes none of them: it keeps the person's input from pages, not from Hronaut's controls.
 * New tab asks the window to open the tab, and the window reports its own failures; any other failed action is logged
 * and reported to the manager's onActionFailed option.
 */
export function workspaceContextMenuItems(browser: Browser, group: ActiveWorkspace): MenuItemConstructorOptions[] {
  const reportError = (action: string) => (error: unknown): void => {
    console.error(`[browser] Could not ${action} from workspace context menu:`, error)
    browser.options.onActionFailed?.(action, error)
  }
  const runAction = (action: string, callback: () => unknown): void => {
    try {
      void Promise.resolve(callback()).catch(reportError(action))
    } catch (error) {
      reportError(action)(error)
    }
  }
  // The menu does what its label said when it opened.
  const pin = group.pinnedAt === undefined
  const protectedFromDeletion = group.deletionProtected === true
  return [
    {
      id: 'new-tab-in-workspace',
      label: browser.text('native.context.newTabWorkspace'),
      // The window opens it as its + button does, so the cursor goes to the address field.
      click: () => runAction('open a new tab in the workspace', () => sendTo(browser.window.webContents, SHELL_IPC.newTabRequested, group.id))
    },
    { type: 'separator' },
    {
      id: 'edit-workspace',
      label: browser.text('native.context.editWorkspace'),
      click: () => runAction('edit the workspace', () => {
        sendTo(browser.window.webContents, SHELL_IPC.tabGroupEditRequested, group.id)
      })
    },
    {
      id: 'pin-workspace',
      label: browser.text(pin ? 'native.context.pinWorkspace' : 'native.context.unpinWorkspace'),
      click: () => runAction('pin the workspace', () => setWorkspacePinned(browser, group.id, pin))
    },
    // The person hands the workspace to an agent by pasting its key into the agent's chat.
    ...(browser.isWorkspaceAgentAccessible(group.id) ? [{
      id: 'copy-workspace-agent-key',
      label: browser.text('native.context.copyWorkspaceAgentKey'),
      click: () => runAction('copy the workspace key for an agent', () => copyWorkspaceAgentKey(browser, group.id))
    }] : []),
    { type: 'separator' },
    // Hronaut can read another browser's sign-ins on Linux only.
    ...(process.platform === 'linux' ? [{
      id: 'import-browser-cookies',
      label: browser.text('browserImport.action'),
      click: () => runAction('import browser cookies', () => (
        sendTo(browser.window.webContents, SHELL_IPC.homeWorkspaceEditorRequested, { view: 'import', workspaceId: group.id })
      ))
    }] : []),
    {
      id: 'copy-from-workspace',
      label: browser.text('native.context.copyFromWorkspace'),
      enabled: browser.mcpTabGroups.size + browser.savedTabGroups.size > 1,
      click: () => runAction('copy from another workspace', () => (
        sendTo(browser.window.webContents, SHELL_IPC.homeWorkspaceEditorRequested, { view: 'copy', workspaceId: group.id })
      ))
    },
    { type: 'separator' },
    {
      id: 'sleep-workspace-tabs',
      label: browser.text('native.context.sleepWorkspaceTabs'),
      enabled: [...browser.tabs.values()].some((tab) => (
        tab.mcpGroupId === group.id
        && !tab.sleeping
        && sleepBlockReason(browser, tab) === undefined
      )),
      click: () => runAction('put eligible workspace tabs to sleep', () => sleepWorkspaceTabs(browser, group.id))
    },
    {
      id: 'archive-workspace',
      label: browser.text('native.context.archiveWorkspace'),
      click: () => runAction('archive the workspace', () => archiveWorkspaceForPerson(browser, group.id))
    },
    // Says why Delete below is off, and is the way to turn it on.
    {
      id: 'protect-workspace',
      label: browser.text('native.context.protectWorkspace'),
      type: 'checkbox',
      checked: protectedFromDeletion,
      click: () => runAction('change the workspace protection', async () => {
        await whenWorkspaceIdle(browser, group.id)
        updateMcpTabGroup(browser, group.id, { deletionProtected: !protectedFromDeletion })
      })
    },
    { type: 'separator' },
    {
      id: 'delete-workspace',
      label: browser.text('native.context.deleteWorkspace'),
      // Asks nothing, as deleting it in the workspace editor: Undo brings it back until its toast closes.
      enabled: !protectedFromDeletion,
      click: () => runAction('delete the workspace', () => closeWorkspaceForPerson(browser, group.id))
    }
  ]
}

/** Opens a workspace's menu where the pointer is; `onClosed` runs once it closes. */
export function showWorkspaceContextMenu(browser: Browser, groupId: string, onClosed?: () => void): void {
  const group = browser.mcpTabGroups.get(groupId)
  if (!group) throw new LocalizedError('appErrors.workspace.unavailable', undefined, { message: `Unknown workspace: ${groupId}` })
  Menu.buildFromTemplate(workspaceContextMenuItems(browser, group)).popup({ window: browser.window, ...(onClosed ? { callback: onClosed } : {}) })
}
