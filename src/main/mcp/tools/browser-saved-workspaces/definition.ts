import { defineTool } from '../tool-definition.js'

export const browserSavedWorkspaces = defineTool({
  name: 'browser_saved_workspaces',
  title: 'Manage saved workspaces',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  actionAccess: { list: 'read', resume: 'read' },
  destructive: true,
  openWorld: false,
  description: 'Archive your own task workspace for later or reopen an authorized archive with the same stable workspaceId. Listing also shows other '
    + 'archives as metadata-only forkOnly sources, including those with direct agent access disabled. Fork one through browser_workspaces '
    + 'action=create with storage=fork-workspace and sourceWorkspaceId; forkOnly does not grant access to the original. After reconnecting, call '
    + 'resume with the archived ID and its private resumeKey before opening or deleting it.'
})
