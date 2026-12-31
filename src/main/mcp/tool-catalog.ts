// Every MCP tool in the order clients list them. What a tool is, and what its calls may do, is in its own folder.
import { MCP_TOOL_SETS, type McpToolSet } from '../../shared/mcp-tool-sets.js'
import type { ToolDefinition } from './tools/tool-definition.js'
import { browserHumanWaiting } from './tools/browser-human-waiting/definition.js'
import { browserContinuity } from './tools/browser-continuity/definition.js'
import { browserPreflight } from './tools/browser-preflight/definition.js'
import { browserAuditReceipts } from './tools/browser-audit-receipts/definition.js'
import { browserTaskRuns } from './tools/browser-task-runs/definition.js'
import { browserReconciliation } from './tools/browser-reconciliation/definition.js'
import { browserWorkspaces } from './tools/browser-workspaces/definition.js'
import { browserSavedWorkspaces } from './tools/browser-saved-workspaces/definition.js'
import { browserStatus } from './tools/browser-status/definition.js'
import { browserShow } from './tools/browser-show/definition.js'
import { browserRequestUserAttention } from './tools/browser-request-user-attention/definition.js'
import { browserUserAttention } from './tools/browser-user-attention/definition.js'
import { browserElementComments } from './tools/browser-element-comments/definition.js'
import { browserTabs } from './tools/browser-tabs/definition.js'
import { browserNewTab } from './tools/browser-new-tab/definition.js'
import { browserSelectTab } from './tools/browser-select-tab/definition.js'
import { browserCloseTab } from './tools/browser-close-tab/definition.js'
import { browserBookmarks } from './tools/browser-bookmarks/definition.js'
import { browserVisitHistory } from './tools/browser-visit-history/definition.js'
import { browserSiteData } from './tools/browser-site-data/definition.js'
import { browserStorage } from './tools/browser-storage/definition.js'
import { browserStorageChanges } from './tools/browser-storage-changes/definition.js'
import { browserStorageUsage } from './tools/browser-storage-usage/definition.js'
import { browserIndexeddb } from './tools/browser-indexeddb/definition.js'
import { browserPwaLifecycle } from './tools/browser-pwa-lifecycle/definition.js'
import { browserPwa } from './tools/browser-pwa/definition.js'
import { browserNavigate } from './tools/browser-navigate/definition.js'
import { browserHistory } from './tools/browser-history/definition.js'
import { browserSnapshot } from './tools/browser-snapshot/definition.js'
import { browserPublicOutcome } from './tools/browser-public-outcome/definition.js'
import { browserFind } from './tools/browser-find/definition.js'
import { browserElementInspect } from './tools/browser-element-inspect/definition.js'
import { browserImageState } from './tools/browser-image-state/definition.js'
import { browserMediaState } from './tools/browser-media-state/definition.js'
import { browserGenerateLocator } from './tools/browser-generate-locator/definition.js'
import { browserClick } from './tools/browser-click/definition.js'
import { browserDialog } from './tools/browser-dialog/definition.js'
import { browserType } from './tools/browser-type/definition.js'
import { browserSelect } from './tools/browser-select/definition.js'
import { browserFillForm } from './tools/browser-fill-form/definition.js'
import { browserSteps } from './tools/browser-steps/definition.js'
import { browserHover } from './tools/browser-hover/definition.js'
import { browserDrag } from './tools/browser-drag/definition.js'
import { browserWheel } from './tools/browser-wheel/definition.js'
import { browserTouch } from './tools/browser-touch/definition.js'
import { browserScroll } from './tools/browser-scroll/definition.js'
import { browserPress } from './tools/browser-press/definition.js'
import { browserInsertText } from './tools/browser-insert-text/definition.js'
import { browserHoldKey } from './tools/browser-hold-key/definition.js'
import { browserKeySequence } from './tools/browser-key-sequence/definition.js'
import { browserFillFromFile } from './tools/browser-fill-from-file/definition.js'
import { browserFileUpload } from './tools/browser-file-upload/definition.js'
import { browserFileDrop } from './tools/browser-file-drop/definition.js'
import { browserWait } from './tools/browser-wait/definition.js'
import { browserEmulate } from './tools/browser-emulate/definition.js'
import { browserPageLifecycle } from './tools/browser-page-lifecycle/definition.js'
import { browserFixedDate } from './tools/browser-fixed-date/definition.js'
import { browserResize } from './tools/browser-resize/definition.js'
import { browserZoom } from './tools/browser-zoom/definition.js'
import { browserAudio } from './tools/browser-audio/definition.js'
import { browserScreenshot } from './tools/browser-screenshot/definition.js'
import { browserFrameStream } from './tools/browser-frame-stream/definition.js'
import { browserPdfSave } from './tools/browser-pdf-save/definition.js'
import { browserScreenshotSave } from './tools/browser-screenshot-save/definition.js'
import { browserAccessibilityAudit } from './tools/browser-accessibility-audit/definition.js'
import { browserComputedAccessibility } from './tools/browser-computed-accessibility/definition.js'
import { browserQualityAudit } from './tools/browser-quality-audit/definition.js'
import { browserPerformance } from './tools/browser-performance/definition.js'
import { browserDesignOverview } from './tools/browser-design-overview/definition.js'
import { browserPageMetadata } from './tools/browser-page-metadata/definition.js'
import { browserSecurity } from './tools/browser-security/definition.js'
import { browserReact } from './tools/browser-react/definition.js'
import { browserCodeCoverage } from './tools/browser-code-coverage/definition.js'
import { browserCpuProfile } from './tools/browser-cpu-profile/definition.js'
import { browserMemory } from './tools/browser-memory/definition.js'
import { browserDebugReport } from './tools/browser-debug-report/definition.js'
import { browserVideo } from './tools/browser-video/definition.js'
import { browserRepro } from './tools/browser-repro/definition.js'
import { browserDomChanges } from './tools/browser-dom-changes/definition.js'
import { browserDomMutationSource } from './tools/browser-dom-mutation-source/definition.js'
import { browserLiveRegion } from './tools/browser-live-region/definition.js'
import { browserAriaNotify } from './tools/browser-aria-notify/definition.js'
import { browserCssStatePreview } from './tools/browser-css-state-preview/definition.js'
import { browserVirtualPasskey } from './tools/browser-virtual-passkey/definition.js'
import { browserVisualCompare } from './tools/browser-visual-compare/definition.js'
import { browserIssues } from './tools/browser-issues/definition.js'
import { browserConsole } from './tools/browser-console/definition.js'
import { browserDiagnosticLogs } from './tools/browser-diagnostic-logs/definition.js'
import { browserNetwork } from './tools/browser-network/definition.js'
import { browserNetworkWait } from './tools/browser-network-wait/definition.js'
import { browserNetworkSearch } from './tools/browser-network-search/definition.js'
import { browserNetworkRequest } from './tools/browser-network-request/definition.js'
import { browserNetworkReplay } from './tools/browser-network-replay/definition.js'
import { browserNetworkHar } from './tools/browser-network-har/definition.js'
import { browserNetworkRoutes } from './tools/browser-network-routes/definition.js'
import { browserDownloads } from './tools/browser-downloads/definition.js'
import { browserDownloadCopy } from './tools/browser-download-copy/definition.js'
import { browserEvaluateFile } from './tools/browser-evaluate-file/definition.js'
import { browserEvaluate } from './tools/browser-evaluate/definition.js'
import { browserWorkers } from './tools/browser-workers/definition.js'
import { browserLogpoint } from './tools/browser-logpoint/definition.js'
import { browserWebmcp } from './tools/browser-webmcp/definition.js'
import { browserDeveloperTools } from './tools/browser-developer-tools/definition.js'
import { walletList } from './tools/wallet-list/definition.js'
import { walletBalance } from './tools/wallet-balance/definition.js'
import { walletPrepareTransaction } from './tools/wallet-prepare-transaction/definition.js'
import { walletRequest } from './tools/wallet-request/definition.js'
import { walletRequestStatus } from './tools/wallet-request-status/definition.js'
import { walletPageRequests } from './tools/wallet-page-requests/definition.js'
import { walletCancelRequest } from './tools/wallet-cancel-request/definition.js'

export const BROWSER_TOOL_CATALOG: readonly ToolDefinition[] = [
  browserHumanWaiting,
  browserContinuity,
  browserPreflight,
  browserAuditReceipts,
  browserTaskRuns,
  browserReconciliation,
  browserWorkspaces,
  browserSavedWorkspaces,
  browserStatus,
  browserShow,
  browserRequestUserAttention,
  browserUserAttention,
  browserElementComments,
  browserTabs,
  browserNewTab,
  browserSelectTab,
  browserCloseTab,
  browserBookmarks,
  browserVisitHistory,
  browserSiteData,
  browserStorage,
  browserStorageChanges,
  browserStorageUsage,
  browserIndexeddb,
  browserPwaLifecycle,
  browserPwa,
  browserNavigate,
  browserHistory,
  browserSnapshot,
  browserPublicOutcome,
  browserFind,
  browserElementInspect,
  browserImageState,
  browserMediaState,
  browserGenerateLocator,
  browserClick,
  browserDialog,
  browserType,
  browserSelect,
  browserFillForm,
  browserSteps,
  browserHover,
  browserDrag,
  browserWheel,
  browserTouch,
  browserScroll,
  browserPress,
  browserInsertText,
  browserHoldKey,
  browserKeySequence,
  browserFillFromFile,
  browserFileUpload,
  browserFileDrop,
  browserWait,
  browserEmulate,
  browserPageLifecycle,
  browserFixedDate,
  browserResize,
  browserZoom,
  browserAudio,
  browserScreenshot,
  browserFrameStream,
  browserPdfSave,
  browserScreenshotSave,
  browserAccessibilityAudit,
  browserComputedAccessibility,
  browserQualityAudit,
  browserPerformance,
  browserDesignOverview,
  browserPageMetadata,
  browserSecurity,
  browserReact,
  browserCodeCoverage,
  browserCpuProfile,
  browserMemory,
  browserDebugReport,
  browserVideo,
  browserRepro,
  browserDomChanges,
  browserDomMutationSource,
  browserLiveRegion,
  browserAriaNotify,
  browserCssStatePreview,
  browserVirtualPasskey,
  browserVisualCompare,
  browserIssues,
  browserConsole,
  browserDiagnosticLogs,
  browserNetwork,
  browserNetworkWait,
  browserNetworkSearch,
  browserNetworkRequest,
  browserNetworkReplay,
  browserNetworkHar,
  browserNetworkRoutes,
  browserDownloads,
  browserDownloadCopy,
  browserEvaluateFile,
  browserEvaluate,
  browserWorkers,
  browserLogpoint,
  browserWebmcp,
  browserDeveloperTools,
  walletList,
  walletBalance,
  walletPrepareTransaction,
  walletRequest,
  walletRequestStatus,
  walletPageRequests,
  walletCancelRequest
]

/** The tool that asks for a review of one call; without it a session has none to pass. */
export const REVIEW_TOOL_NAME = browserHumanWaiting.name

const definitions = new Map(BROWSER_TOOL_CATALOG.map(tool => [tool.name, tool]))

export function toolDefinition(name: string): ToolDefinition {
  const tool = definitions.get(name)
  if (!tool) throw new Error(`Unknown browser tool: ${name}`)
  return tool
}

/** The tools a session with this tool set gets: each set also has every tool of the smaller ones. */
export function mcpToolCatalogForSet(toolSet: McpToolSet): ToolDefinition[] {
  return BROWSER_TOOL_CATALOG.filter(tool => MCP_TOOL_SETS.indexOf(tool.toolSet) <= MCP_TOOL_SETS.indexOf(toolSet))
}
