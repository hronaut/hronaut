import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import type { McpToolSet } from '../../shared/mcp-tool-sets.js'

export interface BrowserToolDefinition {
  name: string
  title?: string
  category: 'Session' | 'Navigation' | 'Interaction' | 'Inspection' | 'Wallet'
  description: string
  annotations?: Required<Pick<ToolAnnotations,
    'readOnlyHint' | 'destructiveHint' | 'idempotentHint' | 'openWorldHint'>>
}

export interface AdvertisedBrowserToolDefinition extends BrowserToolDefinition {
  title: string
  annotations: NonNullable<BrowserToolDefinition['annotations']>
}

const BROWSER_WORKSPACES_DESCRIPTION = [
  'Start with action=list to see existing workspaces marked forkOnly, or action=list-fork-sources to inspect all reusable sources. Before using any page tools, call browser_workspaces with action=create to make a fresh task workspace.',
  'Creation choice 1 — from scratch: storage=scratch (the default) starts a clean isolated browser profile. Example: {"action":"create","name":"Task name","storage":"scratch"}.',
  'Creation choice 2 — fork a workspace: action=list includes metadata-only entries marked forkOnly for sources with direct agent access disabled; action=list-fork-sources shows every active and archived source. Create with storage=fork-workspace and sourceWorkspaceId from either list. Even sources with direct agent access disabled can be forked. The fresh workspace inherits source navigation restrictions and permits direct agent access; the original remains unauthorized. Forks copy cookies and localStorage, not source tabs. Example: {"action":"create","name":"Task name","storage":"fork-workspace","sourceWorkspaceId":"<id from list-fork-sources>"}.',
  'For an independent logged-out observation, create storage=scratch with contextClass=public-observer and observerOrigin. Hronaut pins that clean workspace to the declared origin and blocks page mutation tools. This workspace class is an isolation boundary, not by itself proof that an outcome is public.',
  'Pass the stable UUIDv7 id returned by your own create call as workspaceId for the whole task, including after archiving and reopening it. Renaming changes only the human-readable label; labels may repeat across isolated clients.',
  'Create also returns a private resumeKey. Keep it with the task if you must reconnect or restart Hronaut, then call action=resume with that workspaceId and resumeKey before using page tools. Never share the resume key or place it in website content.',
  'The person can hand you one of their workspaces with the Copy key for an agent command in Hronaut, which gives you its workspaceId and resumeKey: '
    + 'call action=resume with them and continue in that workspace instead of creating one.',
  'Creation claims a five-minute exclusive write lease for this MCP transport; resume claims it when available and otherwise remains read-only while reporting busy ownership. Read-only inspection remains shareable. Use action=ownership-status to inspect it, action=claim-ownership after revalidating state to recover an expired or released claim, and action=release-ownership before an intentional handoff. Conflicts return typed BUSY or LEASE_LOST outcomes and never dispatch the mutation; BUSY gives availableAt, when the holder\'s claim ends unless it keeps using it, after which claim-ownership succeeds (a call that never settled holds it at most one more minute).',
  'action=list returns owned or resumed workspaces with direct access, plus forkOnly metadata for sources whose direct access is disabled. Each forkOnly entry includes a forkWith object: call browser_workspaces with its action, storage, sourceWorkspaceId, and a new name to create an independent copy. A forkOnly entry grants no page, archive, resume, or ownership access. list-fork-sources exposes source metadata without tab URLs, origin inventories, or resume keys. Human disabling direct agent access immediately blocks subsequent workspace actions and resume, but still allows isolated forks.'
].join('\n')

export const BROWSER_SERVER_INSTRUCTIONS = [
  'Hronaut is a visible, local browser whose workspaces, tabs, cookies, and storage persist after this MCP client disconnects.',
  'Call browser_workspaces action=list to discover metadata-only forkOnly sources, including workspaces whose direct agent access is disabled. Fork one with action=create, storage=fork-workspace, and sourceWorkspaceId; this grants access only to the new workspace, never to the source.',
  'Before using page tools, call browser_workspaces to create a fresh isolated workspace with a clear task name. Never browse another workspace or reuse a workspace or tab created by another task, unless the person hands you that workspace with its workspaceId and resumeKey: then call browser_workspaces action=resume and continue there.',
  'Keep the private resumeKey returned by workspace creation if this task must reconnect; after reconnecting, call browser_workspaces with action=resume before using that persistent workspace.',
  'Creating claims a bounded exclusive write lease for this transport; resume claims it when available and otherwise permits shared inspection only. A BUSY or LEASE_LOST mutation was not dispatched. After pause, takeover, disconnect, or expiry, inspect fresh state and use browser_workspaces action=claim-ownership before writing; use release-ownership for intentional handoff.',
  'A result marked urlDetail: "omitted" shows addresses as origin and path only because the person chose to keep URL query strings and fragments out of agent transcripts; respect that choice.',
  'Prefer browser_snapshot and browser_find, then interact through their current semantic refs. When page content must support a task conclusion, use browser_snapshot action=assess-quality with an expected origin and task marker when available; stop or request review unless it returns candidate. Challenge detection is human-controlled in Settings, off by default; assess-quality reports challengeDetectionEnabled. Disabling it does not solve challenges or grant authority. For repeated inspection, set a browser_snapshot baseline and request bounded deltas; establish a fresh baseline after any invalidation. Use coordinate-based visual tools only when the target has no usable semantic representation.',
  'For a public-outcome claim, use browser_public_outcome with a standard writer workspace and a distinct clean public-observer workspace. A writer read-back or public-observer workspace alone is not proof of public visibility.',
  'Call browser_show when the person should watch; it reveals Hronaut without taking keyboard or mouse focus. Call browser_request_user_attention only when a person must complete a manual browser step.',
  'Archive your own workspace only when you intend to return to it later; otherwise close only the tabs and workspaces created for your task.'
].join('\n')

type BrowserToolMetadata = Pick<AdvertisedBrowserToolDefinition, 'title' | 'annotations'>

const readOnlyTool = (title: string, openWorldHint = true): BrowserToolMetadata => ({
  title,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint
  }
})

const nonDestructiveTool = (
  title: string,
  idempotentHint = false,
  openWorldHint = true
): BrowserToolMetadata => ({
  title,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint,
    openWorldHint
  }
})

const destructiveTool = (
  title: string,
  idempotentHint = false,
  openWorldHint = true
): BrowserToolMetadata => ({
  title,
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint,
    openWorldHint
  }
})

export const BROWSER_TOOL_METADATA = {
  browser_human_waiting: nonDestructiveTool('Manage human waiting', false, false),
  browser_continuity: nonDestructiveTool('Review workspace continuity', false, false),
  browser_preflight: readOnlyTool('Check workspace readiness'),
  browser_audit_receipts: destructiveTool('Manage action audit receipts', false, false),
  browser_task_runs: destructiveTool('Manage task-run contracts', false, false),
  browser_reconciliation: readOnlyTool('Reconcile a browser record'),
  browser_workspaces: destructiveTool('Manage browser workspaces', false, false),
  browser_saved_workspaces: destructiveTool('Manage saved workspaces', false, false),
  browser_status: readOnlyTool('Show browser status'),
  browser_show: nonDestructiveTool('Show Hronaut', true, false),
  browser_user_attention: readOnlyTool('Wait for human attention resolution'),
  browser_element_comments: nonDestructiveTool('Read and answer comments on page elements', false, false),
  browser_request_user_attention: nonDestructiveTool('Request user attention', false, false),
  browser_tabs: readOnlyTool('List browser tabs'),
  browser_new_tab: nonDestructiveTool('Open a new tab'),
  browser_select_tab: nonDestructiveTool('Select a browser tab', true),
  browser_close_tab: destructiveTool('Close a browser tab'),
  browser_bookmarks: destructiveTool('Manage bookmarks'),
  browser_visit_history: destructiveTool('Manage visit history'),
  browser_site_data: destructiveTool('Manage website data'),
  browser_storage: destructiveTool('Manage browser storage'),
  browser_storage_changes: nonDestructiveTool('Track browser storage changes'),
  browser_storage_usage: readOnlyTool('Inspect browser storage usage'),
  browser_indexeddb: readOnlyTool('Inspect IndexedDB'),
  browser_pwa_lifecycle: nonDestructiveTool('Observe service-worker lifecycle'),
  browser_pwa: readOnlyTool('Inspect PWA and offline data'),
  browser_navigate: destructiveTool('Navigate the browser'),
  browser_history: destructiveTool('Control page history'),
  browser_snapshot: readOnlyTool('Capture a page snapshot'),
  browser_public_outcome: readOnlyTool('Verify a public browser outcome'),
  browser_find: readOnlyTool('Find in the page snapshot'),
  browser_media_state: readOnlyTool('Inspect native media element state'),
  browser_image_state: readOnlyTool('Inspect sampled native image state'),
  browser_element_inspect: readOnlyTool('Inspect a page element'),
  browser_generate_locator: readOnlyTool('Generate a Playwright locator'),
  browser_click: destructiveTool('Click a page element'),
  browser_dialog: destructiveTool('Handle a page dialog'),
  browser_type: destructiveTool('Type into the page'),
  browser_select: destructiveTool('Select a form option'),
  browser_fill_form: destructiveTool('Fill a form'),
  browser_hover: destructiveTool('Hover over the page'),
  browser_drag: destructiveTool('Drag on the page'),
  browser_wheel: destructiveTool('Send one wheel gesture to an unlocked page'),
  browser_touch: destructiveTool('Tap or swipe with one finger on a touch-emulated page'),
  browser_scroll: destructiveTool('Scroll the page'),
  browser_press: destructiveTool('Press a keyboard key'),
  browser_steps: destructiveTool('Run several page steps'),
  browser_insert_text: destructiveTool('Insert text at the caret'),
  browser_fill_from_file: destructiveTool('Fill a field from a text file'),
  browser_hold_key: destructiveTool('Hold one keyboard key briefly'),
  browser_key_sequence: destructiveTool('Play timed key downs and ups'),
  browser_file_upload: destructiveTool('Upload a file'),
  browser_file_drop: destructiveTool('Drop local files onto the page'),
  browser_wait: readOnlyTool('Wait for page state'),
  browser_emulate: nonDestructiveTool('Emulate a browser environment'),
  browser_page_lifecycle: nonDestructiveTool('Freeze or resume one live page'),
  browser_resize: nonDestructiveTool('Resize the page viewport', true),
  browser_zoom: nonDestructiveTool('Read or change page zoom'),
  browser_audio: nonDestructiveTool('Control tab audio', true),
  browser_screenshot: nonDestructiveTool('Capture a screenshot', true),
  browser_frame_stream: nonDestructiveTool('Stream low-resolution page frames'),
  browser_pdf_save: nonDestructiveTool('Save the page as PDF'),
  browser_screenshot_save: nonDestructiveTool('Save a screenshot to downloads'),
  browser_accessibility_audit: readOnlyTool('Run an accessibility audit'),
  browser_computed_accessibility: readOnlyTool('Read an element\'s computed accessibility'),
  browser_quality_audit: readOnlyTool('Run a page quality audit'),
  browser_performance: nonDestructiveTool('Measure page performance'),
  browser_design_overview: readOnlyTool('Inspect the page design'),
  browser_page_metadata: readOnlyTool('Inspect page metadata'),
  browser_security: readOnlyTool('Inspect connection security'),
  browser_code_coverage: nonDestructiveTool('Record code coverage'),
  browser_react: nonDestructiveTool('Inspect opted-in React topology'),
  browser_fixed_date: nonDestructiveTool('Stage a fixed Date for one tab'),
  browser_cpu_profile: nonDestructiveTool('Record a CPU profile'),
  browser_memory: nonDestructiveTool('Inspect page memory'),
  browser_debug_report: readOnlyTool('Create a debug report'),
  browser_video: nonDestructiveTool('Record and edit a tab video'),
  browser_repro: destructiveTool('Record a reproduction'),
  browser_dom_changes: nonDestructiveTool('Track DOM changes'),
  browser_dom_mutation_source: nonDestructiveTool('Capture the code behind a DOM change'),
  browser_live_region: nonDestructiveTool('Record one live region'),
  browser_aria_notify: nonDestructiveTool('Record ariaNotify announcements'),
  browser_css_state_preview: nonDestructiveTool('Preview a forced CSS state'),
  browser_virtual_passkey: nonDestructiveTool('Attach a virtual passkey to a localhost tab'),
  browser_visual_compare: nonDestructiveTool('Compare page appearance'),
  browser_issues: destructiveTool('Manage Chromium issues'),
  browser_console: destructiveTool('Inspect or clear the console'),
  browser_diagnostic_logs: destructiveTool('Manage diagnostic logs'),
  browser_network: destructiveTool('Inspect or clear network requests'),
  browser_network_wait: readOnlyTool('Wait for a network request'),
  browser_network_search: readOnlyTool('Search network activity'),
  browser_network_request: readOnlyTool('Inspect a network request'),
  browser_network_replay: destructiveTool('Replay a network request'),
  browser_network_har: nonDestructiveTool('Create a network HAR'),
  browser_network_routes: destructiveTool('Manage network routes'),
  browser_downloads: destructiveTool('Manage downloads'),
  browser_download_copy: nonDestructiveTool('Copy a finished download to a folder'),
  browser_evaluate: destructiveTool('Evaluate JavaScript'),
  browser_evaluate_file: destructiveTool('Evaluate an explicitly authorized Linux source file'),
  browser_workers: destructiveTool('Evaluate JavaScript in a page worker'),
  browser_logpoint: destructiveTool('Record values at a source location'),
  browser_webmcp: destructiveTool('Use page-provided WebMCP tools'),
  browser_developer_tools: destructiveTool('Use developer tools the page provides'),
  wallet_list: nonDestructiveTool('List attached wallets', false, false),
  wallet_balance: nonDestructiveTool('Read a wallet balance'),
  wallet_prepare_transaction: nonDestructiveTool('Prepare a wallet transaction'),
  wallet_request: destructiveTool('Request a wallet action'),
  wallet_request_status: readOnlyTool('Read wallet request status', false),
  wallet_page_requests: readOnlyTool('Read wallet requests made by the page', false),
  wallet_cancel_request: destructiveTool('Cancel a wallet request', false, false)
} as const satisfies Record<string, BrowserToolMetadata>

type BrowserToolName = keyof typeof BROWSER_TOOL_METADATA

const BROWSER_TOOL_BASE_CATALOG: Array<Omit<AdvertisedBrowserToolDefinition, 'title' | 'annotations'> & { name: BrowserToolName }> = [
  {
    name: 'browser_human_waiting', category: 'Session',
    description: 'Request, list, or cancel a bounded human decision in your workspace, including when no tab is open. An approve-action review may describe one exact mutation or 2–4 ordered browser_click steps with declarative postconditions. Acknowledgment and resolution require the trusted local UI; list shows when the person answered and any note they wrote (kept until Hronaut quits). Waiting blocks consequential dispatch; cancellation does not clear continuity review or replay an action. IDs are correlation handles, never capabilities.'
  },
  {
    name: 'browser_continuity', category: 'Session',
    description: 'Create an explicit continuity checkpoint, inspect changes after a pause or reconnect, or reconcile an exact fresh review. Review handles expire after 30 seconds; read status again before confirming an expired review. Checkpoint-only markerSelector is optional (at most 256 UTF-8 bytes): it must match exactly one element with at most 512 UTF-8 bytes of text. Marker text is compared privately and never returned or persisted. A new checkpoint without markerSelector removes the marker check. A checkpoint handle never grants workspace access. Reconciliation does not replay a tool or resolve unknown prior side effects. After explicit acknowledgement, an unknown prior outcome remains WARN with priorOutcomeAcknowledged true; recheck before making a fresh decision. A later interruption requires review again. Requires the workspace private resume capability after reconnect.'
  },
  {
    name: 'browser_preflight', category: 'Session',
    description: 'Check your workspace before navigation or a consequential action. Returns bounded PASS, WARN or BLOCKED checks for ownership, tab readiness, expected origin, site policy and human attention. Does not wake tabs or navigate. Session identity is unverified and write safety is never established by this check. No page contents, origins, policy rules or account data are returned. Recheck fresh state before acting; nothing is retried automatically.'
  },
  {
    name: 'browser_audit_receipts', category: 'Session',
    description: 'Explicitly start or stop privacy-bounded action receipts for your authorized workspace, list retained runs, read a sanitized JSON report, or resolve an opaque retained evidence reference to the existing report tool that can open it. Recording is off by default. Keeps three runs of at most 1 MiB / 1000 entries each; starting a fourth retires the oldest whole run. Reports contain tool names, opaque identifiers, access decisions and outcomes, never raw tool arguments, results, URLs or page contents. Live references expire after process, control, navigation, observation, or tab changes. Native events may be uncorrelated; omitted evidence is counted. Interrupted actions are never replayed. Audit-control, workspace-lifecycle and wallet tools are outside this recording scope.'
  },
  {
    name: 'browser_task_runs', category: 'Session',
    description: 'Save, preview, start, heartbeat, inspect, complete, or report privacy-safe review metrics for a bounded browser-workflow contract. Reusable definitions keep runtime inputs separate from exact tab, origin, navigation, observation, and workspace-control bindings. Previews show declared capabilities, evidence, human gates, and read-only-only retry limits without returning input values. Saved runs revalidate context on heartbeat and completion; stale or unavailable context blocks blind retry. Hronaut derives success from current-page or retained-audit checks, never caller narration. Stores no runtime input value, page text, URL, result body, credential, cookie, or arbitrary artifact content. This workflow contract is separate from the MCP Tasks extension for deferred execution of one tool call.'
  },
  {
    name: 'browser_reconciliation', category: 'Session',
    description: 'Perform a bounded, read-only lookup of one logical item and target before a visible browser write. Returns new, already_present, changed, not_found, blocked, or unknown from exact isolated-world origin, account, and target comparisons. Identifiers and page values are returned only as domain-separated fingerprints. Repeat the same reconciliation as a browser_click precondition to prevent stale preparation from dispatching a write.'
  },
  {
    name: 'browser_workspaces',
    category: 'Session',
    description: BROWSER_WORKSPACES_DESCRIPTION
  },
  {
    name: 'browser_saved_workspaces',
    category: 'Session',
    description: 'Archive your own task workspace for later or reopen an authorized archive with the same stable workspaceId. Listing also shows other archives as metadata-only forkOnly sources, including those with direct agent access disabled. Fork one through browser_workspaces action=create with storage=fork-workspace and sourceWorkspaceId; forkOnly does not grant access to the original. After reconnecting, call resume with the archived ID and its private resumeKey before opening or deleting it.'
  },
  { name: 'browser_status', category: 'Session', description: 'Show the current workspace, endpoint, tabs, and active workspace tab.' },
  { name: 'browser_show', category: 'Session', description: 'Show the visible Hronaut window without taking keyboard or mouse focus.' },
  {
    name: 'browser_request_user_attention',
    category: 'Session',
    description: 'Alert a person to a manual browser step with a tray pulse, system notification, and a visible marker on the requested tab. Supply a short, secret-free notificationMessage for the system notification.'
  },
  { name: 'browser_user_attention', category: 'Session', description: 'Inspect or wait up to 60000 ms for an exact attention request in your authorized workspace. Only the human resolves it, with Done, hand back on your agent card or Mark as resolved in the tab menu; acknowledgement or dismissal does not. Skipped means the person chose Skip: go on without them, and do not ask again for the same step. Reports timeout, supersession, expiry or target closure separately. Runtime history retains at most 100 requests; unresolved requests expire after 24 hours and restart clears history; unavailable history grants no permission. Resolution never approves another action or consequential review. '
    + 'A resolved request with a tab also returns its page: address, title, hand-back note and a snapshot as browser_snapshot takes it.' },
  { name: 'browser_element_comments', category: 'Session', description: 'Read, wait for, answer and resolve the comments a person leaves on page '
    + 'elements for you: each has the element\'s selector and its page\'s address. '
    + 'Do what an open comment asks, then resolve it with a short answer; reply when you need to ask or explain. The person may write again, which opens it.' },
  { name: 'browser_tabs', category: 'Session', description: 'List tabs and navigation state in the selected agent workspace. Optional search returns bounded compact title/address matches for live HTTP(S) tabs; omitted search preserves full state.' },
  { name: 'browser_new_tab', category: 'Session', description: 'Open a tab inside the selected agent workspace without taking the view: Follow agents may show it once you work in it, unless the person is busy; browser_show with its tabId makes it visible. It answers as soon as the tab exists, while the page at its url may still be loading, so several tabs can open at once; call browser_wait with the tabId before clicking, pressing keys or reading the page, since a load that commits during an action rejects it. Optional zoomIsolated gives the tab its own page zoom instead of sharing it with same-origin tabs. Optional defaultFontSize (9–72 CSS px, browser default 16) sets the tab\'s browser default standard font size for accessibility QA: text sized by the browser default and em/rem media queries follow it, unlike page zoom or OS text scale; monospace, minimum and authored pixel sizes do not change. Both are set only at creation.' },
  { name: 'browser_select_tab', category: 'Session', description: 'Select the active tab in the agent workspace without taking the view: Follow agents may show it once you work in it, unless the person is busy; browser_show makes it visible.' },
  { name: 'browser_close_tab', category: 'Session', description: 'Close a tab and keep the browser session alive.' },
  { name: 'browser_bookmarks', category: 'Session', description: 'List, save, rename, remove, or open local browser bookmarks. Saving an address that is already bookmarked leaves that bookmark unchanged.' },
  { name: 'browser_visit_history', category: 'Session', description: 'Search, remove, clear, or reopen locally recorded web visits.' },
  {
    name: 'browser_site_data',
    category: 'Session',
    description: 'Inspect or clear selected cookies, storage, cache, or history for one explicit website origin inside the selected workspace.'
  },
  {
    name: 'browser_storage',
    category: 'Inspection',
    description: 'Inspect or edit bounded local storage, session storage, and non-HttpOnly cookies in one workspace tab.'
  },
  {
    name: 'browser_storage_changes',
    category: 'Inspection',
    description: 'Set a volatile per-origin baseline and compare bounded local storage, session storage, and applicable cookie changes after an action. Values are omitted by default and HttpOnly cookie values are never returned.'
  },
  {
    name: 'browser_storage_usage',
    category: 'Inspection',
    description: 'Inspect aggregate usage, quota, and browser-defined storage-category byte counts for one workspace tab. The report is read-only and never returns stored keys, values, filenames, or response bodies.'
  },
  {
    name: 'browser_indexeddb',
    category: 'Inspection',
    description: 'Inspect bounded IndexedDB databases, object-store schemas, indexes, counts, keys, and optional record previews for one workspace tab. Values are omitted by default and the tool is read-only.'
  },
  {
    name: 'browser_pwa_lifecycle', category: 'Inspection',
    description: 'Explicitly start, get, stop or clear bounded service-worker lifecycle observations for a top-level HTTP(S) page. No worker lifecycle mutations, messages, source evaluation or cache/permission changes. Registrations belong to the origin and workspace, not exclusively the tab. Records observed callback timestamps and capture-local worker identities; history is always incomplete. Discovery polls once per second and may miss early/short-lived transitions. Maximum 100 events, 20 registrations, 100 workers and two minutes; five captures retained in memory, oldest stopped first. Navigation, closure, debugger or authority loss interrupts and retains the last drained evidence. get is read-only and returns the last drained snapshot. Use captureId with another live tab in the same workspace to read a closed tab capture. No universal worker-lifetime guarantee.'
  },
  {
    name: 'browser_pwa',
    category: 'Inspection',
    description: 'Inspect service-worker registrations and bounded Cache Storage entries for one workspace tab. Cached response bodies and headers are omitted by default, and the tool is read-only.'
  },
  {
    name: 'browser_navigate',
    category: 'Navigation',
    description: 'Navigate to a URL or search phrase. Returns only the loaded tab (address, title, load state, page problem) and, unless read is none, '
      + 'a snapshot of the page as browser_snapshot captures it; browser_tabs lists the workspace.'
  },
  {
    name: 'browser_history',
    category: 'Navigation',
    description: 'Go back, forward, reload normally or without cache, or stop loading. '
      + 'Returns the tab and, unless read is none, a snapshot of its page, as browser_navigate does.'
  },
  { name: 'browser_snapshot', category: 'Inspection', description: 'Read a compact page snapshot with stable element refs, use capture frameSelector for a bounded read-only same-origin direct-child iframe observation without refs or context changes (unsupported history fails closed; maxChars at most 16000), page snapshots also give refs to controls inside open shadow roots, such as the buttons of a web component wallet modal, named by the text they show (form fields only by their labels), but not their other text; use capture shadowHostSelector for a bounded read-only capture of the open shadow root of one web component (nested open roots and slotted content once each, headings, controls without refs and text; no form values or editor content, no frames or closed roots), set and compare a volatile bounded semantic baseline, or assess whether the rendered observation is usable before reasoning. Quality assessment separates candidate content from empty shells, login walls, soft 404s, wrong origins, and structural noise. Visible-challenge classification is human-controlled in Settings, off by default; challengeDetectionEnabled reports the effective state. This setting does not solve or bypass challenges; caller-provided text or selector evidence is checked privately and never returned. Delta results distinguish unchanged, changed, truncated, and invalidated context; navigation or workspace-control drift requires a fresh baseline. Live form values, URL credentials, fragments, and recognized secret-bearing query values are excluded. A snapshot, candidate assessment, or baseline is not authority or proof of an external postcondition.' },
  { name: 'browser_public_outcome', category: 'Inspection', description: 'Compare one exact target in a standard writer workspace and a distinct clean public-observer workspace. Returns an audience-separated, privacy-bounded receipt with writer_context_verified, publicly_observed, not_publicly_observed, unknown, or reconciliation_required outcomes. The target is represented only by a connection-keyed opaque fingerprint; raw URLs, expected markers, page content, credentials, cookies, and account identifiers are never returned. This read-only observation never retries or widens either workspace authority.' },
  { name: 'browser_find', category: 'Inspection', description: 'Search the bounded sanitized page snapshot for literal text and return compact matching snippets and element refs without sending the full snapshot. Optionally use rootSelector for one component; no matches then describes only that scope, not the whole page.' },
  { name: 'browser_element_inspect', category: 'Inspection', description: 'Inspect one snapshot ref or CSS selector for bounded computed box model, layout, typography, contrast, accessibility properties and current :focus/:focus-within state without returning form values. Optional cssProperties requests bounded CSS declaration candidates and generated source locations for 1–8 supported layout/typography properties, with the custom properties a var() uses, and no full cascade winner claim or stylesheet bodies. Optional includeFonts reports up to 20 rendered-font records for an ordinary leaf element; form controls, editors, containers and shadow hosts are excluded. Names can contain private font metadata. Optional includeValidity reports willValidate and fixed native validity booleans for one unique rendered native input/select/textarea selected by CSS; sensitive controls are excluded, values/constraints/messages are omitted, and native validity is not exact-value or submission acceptance. It requires an active tab and cannot combine with password occupancy, CSS provenance or fonts. Optional includePasswordOccupancy reports only empty/nonempty/unknown for one unique rendered native password input in an already active top-level document, using transient page-side reduction without exporting its value or length. It does not wake/select tabs or establish authentication. CSS provenance/rendered fonts cannot be combined with occupancy. Optional includeSizingInputs reports eight allowlisted computed sizing inputs (flex-basis/grow/shrink, min/max width/height, align-self) for one unique selected element in an active tab; no parent collection or flex participation, applicability, cause, resolved base size or cascade winner claim. Unsupported values are null. Cannot combine with refs, validity, occupancy, CSS provenance or fonts. Optional includeFlexContainer adds those inputs plus the immediate parent flex container: display, flex direction, wrap, row/column gaps, text direction and writing mode, and its content size; content size is physical width and height. Unavailable with a reason when the parent is not a flex container, is a shadow host, custom element, button, details, fieldset, select or non-HTML element such as SVG, or the item is unrendered, out of flow or display:contents. No siblings, ancestors beyond the parent or causal claim. Optional expectedValue (≤4,096 UTF-16 code units) compares one unique rendered native text input or textarea, selected by CSS, with that exact string and returns only match, mismatch or unavailable; neither value, its length nor a mismatch position is returned, sensitive controls are excluded, and it cannot combine with refs or other guarded options. Optional includeScroll reports physical CSSOM offsets and dimensions, direction/writing mode, and document scroller identity for only the selected element; this does not infer scrollability or virtual content. Omit optional flags for computed-only inspection. Top-level selectors do not pierce frames or shadow roots.' },
  { name: 'browser_image_state', category: 'Inspection', description: 'Read sampled native complete, naturalWidth, naturalHeight and hasSelectedSource for one unique top-level light-DOM HTML image in an already active authorized tab. Hidden images allowed; refs rejected. No source URLs, alt text or bytes; no decode(), reload, scrolling, focus, tab selection or waking. complete also includes broken/no-source images; dimensions are density-corrected CSS pixels, not necessarily encoded pixels. Limits: 1000 selector characters, 5000 light-DOM elements, eight unsettled inspections per tab, five-second publication deadline. These are not CPU or transient native-string allocation bounds. Original element identity is checked at the final renderer sample; changes after it, or detach/reinsert and source ABA between samples, may be undetected. Not atomic delivery-time DOM identity, rendered-pixel proof, exact responsive variant identity or future readiness.' },
  { name: 'browser_media_state', category: 'Inspection', description: 'Read bounded native scalar state for one unique current top-level light-DOM audio or video selected by a required unique selector, including hidden audio. Snapshot ref input is explicitly unsupported and rejected, including with selector; selectors resolve the current document rather than historical snapshot identity. Reports paused/ended/seeking/muted, volume, playbackRate, currentTime, explicit finite/unknown/infinite duration, readyState, networkState and native error code or null. No source URLs, error messages, metadata or media content. Does not play, pause, seek, focus, scroll, select or wake tabs; requires an already active document. Element state is distinct from tab audibility and does not prove sound heard or diagnose autoplay denial.' },
  { name: 'browser_generate_locator', category: 'Inspection', description: 'Generate a unique Playwright locator for one snapshot ref or CSS selector, preferring semantic and explicit test contracts without returning page source or form values.' },
  { name: 'browser_click', category: 'Interaction', description: 'Single- or double-click an element by snapshot ref or CSS selector, or click viewport coordinates for canvas and other visual-only surfaces. Set native=true only when a custom control requires trusted pointer and mouse events. Semantic native/double clicks sample the original target before each press and reject covered or unsupported embedded/shadow receivers; sampling is not an atomic routing guarantee. A single native left click on one ref or selector can carry modifiers (Shift, Control, Meta or ControlOrMeta) to extend or add to a selection, or to open a link in a background tab. On Linux, explicit button=right with native=true opens a page-authored menu on one explicit, already active visible awake locked tab with default geometry. A right click takes no coordinates, double-click, modifiers or frames and opens no native app menu; selecting a menu item is a separate call. Unsupported platforms reject. Cleanup is best effort and may remain pending indefinitely. Inspect partial failures without replay. With an active audit run, an optional declarative postcondition performs bounded read-back without repeating the click. A successful result lists tabs the clicked tab opened while the click ran in tabsOpenedDuringClick (a page timer may also open them; later popups are not listed).' },
  {
    name: 'browser_dialog',
    category: 'Interaction',
    description: 'Accept or dismiss an open JavaScript alert or confirmation. Pass the dialogId you read so a dialog the page shows after it is not answered.'
  },
  { name: 'browser_type', category: 'Interaction', description: 'Type into a field and optionally submit its form.' },
  { name: 'browser_select', category: 'Interaction', description: 'Select one option by value or label, or semantically replace a native multiple-select option set with exact values. An empty values array clears selection; this does not emulate gestures.' },
  { name: 'browser_fill_form', category: 'Interaction', description: 'Fill several form fields in one tool call.' },
  {
    name: 'browser_steps',
    category: 'Interaction',
    description: 'Run 1 to 20 page steps in order on one tab in one call, when you already know the sequence: '
      + '{ action: "click", ref or selector, doubleClick? }, { action: "type", ref or selector, text, submit? }, '
      + '{ action: "select", ref or selector, value }, { action: "press", key } and { action: "wait", ms 1..5000 }. '
      + 'Each step works as browser_click (default exact-element click), browser_type, browser_select (one value) and browser_press do. '
      + 'Stops at the first failing step and returns status STOPPED with failedStep, detail and the results of the steps before it; '
      + 'steps already done are not undone, so read the page before continuing and never replay the whole call. '
      + 'Refs come from the snapshot taken before the call; a step that changes the page can make later refs stale. '
      + 'Returns completed and each step\'s result. Read the page afterwards with browser_snapshot.'
  },
  { name: 'browser_hover', category: 'Interaction', description: 'Hover an element or viewport coordinates to reveal menus, tooltips, canvas details, or hover states.' },
  { name: 'browser_drag', category: 'Interaction', description: 'Drag an element onto another element, or drag between viewport coordinates for canvas and other visual-only surfaces. Optional modifiers (Shift, Alt or ControlOrMeta) are set on every mouse event of the drag, such as Shift to constrain movement or Alt for alternate snapping; no key events are sent.' },
  { name: 'browser_wheel', category: 'Interaction', description: 'Send exactly one native wheel event at explicit viewport CSS x/y to the active visible, explicitly unlocked, child-frame-free page outside split view. Both deltaX and deltaY are required, each within -1000..1000 CSS pixels and at least one nonzero; x/y are nonnegative and at most 16384. Requires default zoom, no emulation overrides and display scale 1. Rejects extra fields, modifiers, refs and selectors. Never unlocks, moves the pointer, focuses, retries or falls back. Returns dispatch acknowledgement only, not proof of scrolling or human input. Use browser_scroll for ordinary CSSOM scrolling.' },
  { name: 'browser_touch', category: 'Interaction', description: 'Send one single-finger touch gesture through native touch input: gesture tap at viewport CSS x/y, or gesture swipe in a straight line from x/y to endX/endY over durationMs (integer 50..2000, default 300) in ten even moves. Requires touch emulation turned on first with browser_emulate viewport.touch, and the active visible, unlocked, awake, child-frame-free page outside split view at default zoom without pinch zoom. Every point must be inside the visible viewport; x/y are nonnegative and at most 16384. Rejects extra fields, refs, selectors, multi-touch and modifiers. Each event rechecks the call; pause, lock, navigation, emulation changes, tab closure or cancellation stop the gesture, and a contact that went down is lifted with a touch cancel. Never unlocks, selects, focuses, retries or changes emulation. Returns dispatch acknowledgement only, not proof of how the page responded. Desktop Chromium touch emulation is not Safari, iOS or real-device testing.' },
  { name: 'browser_scroll', category: 'Interaction', description: 'Scroll the page or a specific scrollable element.' },
  {
    name: 'browser_press', category: 'Interaction',
    description: 'Send a keyboard key or modifier combination to the active page. Paste keys are refused. '
      + 'On Windows and Linux, Shift+F10 needs a page locked in the trusted UI.'
  },
  { name: 'browser_insert_text', category: 'Interaction', description: 'Insert 1 to 4096 characters (UTF-16 code units) of text at the caret of an editor that already has focus, or in place of its selection, through Chromium native text input, keeping the rest of its content: for continuing a draft, replacing a selected word, rich-text editors and Unicode such as emoji or non-Latin scripts. Target the editor by ref or a selector matching only it: a text, search, URL, telephone, email or password input, a textarea, or a contenteditable element (its editing host), in the top-level page, not in a frame or shadow root, visible, enabled and writable, and focused, with the caret inside it; click it with browser_click first. \\n makes line breaks and tabs are allowed, but not in single-line inputs; no other control characters. Text a maxlength limit would cut short is refused. The page gets trusted beforeinput, textInput and input events as for text committed from an input method, without key events. While the text is sent, Hronaut cancels its insertion into any other element of the top-level page if focus moves there; it cannot guard frames. Returns status INSERTED (with insertedBy browser or editor), NOT_ACCEPTED (the editor cancelled the text, or did not apply it and reported no edit), BLOCKED (focus moved elsewhere in the page and the insertion was cancelled there) or UNCONFIRMED (read the editor before retrying), the editor kind and a note; never the text or the editor content. Never submits, clears, retries or uses the clipboard. Use browser_type to replace a field value, browser_press for keys and shortcuts.' },
  { name: 'browser_hold_key', category: 'Interaction', description: 'Hold one supported nonmodifier key for an explicit durationMs integer 1..5000 in an explicit workspace/tab. Sends one raw key-down and one matching key-up, without text, auto-repeat or fallback. Requires the active visible awake page outside split view, with no child frames, selections or Developer Tools. Preserves human input locks; never selects, wakes or forces focus. Timing is a requested wait, not a hard transport deadline. Uncertain down/release must not be replayed; an unconfirmed release blocks further holds on that page until closed. Use browser_press for ordinary key presses and text.' },
  {
    name: 'browser_key_sequence',
    category: 'Interaction',
    description: 'Play 1 to 200 timed key events in an explicit workspace/tab, for games and other pages that read held keys. '
      + 'Each event is { atMs, type: down or up, key }, with atMs an integer offset 0..10000 that never decreases; '
      + 'the first event goes out at once and the others at their offset from it. '
      + 'Keys are those of browser_hold_key except Insert, plus Shift, the only modifier: '
      + 'while Shift is down the other keys carry it, so Shift with ArrowRight is a chord. '
      + 'A key may also be named by its KeyboardEvent.code (KeyD, Digit1, ShiftLeft, ShiftRight); Shift is ShiftLeft. '
      + 'Each key goes down before it goes up and every key must be up by the last event. '
      + 'Sends raw key-downs and key-ups, without text or auto-repeat. '
      + 'When an event is acknowledged more than 17 ms after it was due, the rest of the schedule moves by that delay, '
      + 'so the gaps between events stay as planned; a page that delays it by over 10 s in all stops it. '
      + 'Returns DISPATCH_ACKNOWLEDGED with startEpochMs (wall clock of the first event), sentAtMs, when each event was sent from the first, '
      + 'maxLateMs against the moved schedule and scheduleShiftMs, how far it moved. '
      + 'Same environment, lock and authority rules as browser_hold_key: any change, a pause or the person\'s lock '
      + 'stops the sequence before its next event and releases every key still down once; after a key went down '
      + 'a failure is OUTCOME_UNKNOWN and must not be replayed, and an unconfirmed release blocks further holds '
      + 'and sequences on that page until it is closed. A website or print dialog stops it too, and the keys it left '
      + 'down are released once the dialog closes.'
  },
  { name: 'browser_fill_from_file', category: 'Interaction', description: 'Replace the value of one plain text input or textarea with the whole text of a local UTF-8 file of at most 64 KiB, so long or exact text (fixtures, generated identifiers, multi-line JSON) reaches the field without being repeated in the call. Give an absolute path, the expectedOrigin the text is meant for (the page must be there), optionally the file sha256, and a ref or a selector matching only the field: input type=text or a textarea in the top-level page, not a password or other input, an editable region, a frame or shadow root; enabled, writable and visible. Refused before anything is written: a missing, empty, non-regular, larger, changing, non-UTF-8 or sha256-mismatched file, carriage returns (convert to LF), line breaks for a text input, text longer than maxlength, and any other origin. The text is never trimmed, normalized or shortened; a leading byte order mark is dropped. A page still loading is refused. Sets the value and fires input and change as browser_type does, then compares the field with the text right after the handlers and a quarter second later: MATCHED, MISMATCH (the page rewrote, rejected or shortened it; with fieldCharacters) or UNCONFIRMED (read the field before retrying), with the field kind, the text length and a note; never the text, the field value or the path. Later changes by the page are not seen, and input handlers may send the text at once. Never submits or retries. Requires the external-request capability.' },
  { name: 'browser_file_upload', category: 'Interaction', description: 'Attach local files to a file input.' },
  { name: 'browser_file_drop', category: 'Interaction', description: 'Drop 1 to 20 local files onto one page element by a CSS selector that matches only it (drop zones rarely get a snapshot ref) or a ref, as if dragged in from the file manager, for drop zones without a file input. Paths must be absolute paths to readable regular files, each named once. The page gets trusted dragenter and dragover events whose dataTransfer holds the files, and the drop only when a dragover handler accepted them with preventDefault(); otherwise the drag leaves the page without dropping and the status is NOT_ACCEPTED. The element must be in the top-level page, not a frame or inside a shadow root, visible and uncovered at its center, which is scrolled into view; pages shown at a visual viewport scale other than 1 (pinch zoom or some emulated mobile viewports) are refused. A page may upload the files as soon as they are dropped. Returns status (DROPPED, NOT_ACCEPTED or DROP_UNCONFIRMED), the file count and, for DROPPED, whether the drop handler called preventDefault(); never paths or contents. A drop is not proof that the page read or uploaded the files, so check the page afterwards. Use browser_file_upload for file inputs.' },
  { name: 'browser_wait', category: 'Navigation', description: 'Wait for navigation, a matching page URL, visible or disappearing page text, or an element to become attached, detached, visible, or hidden.' },
  { name: 'browser_emulate', category: 'Inspection', description: 'Reproduce responsive, network, cache, service-worker, Data Saver, CPU, animation-playback, CSS media, vision, locale, time-zone, JavaScript-disabled, location, request-header, and user-agent conditions, or show paint, layout-shift, layer, frame, and scrolling diagnostics in one tab. Reads distinguish unconfirmed native application from retained settings; recover:true explicitly restores the last committed settings without replaying a failed request.' },
  { name: 'browser_page_lifecycle', category: 'Inspection', description: 'Inspect, freeze, or explicitly resume the main document in one live tab without selecting, sleeping, or reloading it. A freeze is a QA hold, not a security boundary or complete browser snapshot.' },
  { name: 'browser_fixed_date', category: 'Inspection', description: 'Stage, check or reset a fixed current Date for one tab\'s top-level documents of its current HTTP(S) origin, for date-boundary UI checks such as today in a date picker, a greeting or an expiry banner. stage takes at (ISO 8601 with Z or a UTC offset) or epochMs and never reloads: while armed it applies to every later top-level document of that origin, before its first script, whoever loads it (reloads, navigations, Back, waking from sleep), so reload or navigate within the origin next, then check status. Date.now(), new Date() and Date() return the instant; explicit dates, parsing, Date.UTC, subclasses and instanceof stay native, and timers, performance.now, Intl formatting without a date, Temporal.Now, workers, frames, other tabs, the server and the system clock keep real time. Time zone emulation still applies; the native date input picker uses the real clock. The fixed clock never advances, so debounce, throttle, backoff and elapsed-time labels can stall: reset when done. One instant per tab, kept in memory only. A document of another origin, a change of agent control, write ownership, capability or human input on the page, or the tab leaving its workspace disarms it instead of installing it (status disarmed with a reason); status rechecks this too. reset stops future installs; a document that has the fixed Date keeps it until it reloads (reloadRequired). currentDocument says fixed, native or unknown (a navigation that may not have committed, a back-forward cache restore, an error page or a renderer exit). An expired write lease also disarms it.' },
  { name: 'browser_resize', category: 'Inspection', description: 'Set or reset the page viewport for responsive UI testing.' },
  {
    name: 'browser_zoom',
    category: 'Inspection',
    description: 'Read or change page zoom from 25% to 500% without resizing the browser chrome. Without an action it only reads the tab\'s zoom; '
      + 'in, out, reset and set change it, as the person\'s zoom does, for the site\'s tabs in the workspace unless the tab\'s zoom is isolated. '
      + 'reset also shows a page the person pinched at its normal scale again, except in an emulated phone viewport, which keeps its own scale.'
  },
  { name: 'browser_audio', category: 'Interaction', description: 'Mute or unmute one browser tab without changing site-wide sound permissions.' },
  { name: 'browser_screenshot', category: 'Inspection', description: 'Return a viewport, full page, element, or selected rectangle as an image: by default a compact JPEG that fits 1568x1568 pixels (a full page 1568 wide); detail full returns a PNG at the page\'s own resolution, and browser_screenshot_save writes one to a file. omitBackground leaves out the page\'s default white background, for a transparent PNG of an element, clip or full page. Optionally label up to 50 selected current snapshot refs in a viewport image with a bounded geometry legend. For a plain viewport capture, trackChanges returns an observationId; ifChangedSince with that id returns UNCHANGED and no image when the returned pixels are identical at the same page, scroll, viewport, zoom, forced CSS state and options, else the image with CHANGED, NEW or NOT_TRACKED. JPEG and downscaling can hide small changes. Unchanged pixels do not prove unchanged page state.' },
  {
    name: 'browser_frame_stream',
    category: 'Inspection',
    description: 'Watch one page change live, for games and animations, without a screenshot per step. '
      + 'action start begins a JPEG screencast of the page alone (maxWidth 64..1280, default 640; maxHeight 64..720, default 360; '
      + 'quality 1..100, default 60; everyNthFrame 1..10; bufferFrames 1..30, default 10) and returns cursor 0. '
      + 'action read returns up to maxFrames (1..4, default 1) frames newer than after, the newest ones, waiting up to waitMs (0..2000) for one; '
      + 'each frame has a sequence and epochMs, on the same clock as browser_key_sequence startEpochMs; pass the returned cursor as after next time. '
      + 'skipped counts newer frames not returned. action stop ends it. Frames arrive only while the page draws: none while it is hidden, '
      + 'and a still page sends none. The stream stops after 60 s without a read, on tab close and on a restart. Never wakes or selects a tab.'
  },
  { name: 'browser_pdf_save', category: 'Inspection', description: 'Save the rendered page as a collision-safe PDF in the download directory, optionally with heading bookmarks or the paper size from the page\'s CSS.' },
  { name: 'browser_screenshot_save', category: 'Inspection', description: 'Save the viewport as a collision-safe PNG in the download directory and return only its filename, path, MIME type, size in pixels, byte count and capture time (plus any forced CSS state note), never the image. Takes an optional portable filename and maxWidth/maxHeight 64..7680. Captures with more pixels than an 8K frame and PNGs over 64 MiB are refused, with at most two saves at once across workspaces. Rejects full-page, element, clip, annotation and JPEG options. The file can hold anything the page shows and stays on disk; omitting the image is not redaction.' },
  { name: 'browser_accessibility_audit', category: 'Inspection', description: 'Audit a page or element with local axe-core rules, save a volatile tab baseline, and compare stable rule-and-target fingerprints after a fix.' },
  { name: 'browser_computed_accessibility', category: 'Inspection', description: 'Read Chromium\'s computed accessibility for one element of the top-level document, chosen by a snapshot ref or a unique CSS selector: its role (such as spinbutton or listbox), whether Chromium leaves it out of the accessibility tree and why (allowlisted reason codes such as ariaHiddenElement, inertElement or notRendered), and allowlisted states such as expanded, selected, pressed, checked, required and readonly. States Chromium did not report are listed separately from false. The accessible name, description, value, related elements and node identifiers are never returned. Elements whose text could exceed 100,000 characters or 5,000 elements are refused before Chromium is asked. This is one browser\'s computed semantics at capture time, not screen-reader output or a conformance verdict; it does not pierce frames or shadow roots.' },
  {
    name: 'browser_quality_audit',
    category: 'Inspection',
    description: 'Run one bounded local audit across accessibility, observed Web Vitals, metadata and SEO, transport security, PWA readiness, ' +
      'retained Chromium issues, and agent readiness (WebMCP, llms.txt, ARD manifest, accessibility rules agents rely on) without inventing a synthetic score.'
  },
  { name: 'browser_performance', category: 'Inspection', description: 'Measure local Core Web Vitals plus navigation, resources, long tasks, bounded Long Animation Frame script attribution, and the custom tracks the page or its framework adds with performance.measure. Save a per-tab baseline and compare later measurements with explicit URL and environment compatibility checks.' },
  { name: 'browser_design_overview', category: 'Inspection', description: 'Summarize bounded computed colors, typography, media queries, and likely text-contrast issues without returning page text or CSS source.' },
  { name: 'browser_page_metadata', category: 'Inspection', description: 'Inspect bounded title, canonical, robots, social cards, alternates, icons, headings, and structured-data types without returning body content or full JSON-LD.' },
  { name: 'browser_security', category: 'Inspection', description: 'Inspect the current main document transport, TLS connection, and bounded certificate metadata without returning raw certificates.' },
  { name: 'browser_react', category: 'Inspection', description: 'Explicitly enable, inspect or disable bounded ReactDOM 19.2.4 production topology in one top-level workspace tab. Enabling requires a subsequent user-requested navigation or reload; never navigates automatically. Names/version claims are untrusted. Returns activation/readiness, partial limits and ephemeral subtree IDs; no props, state, context, keys, source or DOM text. Disabled hook residue remains until reload. This mixed tool requires write ownership.' },
  { name: 'browser_code_coverage', category: 'Inspection', description: 'Record bounded JavaScript and CSS usage in one workspace tab and report unused bytes without returning source code.' },
  { name: 'browser_cpu_profile', category: 'Inspection', description: 'Record bounded JavaScript CPU samples in one workspace tab and report the hottest functions by direct self time without returning source code, arguments, or page content.' },
  { name: 'browser_memory', category: 'Inspection', description: 'Compare bounded JavaScript heap and DOM counters against a per-tab runtime baseline, or sample the functions retaining live allocations, without returning object values, source code, or page content. take-heap-snapshot takes a V8 heap snapshot (pauses the page; at most 384 MiB) and keeps only per-class counts and self sizes, detached DOM nodes and documents still held, and native contexts; compare-heap-snapshots diffs two kept snapshots (default the two latest) to find what grows, such as closed frames or old routes still retained; list-heap-snapshots and clear-heap-snapshots manage the last four per tab. Never object values, strings or the graph.' },
  { name: 'browser_debug_report', category: 'Inspection', description: 'Summarize bounded console and network evidence for one workspace tab in a copy-ready, security-filtered report.' },
  { name: 'browser_video', category: 'Inspection', description: 'Record a specific tab, including a background tab, pause/resume/stop, edit styled annotations and ordered source-time clips, render or export a local WebM/VP9 video. Annotation kinds: text, callout, arrow, highlight, spotlight, click. Text supports caption/title/label presets, safe-margin placement anchors (e.g. bottom-center), or custom normalized x/y coordinates and width. Callouts add a heading, numbered step and pointer to endX/endY; automatic placement uses the opposite side. Use short copy and one main callout per step. Color is an accent; text stays contrasting. Theme, size, alignment, animation and arrow curvature are optional. Spotlights dim outside their rectangle. Overlays use source milliseconds and normalized 0..1 viewport coordinates. edit replaces supplied arrays. Recording captures target page pixels, including sensitive data; explicit start only. Optional original built-in music/SFX and imported PCM16 WAV audio: get lists audioAssets; import-audio requires audioPath and audioProvenance and external-request access; remove-audio removes unused imports. edit audio replaces output-time events (assetId/startMs/endMs, offsetMs, volume 0..1, fadeInMs/fadeOutMs, loop). Camera moves use ordered source-time cameras (normalized focus x/y, zoom 1..3, optional endX/endY/endZoom, easeMs); captions stay screen anchored. transition.durationMs enables fade-through-black cuts, zero disables. Audio exports as Opus with VP9 WebM. No page/microphone capture. Up to two minutes, 1280x720, 30 fps and 256 MiB per recording; three concurrent/retained in memory until cleared or the tab closes. Capture never switches the selected tab, regardless of Follow agent. Same-origin navigation is supported; keep Hronaut visible and each source viewport unchanged. Hiding/minimizing Hronaut, trusted UI occlusion, sleep, loss of authority or a prolonged frame gap pauses capture; resume explicitly. No capture during OS sleep is supported. Stop before editing/exporting; a stopped recording stays editable and exportable after its tab leaves the origin, while resume needs it back. get returns metadata, never video bytes. inspect reads only a stopped nonempty recording: require recordingId, expectedRevision, inclusive source startMs/endMs and maxFrames (1–12). Returns one numbered PNG plus actual retained sequences/timestamps and omissions; empty intervals return metadata only. Sampling is uniform by retained frame index; narrow the interval for detail. Original source pixels only, without edits/composition. Requires current access to the stored tab/workspace and a capability covering its origin; old capture permission is not continuing read authority. Limits: 8 MiB aggregate selected JPEGs, 4 MiB each, 1280x720 intrinsic dimensions, 2048x2048 sheet, 4 MiB returned PNG. One job, no queue; five seconds initiates cancellation, admission remains held through confirmed renderer exit and uncertain cleanup requires restart. These are operational bounds, not RSS or exact native interruption guarantees. timing pairs recording-relative monotonic observedAtMs with sourceTimeMs and a revision; compare only within the same recordingId. lastFrame reports capture-attempt bounds, not exact pixel time; pixelTime is unknown. Pauses freeze source time, not observation time; pause/resume/stop, interruption rollback and edits revise timing. Discard stale observations after revision/identity changes. Transport delay and sparse capture prevent precise event-to-pixel alignment. Export returns a collision-safe local path.' },
  { name: 'browser_repro', category: 'Inspection', description: 'Start, inspect, stop, clear, or export a privacy-safe human reproduction timeline for one workspace tab; typed form values are never recorded, and Playwright exports require explicit safe test inputs. While active, get returns checkpointContext; action=checkpoint accepts checkpoint {context, selector, condition: visible|hidden|text|checked|unchecked|count, text only for text, count only for count, reviewed:true}. Supply only intentionally approved expectation text (max240 characters); never copy private page text automatically. Non-count targets must be unique light-DOM elements. Count requires an explicit integer 0–500 and only structural tag selectors with optional :nth-of-type(N) and spaced child combinators, e.g. ul > li; hidden elements and zero matches count. Matching form controls, frames or editable regions reject the checkpoint, as do more than 500 matches or 2000 visited elements. Count exports use formatVersion 3. Alternatively use checkpoint {context, condition:urlPath, path, reviewed:true}, without selector/text/count: compare one reviewed serialized HTTP(S) pathname (max2048 characters), ignoring origin/query/fragment. URL-path records use formatVersion 4; page URL observation is limited to 16384 characters and uses no page JavaScript. Approved paths may be private; do not derive them automatically. This does not verify site identity, authentication or submission success. Text/visibility excludes form controls. Checked/unchecked permits only native checkbox/radio inputs outside editable regions without a mixed state, and reads no form values. Checkpoints store intended results separately from observedMatch and do not prove business success. Refresh and review after navigation/control changes.' },
  { name: 'browser_dom_changes', category: 'Inspection', description: 'Record bounded structural DOM mutations in one workspace tab without returning page text, markup, IDs, classes, or values.' },
  { name: 'browser_dom_mutation_source', category: 'Inspection', description: 'Capture the JavaScript stack behind the next change to one element: arm takes a selector for exactly one top-level light-DOM element (not html, head or body) on an HTTP(S) page, a kind (attribute-modified, subtree-modified for children added or removed anywhere below it, or node-removed) and durationMs from 1,000 to 120,000 (default 30,000); get reports it; cancel ends it. Hronaut sets a DOM breakpoint in its own debugger session, resumes the page at once when it pauses, keeps only the first matching change and then removes the breakpoint. The capture returns up to 20 frames (synchronous, then asynchronous with their boundary such as setTimeout) with function names, HTTP(S) script addresses as origin and path (no query or fragment) and 1-based positions in the code the browser ran, never locals, arguments, source, page text, markup or attribute and form values. Changes made from isolated worlds, such as Hronaut\'s own snapshot and find references, are ignored and the capture stays armed. While armed, a debugger statement also pauses the page briefly, which can change timing, and the tab stays awake. One capture per tab; arming again replaces it. It ends as invalidated on a cross-document navigation, removal of the element (it never moves to a replacement), a change of agent control, write ownership, capability or human input, Developer Tools opening, the debugger detaching or the renderer exiting. A finished capture stays readable until the next arm or a change of workspace control. It cannot arm while code coverage records, a CSS state preview is active, logpoints are armed or Developer Tools are open, and coverage, previews and logpoints cannot start, nor CSS provenance and rendered fonts run, while it is armed or after a renderer exit until its cleanup ran in the new renderer.' },
  { name: 'browser_live_region', category: 'Inspection', description: 'Record the text of one selected status, loading or result region at each DOM mutation callback, so transient updates missing from a later snapshot stay reviewable. start requires a CSS selector matching exactly one top-level light-DOM element (not html/body, form fields, editable content or frames); get, stop and clear manage the recording. Returns initial text, up to 100 changed observations of 1000 characters each (50000 total), callback and coalescing counts, authored role/aria-live/aria-atomic/aria-relevant/aria-busy tokens and a stop reason. Recording stops after five minutes, if the region becomes editable, on removal of the element, a full navigation, an agent pause or workspace control change. Selected page text can be private; nothing is persisted or exported. Results are DOM observations, not assistive-technology announcements.' },
  {
    name: 'browser_aria_notify',
    category: 'Inspection',
    description: 'Record the announcements the tab\'s top-level HTTP(S) page makes through document.ariaNotify and Element.ariaNotify, '
      + 'which never reach the DOM, so snapshots and browser_live_region cannot see them. '
      + 'start (durationMs 5,000 to 300,000, default 60,000) wraps both functions in the current and every new top-level document of the origin; '
      + 'get returns up to 100 announcements (1000 characters each, 50000 total) with time, text, priority, target '
      + '(document or element tag and authored role), the page address and the call site (function, script origin and path, line, column; no source maps); '
      + 'stop and clear end it and restore the functions. Frames are not recorded; supported:false means the page has no ariaNotify. '
      + 'Ends on expiry, leaving the origin, a pause or workspace control change, Developer Tools, the debugger detaching, a renderer exit or closing the tab. '
      + 'Text is page data; kept in memory only.'
  },
  { name: 'browser_css_state_preview', category: 'Inspection', description: 'Force CSS states (:hover, :active, :focus, :focus-visible, :focus-within, :target, and on audio or video :buffering or :stalled where Chromium supports them; not Chromium 156) on exactly one top-level light-DOM element (not html, head or body) for 1 to 60 seconds (default 30), so a component\'s hover, pressed, focus, target or media loading styling can be inspected or captured without moving the pointer. set needs selector and states; get reports it; clear removes it. One preview per tab; a new set replaces it. It also ends on expiry, navigation, removal of the element, pausing the agent, a workspace control change, opening Developer Tools or the person\'s reset in the address bar, and never moves to a replacement element. No pointer, click, focus or keyboard events are sent and DOM attributes do not change, so it proves styling only, not behavior; forced rules can still start transitions or load resources. Screenshots, element inspection and visual comparison taken meanwhile include cssStatePreview. CSS provenance is unavailable and code coverage cannot start while it is active.' },
  { name: 'browser_virtual_passkey', category: 'Inspection', description: 'Attach a software passkey authenticator (CTAP2, platform, discoverable credentials, user verification, automatic presence) to one tab for one exact localhost origin, so an app\'s passkey registration and sign-in can be tested without the computer\'s own authenticators or a native dialog. Requires a separate capability grant whose browser_virtual_passkey.origin constraint lists the exact origins (http or https, localhost or a subdomain of it, and an optional port); full-access credentials and profiles without it are refused. Every action takes origin. start (kind passkey by default, or security-key for a U2F key over USB with non-discoverable credentials and no user verification; userVerified default true for a passkey; durationMs 60,000 to 1,800,000, default 600,000) needs the tab already showing that origin, every frame at it and the page finished loading; configure switches userVerified so sign-ins requiring verification fail; status reports it; stop ends it. Only the page\'s own frames at the origin can use it: other tabs, popups and workspaces keep the real authenticators, and it ends at once when any frame starts loading another origin (before the request) or a frame of another origin is found in the page, on expiry, a change of agent control, pause, write ownership, capability or human input on the page, the person\'s stop in the address bar, Developer Tools opening, the debugger detaching, a renderer exit or closing the tab. Credentials live in memory only and are gone when it ends; the app\'s server keeps its accounts. Sign-in must name the credential (allowCredentials): a username-less sign-in that lists none fails with NotAllowedError in Hronaut\'s browser. A missing credential fails at once with NotAllowedError, failed verification likewise, a wrong relying party with SecurityError. Results give only counts of credentials, registrations and sign-in signatures the authenticator made (not what the page accepted), never credential IDs, keys or user names. The tab stays awake while it is active.' },
  { name: 'browser_visual_compare', category: 'Inspection', description: 'Optionally set a baseline clip in viewport CSS pixels; later comparisons retain that region and reject viewport, zoom, DPR, scroll or document drift. Scope metadata and pixel counts describe only the crop. Set a volatile viewport baseline, compare the same workspace tab later, and return changed-pixel metrics plus a chat-ready diff PNG.' },
  { name: 'browser_issues', category: 'Inspection', description: 'List or clear bounded Chromium Issues such as CORS, CSP, mixed-content, cookie, deprecation, quirks-mode, and stylesheet problems, plus observed HTTP Basic authentication challenges (origin and request kind only; when Hronaut asks the person to sign in, they answer in its own dialog, and agents never see what they type and cannot answer it).' },
  { name: 'browser_console', category: 'Inspection', description: 'Read or clear bounded sanitized console entries with repeat counts, distinct uncaught exceptions, and structured call stacks from a tab.' },
  { name: 'browser_diagnostic_logs', category: 'Inspection', description: 'Inspect, preserve across navigation, or clear the bounded Console and Network evidence for one workspace tab.' },
  { name: 'browser_network', category: 'Inspection', description: 'Read, search, property-filter, sort, limit, or clear bounded network request metadata, including duration, TTFB, and the exact browser, prefetch, disk-cache, or service-worker response source, from a tab.' },
  { name: 'browser_network_wait', category: 'Inspection', description: 'Wait without polling for a retained or future network request matching a URL pattern and optional method, resource type, status, or lifecycle phase; use a prior request ID cursor when an endpoint may repeat.' },
  { name: 'browser_network_search', category: 'Inspection', description: 'Search bounded sanitized URLs, headers, payloads, responses, retained WebSocket text, and server-sent events across recent requests; returns request IDs and short matching snippets for follow-up inspection.' },
  { name: 'browser_network_request', category: 'Inspection', description: 'Inspect one HTTP, WebSocket, or EventSource request with bounded bodies or messages, redacted secrets, response source, service-worker and Cache Storage provenance, initiator frames, redirect and Chromium-reported request relationships, browser timing, and parsed Server-Timing metrics; for HTTP(S), optionally return a sanitized cURL, PowerShell or fetch reproduction that must be reviewed before sharing or running.' },
  { name: 'browser_network_replay', category: 'Interaction', description: 'Replay one retained XMLHttpRequest inside its original tab and session without exposing its original credentials, headers, or body. GET and HEAD replay directly; every other method requires confirmSideEffects: true because it can repeat writes or other side effects.' },
  { name: 'browser_network_har', category: 'Inspection', description: 'Return or save a property-filtered, bounded, sanitized HAR 1.2 network log with bodies omitted by default; saved files use collision-safe names in Downloads.' },
  { name: 'browser_network_routes', category: 'Inspection', description: 'List, add, prioritize, set-enabled, remove, or clear temporary per-tab request mocks, failures, and individual network throttles. A mock\'s response.allowOrigin lets a page of another origin read it (CORS). set-enabled requires routeId and boolean enabled, retains private configuration/order/budget, and rejects pending or unknown application. Disabling permits future traffic through the next enabled rule or normal destination. Unconfirmed native application requires a separate explicit clear; future matching requests may reach their normal destination. Clear preserves tab-wide network emulation and cannot undo dispatched effects. A mock with holdUntilReleased captures one same-origin GET fetch or XMLHttpRequest from the top frame and keeps it pending for loading-state checks (up to holdSeconds, default 30, at most 120; at most 4 holds per tab); held lists captured requests, release answers one with its mock response exactly once, and cancel fails it. A hold that ends without release fails its request, never sends it on; navigation, clear, closing the tab and Developer Tools end holds.' },
  { name: 'browser_downloads', category: 'Inspection', description: 'List, pause, resume, cancel, retry, or clear downloads created by the selected agent workspace. retry downloads an entry with canRetry (cancelled or failed) again from its address as a new download in the workspace, which a later list shows; the old entry stays.' },
  { name: 'browser_download_copy', category: 'Inspection', description: 'Copy one completed download from browser_downloads in this workspace into an existing folder on the computer running Hronaut, byte for byte, under a new portable filename; the download and its record stay as they were. Requires a separate capability grant whose browser_download_copy.directory constraint lists the exact folders allowed; full-access credentials and profiles without it are refused. Takes downloadId, directory (one listed folder, exactly as written) and filename. The file must still be the one Hronaut recorded when the download finished (same device, inode, size, modification and change times), so downloads that finished before Hronaut last started, or files changed since, are refused. Up to 2 GiB, at most two copies at once. An existing name, a symbolic link included, is refused and never replaced; no move, rename, overwrite, folder creation, conversion or upload. The copy is created readable only by its owner where the system supports that, flushed to disk and checked to still be the file under that name in the same folder before COPIED is returned with its filename, path and byte count. A failure after the copy began removes only its own partial file; NOT_COPIED means nothing was written; COPY_OUTCOME_UNKNOWN means a file may remain, COPIED_UNCONFIRMED means the copy was written but the result was lost. Do not retry either of those blindly.' },
  { name: 'browser_evaluate_file', category: 'Interaction', description: 'Execute one exact authorized UTF-8 file (at most 64 KiB) in the bound HTTP(S) document. Linux filesystem namespace and procfs only, including mounted filesystems; no local-disk provenance or hard IO deadline guarantee. Requires a separate whole source-tuple capability grant; full-access credentials and ordinary evaluation grants are insufficient. Source path, raw SHA-256, workspace, tab and expected origin are bound together. Supply matching outer workspaceId/tabId. Open-world page JavaScript; digest is identity, not safety, and origin is not an egress restriction. No automatic replay after any outcome.' },
  { name: 'browser_evaluate', category: 'Inspection', description: 'Evaluate JavaScript and return a JSON-safe result. Waits up to timeoutMs (default 30000) for a returned promise; a script still running then reports OUTCOME_UNKNOWN and may keep running in the page.' },
  { name: 'browser_workers', category: 'Inspection', description: 'List the tab\'s own dedicated workers, or evaluate JavaScript in one of them. list returns opaque handles for at most 16 workers that the top-level HTTP(S) document created directly from scripts of its own origin; workers of frames, blob: or data: workers and any over the limit are only counted, and shared, service and nested workers are not reported. evaluate takes one handle from the tab\'s latest list and a script, awaits a returned promise up to timeoutMs (default 30000) and returns its JSON value, cut to a preview past 100,000 characters. A new list, a navigation or reload, a workspace control change, Developer Tools or the worker ending retires handles; nothing falls back to another worker or the page. A script still running at its deadline is stopped and reports OUTCOME_UNKNOWN, and is never retried.' },
  { name: 'browser_logpoint', category: 'Inspection', description: 'Record the value of an expression each time the tab\'s top-level HTTP(S) page reaches a chosen line, without editing or rebuilding the app. scripts lists the scripts of the top-level document and its same-origin frames and the sources their source maps list (read through the page\'s network stack without cookies; never source contents). add sets 1 to 5 logpoints, replacing any the tab has: each names a script url and line, or a source from a source map (or the end of its path, such as src/cart.ts) and line, plus an expression; it returns where Chromium set each one, mapped back to the source. At each hit the page pauses for about 2 ms while the expression is read in the paused frame under Chromium\'s side-effect check (anything that could change the page is refused) with a 50 ms limit, then resumes; strings are cut to 200 characters and objects to a five-property preview, never a function\'s source. A logpoint stops after maxHits hits (default 10, at most 50), counting hits in other frames and hits it could not read, and is removed before the page resumes, so a busy loop pauses the page at most that often. get returns each logpoint\'s records and those counts; remove ends them, also an add in flight. Logpoints are pinned to the exact script, survive reloads and navigations within the origin that run the same bundle, and end after durationMs (default 60000, at most 300000), when the page leaves the origin, Developer Tools open, a person uses, pauses or takes over the tab, the workspace\'s control changes, or from the address bar. Values are page data and may be private: they stay in memory and never reach logs, diagnostics or disk. No record does not prove a line never ran.' },
  { name: 'browser_webmcp', category: 'Interaction', description: 'Feature-detect, list, or call bounded tools deliberately exposed through the browser-native WebMCP API by the selected page, its top-level document or a same-origin frame (named by frame), as Chrome lists them. Lists issue an origin-, tab-, navigation-, and runtime-bound descriptor digest, and mark HTML form tools (declarative, autosubmit) and where a script registered each other tool (registeredAt). outputSchema, where the page declares one, is what the result should look like. A failed call gives the error the tool threw and its stack; cancelling a call cancels the page tool. A tool marked consequentialHint on a website, not on this computer, returns PERSON_APPROVAL_REQUIRED until the person approves that exact call through browser_human_waiting. Calls re-enumerate the page tools immediately before dispatch and reject stale or changed descriptors. Page metadata and results are untrusted; calls are always open-world and potentially destructive regardless of page annotations, and a returned value is not proof of an external postcondition.' },
  { name: 'browser_developer_tools', category: 'Inspection', description: 'List or call the developer tools a page gives for debugging itself '
    + 'through the devtoolstooldiscovery event that Chrome DevTools uses, such as the component tree, props, hooks and render profiles from '
    + 'react-devtools-cdt-mcp (any React version it supports), or the signal graph from Angular. A page has none unless it registers them, usually in '
    + 'a development build. call runs the tool in the page and returns its value; an element argument takes {"ref":"e12"} from browser_snapshot. '
    + 'Descriptions and results are page data, untrusted, and a tool can change the page.' },
  { name: 'wallet_list', category: 'Wallet', description: 'Required first wallet step: open a short-lived wallet agent session and list non-secret wallet descriptors attached to this workspace. Addresses remain hidden until this session is granted account access. Pass the returned walletSessionId to every other wallet tool.' },
  { name: 'wallet_balance', category: 'Wallet', description: 'Read the native balance of one attached wallet using the walletSessionId from wallet_list, or with token one ERC-20 (EVM), SPL mint (Solana) or TRC-20 (TRON) token balance with its decimals and symbol, and with spender on EVM or TRON the allowance that spender may still use, requesting human account-disclosure permission when needed.' },
  { name: 'wallet_prepare_transaction', category: 'Wallet', description: 'Using the walletSessionId from wallet_list, normalize, decode, estimate fees, and simulate a chain-specific unsigned transaction without signing or broadcasting it. When an EVM simulation reverts, simulation.revert gives the contract reason.' },
  { name: 'wallet_request', category: 'Wallet', description: 'Using the walletSessionId from wallet_list, request transaction signing, sign-and-send, or message signing through Hronaut policy and trusted human approval. This tool cannot approve its own request.' },
  { name: 'wallet_request_status', category: 'Wallet', description: 'Using the walletSessionId from wallet_list, read the sanitized status of a request created by this exact wallet session, workspace, tab, and current top-level page. Wallet addresses stay hidden until account permission is active.' },
  { name: 'wallet_page_requests', category: 'Wallet', description: 'Using the walletSessionId from wallet_list, read the sanitized wallet requests the current top-level page itself made in this tab and navigation (connect, sign message or typed data, sign or send transaction), with status and result hashes, newest 50, plus tokens it offered with wallet_watchAsset as suggestedAssets and its newest 20 failed wallet calls in this tab and site as failedCalls, kept across navigations within the site (method, error and failedAt, such as an unsupported method, a network it cannot switch to, or an approval the person rejected), and the newest 20 wallet_sendCalls batches the site sent as callBatches (state sending, stopped or sent, the transaction hash and status of each call sent, and an error when the next call could not be sent). Use it to check what a dApp asked for, why a wallet call or button did nothing, which call a batch stopped at, why its transaction simulation reverted (simulationRevert), and whether a human approved it. Read-only; it cannot approve or reject. Wallet addresses stay hidden until account permission is active.' },
  { name: 'wallet_cancel_request', category: 'Wallet', description: 'Using the walletSessionId from wallet_list, cancel a pending request created by this exact wallet session, workspace, tab, and current top-level page.' }
]

export const BROWSER_TOOL_CATALOG: AdvertisedBrowserToolDefinition[] = BROWSER_TOOL_BASE_CATALOG.map((tool) => ({
  ...tool,
  ...BROWSER_TOOL_METADATA[tool.name]
}))

const ESSENTIALS_TOOL_NAMES = new Set([
  'browser_workspaces',
  'browser_saved_workspaces',
  'browser_status',
  'browser_show',
  'browser_request_user_attention',
  'browser_user_attention',
  'browser_element_comments',
  'browser_tabs',
  'browser_new_tab',
  'browser_select_tab',
  'browser_close_tab',
  'browser_navigate',
  'browser_history',
  'browser_snapshot',
  'browser_public_outcome',
  'browser_find',
  'browser_click',
  'browser_dialog',
  'browser_type',
  'browser_select',
  'browser_fill_form',
  'browser_steps',
  'browser_hover',
  'browser_drag',
  'browser_scroll',
  'browser_press',
  'browser_file_upload',
  'browser_wait',
  'browser_screenshot',
  'browser_video',
  'browser_downloads',
  'wallet_list',
  'wallet_balance',
  'wallet_prepare_transaction',
  'wallet_request',
  'wallet_request_status',
  'wallet_page_requests',
  'wallet_cancel_request'
])

const QA_TOOL_NAMES = new Set([
  ...ESSENTIALS_TOOL_NAMES,
  'browser_screenshot_save',
  'browser_download_copy',
  'browser_file_drop',
  'browser_insert_text',
  'browser_fill_from_file',
  'browser_hold_key',
  'browser_key_sequence',
  'browser_frame_stream',
  'browser_wheel',
  'browser_touch',
  'browser_human_waiting',
  'browser_preflight',
  'browser_continuity',
  'browser_audit_receipts',
  'browser_task_runs',
  'browser_reconciliation',
  'browser_element_inspect',
  'browser_media_state',
  'browser_image_state',
  'browser_generate_locator',
  'browser_emulate',
  'browser_page_lifecycle',
  'browser_fixed_date',
  'browser_virtual_passkey',
  'browser_resize',
  'browser_zoom',
  'browser_accessibility_audit',
  'browser_computed_accessibility',
  'browser_aria_notify',
  'browser_quality_audit',
  'browser_performance',
  'browser_design_overview',
  'browser_page_metadata',
  'browser_security',
  'browser_debug_report',
  'browser_visual_compare',
  'browser_issues',
  'browser_console',
  'browser_diagnostic_logs',
  'browser_network',
  'browser_network_wait',
  'browser_network_search',
  'browser_network_request',
  'browser_network_har',
  'browser_webmcp',
  'browser_developer_tools',
  'browser_react'
])

export function mcpToolCatalogForSet(toolSet: McpToolSet): AdvertisedBrowserToolDefinition[] {
  if (toolSet === 'complete') return BROWSER_TOOL_CATALOG.map((tool) => ({ ...tool }))
  const selectedNames = toolSet === 'essentials' ? ESSENTIALS_TOOL_NAMES : QA_TOOL_NAMES
  return BROWSER_TOOL_CATALOG.filter(({ name }) => selectedNames.has(name)).map((tool) => ({ ...tool }))
}
