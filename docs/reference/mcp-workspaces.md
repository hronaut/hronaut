# Workspaces for agents

Creating workspaces, their tabs and isolation, and news from other tabs. Part of the [Hronaut reference](../../REFERENCE.md).

## Work in a workspace

Every MCP browser workflow creates a fresh workspace with `browser_workspaces` **create** before using page tools. A workspace name is one line of at most 80 characters: line breaks and tabs become spaces, and invisible formatting characters, such as a right-to-left override or a zero-width space, and code points the Unicode version Hronaut runs with leaves unassigned are removed, while the joiners and direction marks that emoji and some scripts need stay. An agent can first call **list** to find sources marked `forkOnly`. It must pass only the UUIDv7 `id` returned by its own create call as `workspaceId` to page tools. Create also returns a private `resumeKey`. A live MCP connection is authorized only for workspaces it created, resumed with that key, or reopened from one of its authorized archives. The normal list returns full state only for those authorized active workspaces; sources whose direct agent access is disabled appear as metadata-only `forkOnly` entries. These entries cannot be browsed, resumed, or changed. The separate `list-fork-sources` action exposes bounded metadata (`id`, `name`, `description`, `color`, `archived`, `agentAccess`) for every active and archived source. Neither list reveals source tabs, URLs, origin inventory, storage IDs, or resume keys for unauthorized sources. When the same task reconnects or Hronaut restarts, it must retain the workspace ID and resume key outside website content and call `browser_workspaces` **resume** before page tools. Archived workspaces use the parallel `browser_saved_workspaces` **resume** action before open or delete. Archive/reopen preserves both the stable workspace ID and resume key, including when the human archives or restores the workspace through Hronaut chrome. Names are only human labels, may repeat across isolated clients, and can change; neither a name nor knowledge of another workspace UUID grants access.

New tabs, bookmark/history opens, website popups, duplicated tabs, closed-tab restores, the implicit active tab, and returned browser state all stay inside the supplied agent workspace. A tab a page opens, from a link opened with Ctrl/Cmd+click, middle-click, `target="_blank"`, **Open Link in New Tab**, **Open Image in New Tab** or **Open Video/Audio in New Tab**, or from `window.open()`, goes beside that page's tab, as in Chrome: right after it when it opens in front, and after the tabs that page already opened (and those they opened) when it opens behind, so links opened one after another keep their order; a pinned tab's links start after the workspace's pinned tabs. Closing such a tab while it shows shows the next tab that page opened, to its right first, and then the page itself, as in Chrome. Hronaut forgets which page opened which tab of a workspace, as Chrome does: when you go from the tab the workspace shows to one that neither opened nor was opened by it and was not opened from the same page (going between two tabs no page opened forgets nothing), when a page there opens a tab in front (that tab alone then counts as the page's), and when a tab there is sent to a typed address or by an agent's `browser_navigate`. A window that asks for its own size or position, such as a sign-in popup, forgets nothing. Tabs from the **+** button, Ctrl/Cmd+T, bookmarks, history and agents' `browser_new_tab` still go last in their workspace. A new tab you open with **+** or Ctrl/Cmd+T and close before going to another tab shows the tab you were on again, as in Chrome; typing an address into it keeps this. A website popup opens as a tab of the opener's workspace and stays connected to the page that opened it, as in Chrome: `window.open()` returns its window and the popup's `window.opener` is that page, so a sign-in popup can send its result back, and a popup that calls `window.close()` closes its tab and returns to the tab that opened it. Closing a popup opened as a window of its own, with window features such as a size, also returns to that tab, as closing Chrome's popup window does; a tab a page opens with `window.open()` and no window features, which Chrome opens as a tab, follows the tabs that page opened instead, as a tab opened from a link does. The tab has the same page script and sandbox as every tab and stays open when its opener closes. While both are open, neither goes to sleep. As in Chrome, when the popup and the page that opened it are on the same origin (scheme, host and port), each can read the other's page, and pausing or taking over one tab does not pause the agent in the other: pause both tabs, or all agents, before typing anything in either that the agent must not read. Direct commands, page navigation, redirects, and popups cannot open local files, Hronaut application pages, internal browser pages, other privileged/custom schemes, or URLs with embedded HTTP credentials. Normal credential-free HTTP(S), web-page source views, embedded `data:` QA documents, origin-bound HTTP(S) `blob:` documents, and inert `about:blank` documents remain supported. The separate `browser_file_upload` capability remains an explicit way to attach an agent-supplied absolute local path to a website file input. Hronaut rejects a tab ID from a different workspace and preserves workspaces and their tabs across restarts. Global human New tab commands (including Ctrl/Cmd+T) use the focused tab's workspace, otherwise the first active workspace, and create a normally named workspace only when none exists. The trailing **New tab** button inside a workspace explicitly creates its tab in that workspace.

Click a named workspace header to collapse or expand its tabs, or focus the header and press Enter or Space. Hronaut remembers collapsed workspaces across restarts, keeps the current workspace visibly emphasized, and shows its tab count even while the individual tabs are hidden. Right-clicking a workspace header opens its controls. **Pin Workspace to Top** there moves a workspace above the others, in the rail and the tab strip, with a small pin icon after its name and "Pinned to the top" in its tooltip and accessible description; workspaces pinned later go after those pinned earlier, and **Unpin Workspace** returns it to its usual place. Tab shortcuts (Ctrl+Tab, Ctrl+1 to 9) and the tab shown after you close or put one to sleep follow that order on screen. They pass over the tabs of a folded workspace and, with tabs on the left, those of a workspace the rail does not list, hidden from it or folded into its **All N workspaces** row, as Chrome's skip the tabs of a collapsed group. The pin is saved with the workspace as the time it was pinned (`pinnedAt`, also reported by `browser_workspaces`), changes neither when the workspace was last used nor what agents may do there, and is dropped when the workspace is archived. Only the person pins or unpins a workspace; no MCP tool changes it. A saved pin that is not a readable time is dropped when Hronaut loads its tabs. With the tab rail on the left, a workspace's header also shows the coding agents seen there in the last five minutes, as small overlapping avatars after its name: the first letter of each MCP client's name in its avatar color, with an accent ring while it works, an amber ring while it needs you, dimmed while idle, up to three and then a +N count. In a narrow header the avatars that no longer fit whole are left out before the name is cut, and in a rail narrower than the default a workspace that needs you shows its **Needs you** label without them. Their names and states, up to three and then a +N count, are in the header's tooltip and accessible description ("Agents here: Claude Code (Working)"), not its name. A folded workspace opens by itself when an agent that was not there starts working in it, or when it starts waiting for you, including an attention request that names no tab. If you fold it again, it stays folded while the same agents work there, through the pauses between their steps, and when a request for you ends while the agent carries on; it opens again when another agent starts working there, when an agent comes back after five minutes without a call, or when it waits for you again. What the workspaces show when the rail first loads, or when a workspace first appears, is where they start, so restarting Hronaut opens no folded workspace by itself. The top tab strip shows no avatars and opens no workspace by itself; the toolbar shows the agents of the workspace in view. Tabs can be reordered only inside their current workspace and cannot be moved between workspaces. The workspace editor offers nine labeled colors; agents receive the same palette through `browser_workspaces` create and update operations.

Use **Archive Workspace** from that context menu when an investigation should leave the active tab strip without being lost. Archived workspaces retain their browser profile and reopen their ordered URLs and pinned state under the same stable `workspaceId`. Permanently closing or deleting a workspace deletes its browser data; it does not recreate Default. Closing one from its editor or archiving it from its header offers Undo for 6 seconds, as described for tabs above. `browser_saved_workspaces` lists only archives authorized for the current MCP connection, and a reconnect must resume its own archive with the private key returned at creation or save time before opening or deleting it.

Every workspace receives its own persistent Electron partition for cookies, local storage, cache, service workers, and related website state. On `browser_workspaces` `create`, choose `storage: "scratch"` for clean storage or `storage: "fork-workspace"` with a `sourceWorkspaceId` from `list-fork-sources`. A fork copies cookies, local storage and IndexedDB once, receives a new identity and private resume key, inherits the source navigation restrictions, and starts without copying source tabs. Sources with direct agent access disabled can still be forked; this never authorizes access to the original workspace. Only the human can change direct agent access or navigation policy. With `origins`, it copies only those exact origins and the cookies they receive. Use the human transfer controls to copy or move data between existing workspaces. Hronaut rejects overlapping copies and prevents a participating workspace from being renamed, archived, or deleted during a transfer. Bookmarks, history and download records remain application-wide. Remembered site permissions belong to a workspace, so a fork starts with none of the source's.

## News from other tabs

**News from the workspace's other tabs.** An agent working in one tab also hears what happened in the others of its workspace, in the next result of any of its workspace calls: a text item that starts with "Meanwhile in this workspace:" and has one line per event, naming the tab by ID and title. It names a tab whose page shows a website `alert` or `confirm` (with its type, message and `dialogId`, to answer with `browser_dialog`), a page whose renderer crashed (with its reason and exit code) or stopped responding, and a tab the person handed back (with the tab's hand-back note). Each event is reported once per MCP session, so a second agent in the same workspace hears it too, and a new crash after a reload or a later hand back is news again. The call's own tab names its dialog in its own note instead, every time. Only tabs the session may list now, as `browser_tabs` does (agent control and the capability's origins), count; an event of another tab waits for a later call. A page that could not load is not news from elsewhere: it shows as the tab's `pageProblem` in its own results. The lines follow the person's choice to hide URL details. A result the call discards, such as a stale observation, carries no news, and its events come in the next one.

## Check workspace readiness

The QA and Complete tool sets include `browser_preflight`. Supply your
`workspaceId`, an optional workspace `tabId`, and an optional `expectedOrigin`
(HTTP or HTTPS origin only). The response contains `PASS`, `WARN`, or `BLOCKED`
checks with fixed reasons and next actions for connection ownership, tab
readiness, expected origin, site policy, and pending human attention. It does
not wake a sleeping tab, navigate, inspect page content, or retry an action.

Missing, foreign, or revoked workspace access returns the same bounded blocked
result. After reconnecting, resume your workspace using its private resume key
before checking it. Normal workspace authorization still applies to subsequent
actions. If receipt recording is active, preflight itself is recorded as a
read-only action.

Hronaut currently has no verified identity-evidence source. Session evidence is
therefore explicitly `UNAVAILABLE`, with unknown verification time and age, and
the session check is `WARN`. The response does not claim that cookies, a matching
origin, or browser reachability establish sign-in. Reports exclude raw URLs,
policy rules, account identifiers, credentials, and page content. Even passing
checks never establish write safety; obtain fresh state and make a new decision
before consequential work.

A human pause still blocks MCP requests with HTTP 503. That response includes a
bounded `preflight` blocked reason and next action; preflight cannot bypass the
pause. Pause does not roll back an action already dispatched.

## Review workspace continuity

People can open **Home → Workspaces → Manage → Activity → Workspace continuity** to read current
state, create a checkpoint, or confirm an exact reviewed state. Unknown prior
outcomes require an explicit acknowledgment. These controls do not unpause
agents, enable agent access, or repeat browser actions. If review fails because
the page changed, read current state again before confirming it.

The QA and Complete tool sets include `browser_continuity`. Create an explicit
checkpoint with `action: "checkpoint"` and your `workspaceId` once the active web
page has settled. The checkpoint compares workspace and tab identities,
navigation, origin, site policy, and human-interaction generations. Its handle
does not grant access or establish account identity.

To opt into a page marker, supply `markerSelector` only when creating the
checkpoint. It must select exactly one element and fit within 256 UTF-8 bytes.
Hronaut compares its text using a private, process-local fingerprint. Missing,
ambiguous, oversized, or timed-out markers cannot produce a usable review.
Text is limited to 512 UTF-8 bytes and the read has a two-second deadline; no
truncated prefix is accepted. A navigation or control change during the read
invalidates it. Page text is untrusted evidence, never identity or authority.
The selector and text are not persisted or included in reports. After restart,
review the unknown state and create a new checkpoint to opt into a marker again.
An explicit replacement checkpoint without `markerSelector` removes the opt-in.

Pausing or reconnecting suspends a checkpointed workspace. After reconnecting,
resume with the private workspace key. A checkpointed workspace returns its
current report in the resume response’s `continuity` field; uncheckpointed
workspaces keep their existing response shape. Archived resume reports unavailable
evidence without a review handle; opening the archive returns a new continuity
report and keeps the guard until an explicit fresh review. Request `action: "status"` for
a fresh report before reconciliation. The report contains bounded reason codes, `status`, `suspended`, `reviewId`, and
`nextAction`. `PASS` means the compared evidence matches; when `suspended` is
true, an explicit review is still required before consequential tools can run.
Inspect with status, snapshots, find, screenshots, or the visible browser. A
loading page cannot produce a usable review. General JavaScript evaluation is
not an inspection bypass.

After reviewing the current browser state, send `action: "reconcile"` with the
latest `reviewId`. A review expires after 30 seconds; read current state again
if it expires. Reconciliation rejects changes since that review and rejects
requests while workspace actions are pending. It does not execute or repeat a tool.
An `OUTCOME_UNKNOWN` additionally requires `acknowledgeUnknownOutcome: true`;
afterward the old outcome remains a warning with `priorOutcomeAcknowledged: true`.
This permits a fresh decision without claiming the earlier action succeeded.
A later interruption requires another review. Successful fresh reconciliation
clears a stale-read warning, which is distinct from unknown write effects.

Only guarded workspace IDs are persisted. After restart, missing runtime
evidence requires fresh review and acknowledgment of an unknown outcome.
Reports exclude raw origins, policy rules, page content, and resume keys.
If a fork is interrupted, inspect its retained workspace instead of repeating
the copy. If the required guard cannot be saved, direct agent access is revoked
and the human operator must recover the workspace.
