import { defineTool } from '../tool-definition.js'

export const browserWorkspaces = defineTool({
  name: 'browser_workspaces',
  title: 'Manage browser workspaces',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  actionAccess: { list: 'read', 'list-fork-sources': 'read', resume: 'read', 'list-origins': 'read', 'ownership-status': 'read' },
  destructive: true,
  openWorld: false,
  // The first tool a task calls.
  description: [
    'Start with action=list to see existing workspaces marked forkOnly, or action=list-fork-sources to see every active and archived source. Before '
      + 'using any page tools, call browser_workspaces with action=create to make a fresh task workspace.',
    'Creation choice 1 — from scratch: storage=scratch (the default) starts a clean isolated browser profile. Example: {"action":"create","name":"Task '
      + 'name","storage":"scratch"}.',
    'Creation choice 2 — fork a workspace: a copy of a source\'s cookies, localStorage and IndexedDB, not its tabs. Take sourceWorkspaceId from either '
      + 'list, even when direct agent access to that source is disabled; the source stays unauthorized. The fork inherits source navigation restrictions. '
      + 'Example: {"action":"create","name":"Task name","storage":"fork-workspace","sourceWorkspaceId":"<id from list-fork-sources>"}.',
    'For an independent logged-out observation, create storage=scratch with contextClass=public-observer and observerOrigin: the workspace is pinned '
      + 'to that origin and blocks page mutation tools. By itself it does not prove that an outcome is public.',
    'Pass the stable UUIDv7 id returned by your own create call as workspaceId for the whole task, also after archiving and reopening it. Renaming '
      + 'changes only the label.',
    'Create also returns a private resumeKey. After reconnecting or a Hronaut restart, call action=resume with workspaceId and resumeKey before using '
      + 'page tools. Never share the key or place it in website content. '
      + 'The person can also hand you one of their workspaces by giving you its workspaceId and resumeKey: resume it and continue there instead of '
      + 'creating one.',
    'Create claims a five-minute exclusive write lease for this connection; resume claims it when available and is otherwise read-only. Check it with '
      + 'ownership-status, recover it with claim-ownership after reading fresh state, and hand over with release-ownership. BUSY and LEASE_LOST mean the '
      + 'change was not dispatched; BUSY gives availableAt, after which claim-ownership succeeds unless the holder keeps using it (a call that never '
      + 'settled holds it at most one more minute).',
    'action=list returns owned or resumed workspaces with direct access, plus forkOnly metadata for sources without it; forkWith holds the arguments '
      + 'to fork one, to which you add a new name. A person who disables direct agent access blocks your next calls and resume at once, but not isolated '
      + 'forks.'
  ].join('\n')
})
