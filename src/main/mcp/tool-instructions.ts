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
