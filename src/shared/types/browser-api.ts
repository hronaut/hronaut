import type { PwaLifecycleOptions, PwaLifecycleReport } from '../pwa-lifecycle.js'
import type { IncidentCaptureInput, IncidentDraft, IncidentReviewInput, IncidentPreview } from '../incident-package.js'
import type { BrowserReproCheckpointInput } from '../repro-checkpoint.js'
import type { BrowserImportApi } from '../browser-import.js'
import type { BrowserVideoState, ShellVideoOptions } from '../video.js'
import type { BrowserInspectorIssuesReport } from './page-problems.js'
import type { BrowserEnvironmentSettings, BrowserViewportEmulation } from './emulation.js'
import type {
  BrowserState,
  BrowserTabGroupUpdate,
  BrowserWorkspaceCreateOptions,
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationPolicy,
  BrowserWorkspaceSite,
  BrowserWorkspaceStorageTransferOptions,
  BrowserWorkspaceStorageTransferResult,
  DroppedLinkTarget,
  NavigateOptions,
  NewTabOptions
} from './browser-state.js'
import type { McpTabActivity, UserAttentionRequest } from './mcp-status.js'
import type { BrowserElementInspection, BrowserElementInspectionOptions } from './element-inspection.js'
import type { BrowserAccessibilityAudit, BrowserAccessibilityAuditOptions } from './accessibility-audit.js'
import type { BrowserPerformanceOptions, BrowserPerformanceReport } from './performance-report.js'
import type {
  BrowserDesignOverviewReport,
  BrowserPageMetadataReport,
  BrowserQualityAudit,
  BrowserSecurityReport
} from './page-reports.js'
import type {
  BrowserCodeCoverageOptions,
  BrowserCodeCoverageResult,
  BrowserCpuProfileOptions,
  BrowserCpuProfileResult,
  BrowserMemoryOptions,
  BrowserMemoryReport
} from './profiling.js'
import type {
  BrowserConsoleMessage,
  BrowserNetworkHar,
  BrowserNetworkHarExport,
  BrowserNetworkHarOptions,
  BrowserNetworkHarSaveOptions,
  BrowserNetworkReplayResult,
  BrowserNetworkRequest,
  BrowserNetworkRequestDetails,
  BrowserNetworkRouteInput,
  BrowserNetworkRouteMoveDirection,
  BrowserNetworkRouteSummary,
  BrowserNetworkSearchOptions,
  BrowserNetworkSearchResult
} from './console-network.js'
import type {
  BrowserDebugReport,
  BrowserDebugReportOptions,
  BrowserReproAction,
  BrowserReproRecording
} from './debug-and-repro.js'
import type { BrowserDomChangesAction, BrowserDomChangesReport } from './dom-observation.js'
import type {
  BrowserAreaCaptureResult,
  BrowserElementCaptureResult,
  BrowserElementSelection,
  BrowserFindOptions,
  BrowserFindPageKey,
  BrowserFindResult,
  BrowserPageCaptureOptions,
  BrowserPageCaptureResult,
  BrowserPdfExport,
  BrowserPdfOptions,
  BrowserSnapshotCopyResult,
  BrowserVisualCompareOptions,
  BrowserVisualCompareView,
  BrowserZoomOptions
} from './capture.js'
import type {
  BrowserIndexedDbOptions,
  BrowserIndexedDbReport,
  BrowserStorageChangesOptions,
  BrowserStorageChangesReport,
  BrowserStorageOptions,
  BrowserStorageResult,
  BrowserStorageUsageReport
} from './storage.js'
import type { BrowserPwaOptions, BrowserPwaReport } from './pwa.js'

/** The tabs and their state, split view included. */
export interface HronautTabsApi {
  getState(): Promise<BrowserState>
  onStateChanged(listener: (state: BrowserState) => void): () => void
  /** Tells main the shell drew the last state it was sent, so it can send the next. */
  stateDrawn(): void
  onMcpTabActivity(listener: (activity: McpTabActivity) => void): () => void
  openHome(): Promise<BrowserState>
  /** Home's Tabs view, with its search field focused: Search tabs. */
  openHomeTabs(): Promise<BrowserState>
  newTab(options?: NewTabOptions): Promise<BrowserState>
  reopenClosedTab(closedTabId?: string): Promise<BrowserState>
  selectTab(tabId: string): Promise<BrowserState>
  closeTab(tabId: string): Promise<BrowserState>
  /** Closes the tabs selected together in the tab strip, as Ctrl/Cmd+W does on one of them. */
  closeTabs(tabIds: readonly string[]): Promise<BrowserState>
  openSplitView(tabId: string): Promise<BrowserState>
  updateSplitView(updates: {
    orientation?: import('../split-view.js').BrowserSplitOrientation
    ratio?: number
    swap?: boolean
  }): Promise<BrowserState>
  closeSplitView(): Promise<BrowserState>
  setTabLabel(tabId: string, label: string): Promise<{ state: BrowserState; status: 'saved' | 'durability-unconfirmed' }>
  setTabPinned(tabId: string, pinned: boolean): Promise<BrowserState>
  setTabSleeping(tabId: string, sleeping: boolean): Promise<BrowserState>
  /** With `takeOver`, a pause records that the person took the tab over, and the resume that ends it hands it back. */
  setTabAgentPaused(tabId: string, paused: boolean, options?: { takeOver?: boolean }): Promise<BrowserState>
  setTabPageLifecycle(tabId: string, state: 'active' | 'frozen'): Promise<BrowserState>
  sleepInactiveTabs(): Promise<BrowserState>
  reorderTab(tabId: string, targetTabId: string, placement: 'before' | 'after'): Promise<BrowserState>
  /** Moves the tabs selected in the strip or rail together, in their order, before or after the target tab. */
  reorderTabs(tabIds: readonly string[], targetTabId: string, placement: 'before' | 'after'): Promise<BrowserState>
  /**
   * Opens the text of a link or other text dropped on the tab strip or rail where it was dropped; text that is no
   * address searches. A javascript: address opens nothing.
   */
  dropLink(text: string, target: DroppedLinkTarget): Promise<BrowserState>
  /** Gives the keyboard to the page in view, as F6 does from Chrome's toolbar. */
  focusActivePage(): Promise<void>
  /** Shows the tab's menu, which acts on all the selected tabs when the tab is one of several selected ones. */
  showTabContextMenu(tabId: string, selectedTabIds?: readonly string[]): Promise<void>
  setTabMuted(tabId: string, muted: boolean): Promise<BrowserState>
  setAllTabsMuted(muted: boolean): Promise<BrowserState>
  setTabHumanInteractionLocked(tabId: string, locked: boolean): Promise<BrowserState>
  setAllHumanInteractionLocked(locked: boolean): Promise<BrowserState>
}

/** A tab's navigation, find in page, zoom, Save as PDF and Developer Tools. */
export interface HronautNavigationApi {
  navigate(options: NavigateOptions): Promise<BrowserState>
  back(tabId?: string): Promise<BrowserState>
  forward(tabId?: string): Promise<BrowserState>
  /** Shows the pages the tab's Back or Forward arrow goes through, as a list opening at the anchor, in CSS pixels; false when there was none to show. */
  showHistoryMenu(options: { tabId: string; direction: 'back' | 'forward'; anchor?: { x: number; y: number } }): Promise<boolean>
  /** Opens the page Back or Forward goes to, or the tab's own page for Reload, in a new tab beside the tab; behind unless active. */
  openNavigationInNewTab(options: { tabId: string; target: 'back' | 'forward' | 'reload'; active: boolean }): Promise<BrowserState>
  reload(tabId?: string): Promise<BrowserState>
  /** Asks the person whether to open the page the tab refused for its website's certificate, and opens it if they choose to. */
  proceedPastCertificateError(tabId: string): Promise<BrowserState>
  reloadIgnoringCache(tabId?: string): Promise<BrowserState>
  stop(tabId?: string): Promise<BrowserState>
  findInPage(options: BrowserFindOptions): Promise<BrowserFindResult>
  /**
   * Ends the page search, leaving the active match selected as Chrome's find bar does when it closes; with activateMatch,
   * also clicks it, as Ctrl+Enter there does, and with clearSelection, clears the selection instead.
   */
  stopFindInPage(tabId?: string, options?: { activateMatch?: boolean; clearSelection?: boolean }): Promise<void>
  /** Sends a key pressed in the Find field on to the tab's page, as Chrome's find bar does with the keys that scroll it. */
  forwardFindKey(tabId: string, key: BrowserFindPageKey): Promise<void>
  /** The text selected in the tab's page, of at most 250 characters, which Find opens with, as Chrome's find bar does. */
  findSelectionText(tabId: string): Promise<string>
  setZoom(options: BrowserZoomOptions): Promise<BrowserState>
  /** Saves the page as a PDF in the downloads folder; null when that folder cannot be written to and the person cancels the save dialog. */
  savePdf(options?: BrowserPdfOptions): Promise<BrowserPdfExport | null>
  toggleDevTools(tabId?: string): Promise<boolean>
  /** Opens Developer Tools on the Console, or turns open ones to it. */
  showDevToolsConsole(tabId?: string): Promise<boolean>
}

/** Undo for the person's latest reversible action. */
export interface HronautUndoApi {
  /** Main offers to undo the person's latest reversible action, such as closing a tab. */
  onUndoOffered(listener: (offer: import('../undo.js').UndoOffer) => void): () => void
  /** Main ended an offer: Undo was used, the toast closed, a newer action replaced it or its time ran out. */
  onUndoEnded(listener: (token: string) => void): () => void
  /** Undoes the offered action. False when it is no longer offered or nothing came back. */
  undo(token: string): Promise<boolean>
  /** The person is on the Undo toast, so the offer stays while the toast does, up to a minute. */
  holdUndo(token: string): Promise<void>
  /** The Undo toast closed without Undo. */
  finishUndo(token: string): Promise<void>
}

/** Agents' requests for the person's attention. */
export interface HronautAttentionApi {
  /** The open requests, oldest first. */
  getUserAttentions(): Promise<UserAttentionRequest[]>
  /** Answers the open plain request from its agent's card. False when that request is no longer open. */
  answerUserAttention(id: string, answer: 'resolved' | 'skipped' | 'dismissed'): Promise<boolean>
  onUserAttentionsChanged(listener: (requests: UserAttentionRequest[]) => void): () => void
  onUserAttentionRequested(listener: () => void): () => void
}

/** Create QR Code. */
export interface HronautQrCodeApi {
  /** Copies the image of the text's QR code, as Create QR Code's Copy does. */
  copyQrCode(text: string): Promise<void>
  /** Saves the image of the text's QR code as a download from the tab's workspace, named after the address it was made for. */
  downloadQrCode(request: { tabId: string; text: string; address: string }): Promise<void>
  /** Create QR Code in a page's menu, for the tab and the address of its page or image. */
  onQrCodeRequested(listener: (request: { tabId: string; address: string }) => void): () => void
}

/** The app itself: its window, Quit and the clipboard. */
export interface HronautAppApi {
  show(): Promise<void>
  quit(): Promise<void>
  copyText(text: string): Promise<void>
}

/** What main asks the shell for from its menus, shortcuts and Home. */
export interface HronautShellRequestsApi {
  /** The listener's promise, when it returns one, settles once the shortcut is carried out. */
  onShortcutRequested(listener: (action: import('../browser-shortcuts.js').BrowserShortcutAction) => unknown): () => void
  onHomeWorkspaceEditorRequested(listener: (request: import('../home-workspaces.js').HomeWorkspaceEditorRequest) => void): () => void
  onTabGroupEditRequested(listener: (groupId: string) => void): () => void
  /** A menu asked for a new tab in the workspace, or in the active tab's workspace when it names none. */
  onNewTabRequested(listener: (workspaceId: string | undefined, besideTabId?: string) => void): () => void
  /** Show Full History in Back's or Forward's list asked for the history panel. */
  onVisitHistoryRequested(listener: () => void): () => void
  /** A tab's menu asked to bookmark the open tabs of its workspace, or of no workspace for null. */
  onBookmarkAllTabsRequested(listener: (workspaceId: string | null) => void): () => void
  /** Paste and Go or Paste and Search in the address field's menu, with the clipboard text to open. */
  onAddressPasteAndGo(listener: (text: string) => void): () => void
}

/** Workspaces and their templates, data, navigation policy, continuity and agents' decisions, and importing another browser's sign-ins into one. */
export interface HronautWorkspacesApi {
  createWorkspace(options: BrowserWorkspaceCreateOptions): Promise<BrowserState>
  openWorkspaceTemplateFile(): Promise<string | null>
  saveWorkspaceTemplateFile(reviewedText: string): Promise<boolean>
  importWorkspaceTemplate(text: string): Promise<import('../workspace-template.js').WorkspaceTemplateImportResult & { state: BrowserState }>
  renameTabGroup(groupId: string, name: string): Promise<BrowserState>
  updateTabGroup(groupId: string, updates: BrowserTabGroupUpdate): Promise<BrowserState>
  reviewWorkspaceContinuity(workspaceId: string): Promise<import('../workspace-continuity.js').WorkspaceContinuityReport>
  listHumanWaiting(workspaceId: string): Promise<import('../human-waiting.js').HumanWaitingRecord[]>
  changeHumanWaiting(workspaceId: string, id: string, revision: string, action: 'acknowledge' | 'cancel' | 'reject' | 'resolve', confirmation?: import('../human-waiting.js').HumanWaitingTrustedConfirmation, note?: string): Promise<import('../human-waiting.js').HumanWaitingRecord>
  checkpointWorkspaceContinuity(workspaceId: string, markerSelector?: string): Promise<import('../workspace-continuity.js').WorkspaceContinuityReport>
  reconcileWorkspaceContinuity(workspaceId: string, reviewId: string, acknowledgeUnknownOutcome: boolean): Promise<import('../workspace-continuity.js').WorkspaceContinuityReport>
  updateWorkspaceNavigationPolicy(groupId: string, policy: BrowserWorkspaceNavigationPolicy): Promise<BrowserState>
  listWorkspaceNavigationAudit(groupId: string): Promise<BrowserWorkspaceNavigationAuditEntry[]>
  listWorkspaceSites(workspaceId: string): Promise<BrowserWorkspaceSite[]>
  transferWorkspaceStorage(options: BrowserWorkspaceStorageTransferOptions): Promise<BrowserWorkspaceStorageTransferResult>
  /** How much of a copy or move of workspace data is done, from 0 to 1. */
  onWorkspaceTransferProgress(listener: (done: number) => void): () => void
  /** Closes a workspace and deletes its data. Undoable, it is archived until Undo is no longer offered. */
  closeWorkspace(workspaceId: string, options?: { undoable?: boolean }): Promise<BrowserState>
  saveAndCloseTabGroup(groupId: string): Promise<BrowserState>
  restoreSavedTabGroup(savedGroupId: string): Promise<BrowserState>
  deleteSavedTabGroup(savedGroupId: string): Promise<BrowserState>
  showWorkspaceContextMenu(workspaceId: string): Promise<void>
  /** Tells main which workspaces the tab strip folds, so a tab that closes or sleeps hands the view past their tabs. */
  setFoldedWorkspaces(workspaceIds: string[]): Promise<void>
  browserImport: BrowserImportApi
}

/** A tab's device and environment emulation. */
export interface HronautEmulationApi {
  setTabViewport(tabId: string, viewport: BrowserViewportEmulation | null): Promise<BrowserState>
  setTabEnvironment(tabId: string, environment: BrowserEnvironmentSettings): Promise<BrowserState>
  resetTabEmulation(tabId: string): Promise<BrowserState>
  recoverTabEmulation(tabId: string): Promise<BrowserState>
}

/** The Network panel's routes for a tab's requests. */
export interface HronautNetworkRoutesApi {
  listNetworkRoutes(tabId: string): Promise<BrowserNetworkRouteSummary[]>
  addNetworkRoute(tabId: string, input: BrowserNetworkRouteInput): Promise<BrowserNetworkRouteSummary[]>
  setNetworkRouteEnabled(tabId: string, routeId: string, enabled: boolean): Promise<BrowserNetworkRouteSummary[]>
  moveNetworkRoute(tabId: string, routeId: string, direction: BrowserNetworkRouteMoveDirection): Promise<BrowserNetworkRouteSummary[]>
  removeNetworkRoute(tabId: string, routeId: string): Promise<BrowserNetworkRouteSummary[]>
  clearNetworkRoutes(tabId: string): Promise<BrowserState>
}

/** The address bar's stops for what an agent set up in a tab, which work whatever the agent's state. */
export interface HronautAddressBarStopsApi {
  clearCssStatePreview(tabId: string): Promise<BrowserState>
  stopLogpoints(tabId: string): Promise<BrowserState>
  stopVirtualPasskey(tabId: string): Promise<BrowserState>
}

/** Incident packages: a capture of a tab's problem, reviewed by the person before it is saved as a file. */
export interface HronautIncidentsApi {
  captureIncident(input: IncidentCaptureInput): Promise<IncidentDraft>
  reviewIncident(input: IncidentReviewInput): Promise<IncidentPreview>
  invalidateIncidentPreview(draftId: string): Promise<void>
  discardIncident(): Promise<void>
  saveIncident(input: { draftId: string; previewId: string; reviewed: true }): Promise<{ saved: boolean; sha256?: string; bytes?: number }>
}

/** A tab's site storage, IndexedDB and offline app. */
export interface HronautPageStorageApi {
  manageStorage(options: BrowserStorageOptions): Promise<BrowserStorageResult>
  inspectStorageUsage(tabId?: string): Promise<BrowserStorageUsageReport>
  inspectIndexedDb(options?: BrowserIndexedDbOptions): Promise<BrowserIndexedDbReport>
  pwaLifecycle(options: PwaLifecycleOptions): Promise<PwaLifecycleReport | null>
  inspectPwa(options?: BrowserPwaOptions): Promise<BrowserPwaReport>
  storageChanges(options?: BrowserStorageChangesOptions): Promise<BrowserStorageChangesReport>
}

/** A person's comments for the agent on elements of a tab's page, which the tab's state lists. */
export interface HronautElementCommentsApi {
  pickCommentTarget(tabId?: string): Promise<{ canceled: boolean }>
  dropCommentTarget(tabId?: string): Promise<void>
  showCommentMarks(tabId: string | null): Promise<void>
  addElementComment(options: { tabId?: string; text: string }): Promise<void>
  replyToElementComment(options: { tabId?: string; id: string; text: string }): Promise<void>
  removeElementComment(options: { tabId?: string; id: string }): Promise<void>
}

/** Copying a tab's page snapshot, elements and pictures, and inspecting an element. */
export interface HronautPageCaptureApi {
  copySnapshot(tabId?: string): Promise<BrowserSnapshotCopyResult>
  pickElement(tabId?: string): Promise<BrowserElementSelection>
  captureElement(tabId?: string): Promise<BrowserElementCaptureResult>
  capturePage(options?: BrowserPageCaptureOptions): Promise<BrowserPageCaptureResult>
  inspectElement(options: BrowserElementInspectionOptions): Promise<BrowserElementInspection>
  cancelElementPicker(tabId?: string): Promise<boolean>
  captureArea(tabId?: string): Promise<BrowserAreaCaptureResult>
  cancelAreaCapture(tabId?: string): Promise<boolean>
}

/** A tab's console messages and network requests. */
export interface HronautConsoleNetworkApi {
  listConsoleMessages(tabId?: string, clear?: boolean): Promise<BrowserConsoleMessage[]>
  listNetworkRequests(tabId?: string, clear?: boolean): Promise<BrowserNetworkRequest[]>
  getNetworkRequestDetails(tabId: string, requestId: string, maxChars?: number): Promise<BrowserNetworkRequestDetails>
  replayNetworkRequest(tabId: string, requestId: string, confirmSideEffects?: boolean): Promise<BrowserNetworkReplayResult>
  searchNetwork(options: BrowserNetworkSearchOptions): Promise<BrowserNetworkSearchResult>
  createNetworkHar(options?: BrowserNetworkHarOptions): Promise<BrowserNetworkHar>
  /** Saves a HAR file in the downloads folder; null when that folder cannot be written to and the person cancels the save dialog. */
  saveNetworkHar(options?: BrowserNetworkHarSaveOptions): Promise<BrowserNetworkHarExport | null>
}

/** A tab's accessibility, quality, performance, design, metadata and security reports. */
export interface HronautPageAuditsApi {
  runAccessibilityAudit(options?: BrowserAccessibilityAuditOptions): Promise<BrowserAccessibilityAudit>
  runQualityAudit(tabId?: string): Promise<BrowserQualityAudit>
  measurePerformance(options?: BrowserPerformanceOptions): Promise<BrowserPerformanceReport>
  inspectDesign(tabId?: string): Promise<BrowserDesignOverviewReport>
  inspectPageMetadata(tabId?: string): Promise<BrowserPageMetadataReport>
  inspectSecurity(tabId?: string): Promise<BrowserSecurityReport>
}

/** A tab's code coverage, JavaScript CPU profile and memory. */
export interface HronautProfilingApi {
  manageCodeCoverage(options?: BrowserCodeCoverageOptions): Promise<BrowserCodeCoverageResult>
  manageCpuProfile(options?: BrowserCpuProfileOptions): Promise<BrowserCpuProfileResult>
  measureMemory(options?: BrowserMemoryOptions): Promise<BrowserMemoryReport>
}

/** A tab's debug report, kept diagnostic logs and inspector issues. */
export interface HronautDebugReportApi {
  createDebugReport(options?: BrowserDebugReportOptions): Promise<BrowserDebugReport>
  setDiagnosticLogPreservation(tabId: string, preserve: boolean): Promise<BrowserState>
  listInspectorIssues(tabId?: string, clear?: boolean): Promise<BrowserInspectorIssuesReport>
}

/** Recording a tab: its video, the person's steps to reproduce a problem, and its DOM changes. */
export interface HronautRecordingApi {
  manageVideo(options: ShellVideoOptions): Promise<BrowserVideoState>
  importVideoAudio(tabId: string, provenance: string): Promise<BrowserVideoState>
  videoPreview(tabId: string): Promise<Uint8Array>
  manageRepro(action: BrowserReproAction, tabId?: string, checkpoint?: BrowserReproCheckpointInput): Promise<BrowserReproRecording>
  manageDomChanges(action: BrowserDomChangesAction, tabId?: string): Promise<BrowserDomChangesReport>
}

/** Comparing a tab's page with a baseline picture of it. */
export interface HronautVisualCompareApi {
  visualCompare(options: BrowserVisualCompareOptions): Promise<BrowserVisualCompareView>
  copyVisualDiff(tabId?: string): Promise<{ copied: true; width: number; height: number }>
}

/** window.hronaut in the shell of the main and detached panel windows: every feature's part of it. */
export interface HronautApi extends
  HronautTabsApi,
  HronautNavigationApi,
  HronautUndoApi,
  HronautAttentionApi,
  HronautQrCodeApi,
  HronautAppApi,
  HronautShellRequestsApi,
  HronautWorkspacesApi,
  HronautEmulationApi,
  HronautNetworkRoutesApi,
  HronautAddressBarStopsApi,
  HronautIncidentsApi,
  HronautPageStorageApi,
  HronautPageCaptureApi,
  HronautElementCommentsApi,
  HronautConsoleNetworkApi,
  HronautPageAuditsApi,
  HronautProfilingApi,
  HronautDebugReportApi,
  HronautRecordingApi,
  HronautVisualCompareApi {}
