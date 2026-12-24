/** The description of browser_workspaces, the first tool a task calls. */
export const BROWSER_WORKSPACES_DESCRIPTION = [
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
    + 'The person can also hand you one of their workspaces by giving you its workspaceId and resumeKey: resume it and continue there instead of creating one.',
  'Create claims a five-minute exclusive write lease for this connection; resume claims it when available and is otherwise read-only. Check it with '
    + 'ownership-status, recover it with claim-ownership after reading fresh state, and hand over with release-ownership. BUSY and LEASE_LOST mean the '
    + 'change was not dispatched; BUSY gives availableAt, after which claim-ownership succeeds unless the holder keeps using it (a call that never '
    + 'settled holds it at most one more minute).',
  'action=list returns owned or resumed workspaces with direct access, plus forkOnly metadata for sources without it; forkWith holds the arguments '
    + 'to fork one, to which you add a new name. A person who disables direct agent access blocks your next calls and resume at once, but not isolated '
    + 'forks.'
].join('\n')

/** What every client reads about Hronaut when it connects. */
export const BROWSER_SERVER_INSTRUCTIONS = [
  'Hronaut is a visible, local browser whose workspaces, tabs, cookies, and storage persist after this MCP client disconnects.',
  'Before using page tools, call browser_workspaces to create a fresh isolated workspace with a clear task name, or to fork one of the metadata-only '
    + 'forkOnly sources it lists. '
    + 'Never browse another workspace or reuse a tab of another task, unless the person hands you that workspace with its workspaceId and resumeKey: '
    + 'then call action=resume and continue there. Pass its id as workspaceId to every page tool.',
  'Keep the private resumeKey returned by workspace creation if this task must reconnect; after reconnecting, call browser_workspaces with '
    + 'action=resume before using that persistent workspace.',
  'Creating claims a bounded exclusive write lease. A BUSY or LEASE_LOST mutation was not dispatched. After pause, takeover, disconnect, or expiry, '
    + 'inspect fresh state and use browser_workspaces action=claim-ownership before writing.',
  'A result marked urlDetail: "omitted" shows addresses as origin and path only, as the person chose; respect that choice.',
  'Prefer browser_snapshot and browser_find, then interact through their current semantic refs; when you already know several steps, send them '
    + 'together with browser_steps. '
    + 'When page content must support a task conclusion, use browser_snapshot action=assess-quality with an expected origin and task marker when available; '
    + 'stop or request review unless it returns candidate. Challenge detection is human-controlled in Settings, off by default '
    + '(challengeDetectionEnabled), and solves nothing. '
    + 'For repeated inspection, set a browser_snapshot baseline and request bounded deltas; establish a fresh baseline after any invalidation. '
    + 'Use coordinates only when the target has no usable semantic representation.',
  'For a public-outcome claim, use browser_public_outcome with a standard writer workspace and a distinct clean public-observer workspace. A writer '
    + 'read-back or public-observer workspace alone is not proof of public visibility.',
  'Call browser_show when the person should watch; it reveals Hronaut without taking keyboard or mouse focus. Call browser_request_user_attention '
    + 'only when a person must complete a manual browser step.',
  'Archive your own workspace only when you intend to return to it later; otherwise close only the tabs and workspaces created for your task.'
].join('\n')
