# Task records

Task runs, action receipts, and incident packages. Part of the [Hronaut reference](../../REFERENCE.md).

## Track bounded task runs

The QA and Complete tool sets include `browser_task_runs` for workflows that
span several browser actions. Call `start` with an authorized active workspace,
an overall deadline, a heartbeat timeout, and up to eight typed completion
checks. The returned opaque run ID and revision are correlation handles, not
authorization. Send the latest revision with each `heartbeat` or `complete`.
Stale revisions are rejected, and heartbeats never extend the overall deadline.

For a repeatable workflow, call `save` with a bounded name and intent, typed
input declarations, ordered read-only/review-gated/mutation steps, the exact
browser or wallet capability used by every step, expected evidence, and one to
three attempts. Attempts beyond the first are always limited to read-only
steps. Saved definitions belong to the workspace in which they were created;
`list-saved` never exposes another workspace's definitions. Definitions are
immutable: changing a workflow creates a new ID and revision instead of
silently changing an existing run.

Before a saved run, call `preview` with its exact revision, target tab, expected
HTTP(S) origin, and runtime input bindings. The preview returns input names and
whether each was supplied, the named opaque browser context, declared
capabilities, evidence, human gates, retry policy, and a status of `ready`,
`needs_review`, `stale_context`, or `reconciliation_required`. Input values are
used only to bind the preview token; they are never returned or persisted. A
`start-saved` call must repeat the same bindings and current preview token.
Navigation, observation, origin, workspace-control, definition, or input drift
invalidates that token before admission.

Every admitted saved run adds a private machine check bound to its exact tab,
navigation and observation generations, expected-origin fingerprint, and
current workspace-control generation. Heartbeats and completion revalidate it.
Same-origin navigation or changed content becomes `stale-context`; a missing
tab or unavailable control evidence becomes `reconciliation-required`. Neither
outcome permits blind retry. Start a fresh preview and run after reconciling the
current browser state. A saved run never executes declared steps itself:
review-gated and mutation steps still use `browser_human_waiting` and the
ordinary exact-action dispatch controls.

Completion checks can require a fixed tab to be settled, require its current
HTTP(S) origin to match the exact origin supplied at start, or require a retained
action-audit run to be stopped without a persistence failure. Expected origins
are stored as SHA-256 fingerprints and are not returned. A `SUCCEEDED` claim
requires at least one check. Hronaut durably records an intermediate verification
admission, then every check must pass again before success is published. A failed check becomes `verifier-rejected`; unavailable evidence becomes
`outcome-unknown`; evidence drift while success is saved becomes
`outcome-unknown` with `COMPLETION_CONTEXT_CHANGED`. A claim made in time is
published even when that second look ends after the heartbeat or the deadline.

Missing heartbeats or the overall deadline produce `timed-out` with a fixed
reason, also for a claim left in its verification admission, such as when the
connection loses permission while the claim is saved. An unfinished run restored after application restart becomes
`outcome-unknown`; Hronaut never resumes work or infers success. Callers may
also explicitly finish with `FAILED`, `CANCELLED`, `BLOCKED`, or
`OUTCOME_UNKNOWN`. Every summary reports a stable lowercase `outcome`, a bounded
`reasonCode`, and `evidenceSource`. `effects` remains `not-established`: stopping a run does not
prove that earlier browser effects were rolled back. The
profile retains at most 100 runs and evicts only the oldest terminal record when
full. Corrupt or oversized history makes the service unavailable rather than
silently resetting it.

Call `metrics` to correlate retained human-decision records whose `runId`
matches a retained task. The workspace report includes per-task and total counts
for interruptions, interruptions per completed task, approvals, rejections,
completed tasks, ambiguous outcomes, and decision time. `errorsCaught` counts machine-check failures and approved
actions invalidated before dispatch; it does not treat every prompt or rejection
as an error. Unknown correlation IDs are ignored. The report contains only
opaque IDs, bounded outcomes, counts, and millisecond durations, and is available
to read-only capability profiles.

Saved-task files contain the bounded task name and intent, input schema, step
classes and capability names, evidence schema, retry policy, workspace and
opaque revisions. Run records add tab IDs, timestamps, typed check state,
generations, origin/control fingerprints, and opaque audit-run references. They
do not contain runtime input values, page text, URLs, tool arguments or results,
credentials, uploads, cookies, or artifact bodies. Saved-run summaries include
a versioned privacy-safe receipt with task revision, context generations,
declared approval state, and Hronaut's authoritative bounded outcome; the
fingerprints remain private. Workspace ownership is checked before and after
disk or browser work, and reconnect changes the bound control context. This
Hronaut workflow contract is separate from the version-negotiated
[MCP Tasks extension](https://modelcontextprotocol.io/extensions/tasks/overview),
which represents deferred execution of a single protocol request.

## Record action audit receipts

The QA and Complete tool sets include `browser_audit_receipts`. Recording is off
until an authorized client calls `start` with its `workspaceId`. Call `stop` to
drain pending actions, `list` to find retained runs, and `read` with a `runId` to
obtain a sanitized JSON report. After reconnecting, resume the workspace with its
private resume key before accessing its runs. Audit-control calls are excluded
from recording, so stopping a run does not wait for itself.

Archiving or closing a workspace finalizes its active run asynchronously. An
authorized archived workspace can still list and read its receipts; after
reconnecting, resume the archive with `browser_saved_workspaces` first. Starting
a new recording requires an active workspace. Reports include their recording
scope and interpretation caveats so exported JSON can be reviewed independently.

Each workspace retains at most three runs, each capped at 1 MiB and 1,000 journal
entries. Starting a fourth run retires the oldest whole run. Accepted actions
reserve space for their outcomes; site observations have a bounded write queue,
and omitted observations are counted. An interrupted run is reported as such and
never automatically resumed or replayed. An interrupted run whose journal no
longer verifies, such as one saved by an earlier version, one cut off when
Hronaut stopped while writing it, or one changed since, cannot be read. When the
next run starts, it leaves the list and its journal is kept beside the others as
`<run id>.jsonl.unverified`; it is never deleted and does not count toward the
three runs. If Hronaut stops after setting the journal aside and before the list
changes, the next start finishes it. Failed metadata persistence leaves the
run in a stopping state until stop succeeds. Unindexed journals are preserved for
recovery instead of silently discarded.

Receipts cover workspace-scoped browser tools, workspace admission, observed
site-policy decisions, and bounded before/after state. Workspace lifecycle and
wallet tools are outside this stream; wallet actions retain their separate audit
contract. Native page events may have no action correlation. Unavailable state is
`null`, and possible effects after failure or cancellation do not imply rollback.
Handoff-invalidated reads have outcome status `stale-observation`; uncertain
writes have `outcome-unknown`, including when their transport was cancelled.
Format version 4 observations include privacy-safe write-lease evidence.
These statuses do not authorize a retry or establish whether a write took effect.
Site identities are opaque and stable only within one live run. Reports contain
no raw URLs, titles, tool arguments, tool results, error text, form values, page
content, cookies, resume keys, or MCP tokens. The journal hash chain detects
inconsistent history; it is not proof against someone who can rewrite local files.

Format-version-2 reports include a bounded `evidenceCoverage` list before an
agent opens a separate diagnostic, network, DOM-change, storage-change, or
reproduction report. Available artifacts have opaque UUID references scoped to
the retained workspace run. Resolve one with `action=evidence`, its `runId`, and
`evidenceId`; Hronaut returns the existing tool to open, without copying that
tool's contents into the journal. Live references expire after process restart,
control changes, navigation, observation changes, or tab removal. Missing,
unsupported, dropped, expired, and uncorrelated coverage remains explicit, and
the list reports a limit and omitted count. Postcondition references locate the
exact retained verification receipt instead of a live browser surface.

### Verify a delayed browser write

Use `browser_reconciliation` before a visible system-of-record write when the
workflow needs to distinguish a new target, an already-satisfied target, a
changed target, a missing update target, blocked context, or an ambiguous read.
Supply a stable logical item key, target identity, source revision, create,
update, or upsert mode, and exact origin/account/target markers. Update mode
also requires the exact current target text. Hronaut reads once in an isolated
world and returns only fixed status fields plus domain-separated SHA-256
fingerprints for the logical item, target, and source revision. Raw identifiers,
selectors, account text, and target text are not returned or added to audit
receipts.

Preparation is read-only and grants no authority. Repeat the same object as
`browser_click.reconciliation` and provide a matching click `postcondition`.
Hronaut repeats the lookup immediately before dispatch. Create proceeds only
when the target is absent; update proceeds only when the exact expected current
text still exists; upsert accepts either condition. A target that already has
the desired value returns `SKIPPED_ALREADY_PRESENT` without clicking. Origin,
account, precondition, navigation, control, workspace, or human-input drift;
duplicate matches; unavailable reads; and missing update targets prevent the
click. The preparation and click share no reusable capability, and Hronaut does
not infer idempotency from HTTP or tool success. The click result keeps
pre-write, dispatch, transport, and read-back states separate under
`preWriteReconciliation`, `postWriteVerification`, and
`reconciliationOutcome`; only an authoritative match produces `verified`, while
a possible dispatch without that match remains `reconciliation_required`.

**Linux page-authored menus:** call `browser_click` with an explicit `tabId`, exactly one `ref` or `selector`, `native: true`, and `button: "right"`. Omitted button retains existing left-click behavior. The tab must already be active, visible, awake and locked through the trusted UI, outside split view, at default zoom/display scale 1 with no emulation overrides, child frames, native selection or Developer Tools. Hronaut does not wake, select, follow or unlock a page to admit right-click. Coordinates, double clicks, modifiers, dialog handling and unsupported platforms reject. Opening a menu and selecting its item are separate authorized calls; take a fresh snapshot between them. A page without a handler does not open Hronaut's native app menu under this lock.

The explicit button participates in exact action-review identity and `browser_click.button` capability argument constraints. An omitted/left review cannot authorize a right click. An unrestricted click capability still grants both supported buttons; add an exact button constraint when restricting a client.

**Modifier clicks:** to Shift-click, Control-click or Meta-click a control, call `browser_click` with `native: true`, exactly one `ref` or `selector`, and `modifiers` listing one to three of `Shift`, `Control`, `Meta` and `ControlOrMeta`, each named once. `ControlOrMeta` is Meta on macOS and Control elsewhere, the key a platform uses to add to a selection or open a link in a new tab, and cannot be combined with `Control` or `Meta`. On macOS `Control` is rejected, because Chromium turns a Control left click there into a context-menu gesture. The page sees the keys only on this click's mouse move, press and release, as `shiftKey`, `ctrlKey` or `metaKey` on those trusted events. No key events are sent, so no key can stay pressed, and a page that waits for a separate Shift key press will not see one. Coordinates, double clicks, `button: "right"`, dialog handling and other keys such as Alt reject before any input. Everything else is a native semantic click, with the same target, occlusion, disabled-control and authority checks, and it works on a tab whose human input is locked. On a link, `ControlOrMeta` opens the link in a background tab of the same workspace, reported in `tabsOpenedDuringClick`, and the clicked tab stays on its page; Shift, alone or with `ControlOrMeta`, also opens a new tab. `Meta` alone off macOS navigates the clicked tab itself. Workspace navigation policies still apply. A successful result echoes `modifiers`, listed in the order Shift, Control, Meta, ControlOrMeta whatever order the call used. That ordered list participates in exact action-review identity, so a reviewed plain click cannot authorize a modified one, and in `browser_click.modifiers` capability argument constraints, which compare the whole list: `browser_click.modifiers=["Shift"]` allows only Shift clicks, and a two-key constraint must list its keys in that order. `Control` and `ControlOrMeta` are different values even where they send the same key. An unrestricted click capability grants modifier clicks. Verified on Linux; macOS and Windows are untested.

**Modifier drags:** to Shift-drag, Alt-drag or Control-drag (Command-drag on macOS), call `browser_drag` with `modifiers` listing one to three of `Shift`, `Alt` and `ControlOrMeta`, each named once. `ControlOrMeta` is Meta on macOS and Control elsewhere. The keys apply to element drags and coordinate drags alike. The page sees `shiftKey`, `altKey`, `ctrlKey` or `metaKey` on every mouse event of that drag: the first move, the press, each intermediate move and the release, including a release sent to clean up after a failed move. No key events are sent, so no key can stay pressed, and a page that listens for a separate key press will not see one. Everything else is the existing native drag, with the same viewport, authority and cleanup checks, and it works on a tab whose human input is locked. A drag that starts and ends on the same link acts as a modified click on it: `ControlOrMeta` or Shift can open a tab in the same workspace, which `browser_drag` does not report, so use `browser_click` with `modifiers` to open links. A successful result echoes `modifiers`, listed in the order Shift, Alt, ControlOrMeta whatever order the call used. That ordered list participates in exact action-review identity and in `browser_drag.modifiers` capability argument constraints, which compare the whole list: `browser_drag.modifiers=["Shift"]` allows only Shift drags. An unrestricted drag capability grants modifier drags. Verified on Linux; macOS and Windows are untested.

Right-click retains the original sampled target and single matching release ownership. If a press may have executed, one best-effort release path runs even after authority loss; release preparation or acknowledgement failure never earns another attempt. Cleanup may itself produce menu/page effects, and an acknowledged release does not turn an uncertain press into success. Failed cleanup can leave button/compositor state uncertain; quarantine is containment, not proof of restoration. Pending native work retains workspace ownership through cancellation or transport loss until actual settlement, possibly indefinitely. Never automatically replay. Native event ordering is verified only on Linux; alternate ordering has controlled source tests, not Windows/macOS native support. Sampling is not an atomic routing or handler-execution guarantee.

`browser_click` accepts an optional `postcondition` when an action-receipt run is
active. It binds the click to the current workspace, tab, HTTP(S) origin, account
marker, and expected visible state before dispatch. After the click transport
succeeds, Hronaut performs up to five isolated-world reads with bounded backoff
for at most 30 seconds. The click itself runs exactly once.

Supply `expectedOrigin`, a unique `accountSelector` and its exact bounded
`expectedAccount` text, plus a unique `stateSelector` and exact `expectedText`.
Optional `timeoutMs`, `maxAttempts`, and `initialDelayMs` tune the bounded read
window. Selector and expected text values stay local and are excluded from the
receipt. The tool result includes a safe `postWriteVerification` status; the
receipt preserves the original transport outcome separately from pending,
not-yet-visible, verified, or unknown verification events.

A missing delayed state is not treated as permission to click again. Timeout,
read failure, account or origin change, navigation/control drift, cancellation,
human takeover, and persistence failure end conservatively. Verification
requires fresh authorization before each read, never executes page-authored
query hooks, and never resumes after restart. API-backed integrations can use
the same internal receipt lifecycle when they have a provider-specific revision
or idempotency contract; Hronaut does not infer such a contract from generic MCP
annotations or HTTP success.

## Human-reviewed local incident package

Open **Page tools → Create debug report → Reviewed incident package**. Explicitly select Repro steps, sanitized network entries, and/or console diagnostics, then capture a recent 1–60 minute window. This first increment exports one self-contained HTML file for offline reading, not a runnable application or ZIP archive. It uses existing retained evidence and redaction; request/response bodies, cookies, profiles, screenshots, receipt collection and replay are excluded. Missing historical data cannot be reconstructed. Use the [incident handoff checklist and companion-note example](../INCIDENT_HANDOFF.md) to supply reviewed startup/reset instructions, safe replacement inputs and a bounded observation condition when needed.

Incident review also supports up to 10 artifact-scoped literal property paths, entered as JSON arrays such as `["console", 0, "message"]`. Each path has 1–16 segments; strings select exact own object keys (up to 256 characters), numbers traverse existing array indexes, and the serialized UTF-8 path is limited to 4 KiB. Only object properties can be removed, never the root or an array element; array positions stay stable. All paths must match the frozen sanitized source in included artifacts. Duplicate or overlapping paths, missing fields and unavailable artifacts reject the review. Paths are resolved before global field omissions, ordered text replacements and redaction. The manifest records only artifact kinds and removal counts, not path tokens or removed values. Editing rules retires the old preview in both the shell and main process; every invalid review request also retires the owner's prior preview. Saving still writes only the exact approved preview bytes, including checks after the native dialog and before file commit. Other copies of omitted information may remain; review the complete preview.


The trusted main process freezes the selected sources. Choose which captured artifacts to keep, optionally omit an exact JSON field name, remove an artifact-scoped property by literal path, or apply literal text replacement, and preview the exact package. Global field-name omission is case-sensitive and recursively removes matching object properties from kept artifacts before replacement; unlike artifact-scoped literal paths, it does not interpret paths, wildcards or array indexes. For example, `url` removes fields named `url`, not copies embedded in messages or fields named `URL`. The UI and typed review contract accept up to ten distinct names (1–256 characters each). Add or remove omission rows in the editor; empty and repeated UI entries are ignored, while case and whitespace in nonempty names remain exact. Editing, adding or removing a row requires a fresh preview and acknowledgement. Omitted containers remove their children, while unaffected array positions are preserved. Removed names and values are not copied into the manifest. Add up to ten literal text replacement rows (search and replacement are each at most 256 characters). Rules run top to bottom after field omission; later rules can match earlier replacement output. Empty search rows are ignored; an empty replacement deletes the matched text. These are case-sensitive literal matches, not regular expressions. Replacement search text is not embedded in the manifest. Check the review acknowledgement before choosing a local destination. Changing review options invalidates the preview and acknowledgement. Cancelling the file dialog creates no export; navigating or closing the review discards its draft. Drafts expire after ten minutes. Saving uses the frozen preview, never a fresh capture of live data. Manual review/export remains available under the existing manual-access licensing policy.

The package contains a static manifest and escaped JSON text, with capture/window timestamps, artifact states, source truncation flags, field-omission and replacement occurrence counts and SHA-256 hashes. Empty means no retained entries in the selected window, not proof that no event occurred. Unavailable, oversized and omitted artifacts remain labelled. Capture is bounded to 30 seconds, three artifacts, 256 KiB per artifact and 4 MiB for the complete HTML file; excess artifacts are labelled rather than silently clipped. Replacements that make two field names identical are rejected; narrow the rule and preview again instead of silently losing evidence. Hashes establish byte integrity, not factual truth or anonymization. Arbitrary private text may remain: review before sharing.

The offline file contains no executable captured content or remote resources and uses a restrictive Content Security Policy. A hash-authorized fixed stylesheet wraps long JSON lines and tokens to fit the preview or browser width; selection and copied artifact text retain their original characters and line breaks. The preview is additionally sandboxed. There is no automatic upload or external sharing, and original evidence is not edited. This UI-only review path adds no MCP export bypass. Screenshots and masking, ZIP packaging and additional evidence types remain follow-up work on #336.
