import type { AdvertisedBrowserToolDefinition } from './tool-catalog.js'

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

/** Each tool's title and what it may do, as clients show them. */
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

export type BrowserToolName = keyof typeof BROWSER_TOOL_METADATA
