import type { NavigationEntry, Session, WebContents, WebContentsView } from 'electron'
import type { BrowserSnapshotDeltaContext } from '../../shared/snapshot-delta.js'
import type { BrowserStorageSnapshot } from '../../shared/storage-changes.js'
import type { ShellTabField } from '../../shared/tab-field.js'
import type {
  BrowserAccessibilityAudit,
  BrowserAuthChallengeObservation,
  BrowserEmulationState,
  BrowserInspectorIssue,
  BrowserJavaScriptDialog,
  BrowserPageLifecycleResult,
  BrowserPageLifecycleState,
  BrowserPageProblem,
  BrowserPerformanceEnvironment,
  BrowserPerformanceReport,
  BrowserVisualCompareReport,
  BrowserVisualSnapshot
} from '../../shared/types.js'
import type { BrowserConsoleMessageRecord, ConsoleCapture } from './console-messages/console-messages.js'
import type { TabElementComments } from './element-comments/element-comments-state.js'
import type { BrowserDomRecordingState } from './dom-recorder/dom-recorder.js'
import type { TabInputLockState } from './interaction-lock/input-lock-state.js'
import type { BrowserLiveRegionRecordingState } from './live-region-recorder/live-region-recorder.js'
import type { BrowserNetworkRouteRecord } from './network-conditions/network-conditions.js'
import type { BrowserNetworkRecordingState } from './network-recording.js'
import type { BrowserProfilingState } from './profiling/profiling-controller.js'
import type { BrowserReproRecordingInternal } from './repro-recorder/repro-recorder.js'
import type { TabDiscoveryTitle } from './tab-discovery-title.js'
import type { TakeOverMark } from './take-over.js'

/** One open tab: its page, view and session, and the runtime state every feature keeps for it. */
export interface BrowserTab extends BrowserProfilingState, BrowserNetworkRecordingState {
  /** The tab whose page opened this one's as a window and can reach it, as this page can reach it through window.opener. */
  openerTabId?: string
  /** Set for a page opened as a window of its own, such as a sign-in popup, which Chrome shows in a window apart. */
  openedAsWindow?: boolean
  /** Set as the page closes itself with window.close(), as a sign-in popup does, so the page that opened it shows again. */
  closedItself?: boolean
  /**
   * The tab whose page opened this one, from a link or a window it asked for, which places it beside that tab and
   * shows that tab again when it closes, until Hronaut forgets it as Chrome does.
   */
  openedFromTabId?: string
  /** Set for a tab a download that is all it opens closes, as opensFromPage tells. */
  openedFromPage?: boolean
  /** Set as a download that was all the tab opened closes it, so Recently closed does not list it. */
  leftEmptyByDownload?: boolean
  /**
   * For a new tab the person opened with + or Ctrl/Cmd+T: the tab shown before, which shows again when this tab closes
   * before another tab shows, as in Chrome.
   */
  returnsToTabId?: string
  label?: string
  labelDurabilityUnconfirmed?: boolean
  labelCommit?: symbol
  id: string
  title: string
  /** Current-document title confirmed by an explicit native title event; never a restored/URL fallback. */
  discoveryTitle: TabDiscoveryTitle
  url: string
  loading: boolean
  navigationGeneration: number
  /** Names of the controls this page's snapshots showed agents, by ref, for the shell's plain-words steps. */
  /** The control names the latest snapshot of this document showed, for the shell's plain-words steps. */
  agentStepNames?: { documentGeneration: number; names: Map<string, string> }
  /**
   * The navigation generation wallet requests are bound to. It advances when a
   * navigation to another document starts, even one that never commits, such
   * as a download. A dApp's own route change (a history API or fragment
   * navigation in the same document) leaves it unchanged, so the page keeps
   * its pending wallet requests and network.
   */
  walletNavigationGeneration: number
  /**
   * Advanced when another document replaces the page, such as another page, a
   * reload or a failed load's error page. A navigation that never commits, such
   * as a download or a 204, keeps the page, and so does a change within the
   * page. Find in page ends its search on it.
   */
  documentGeneration: number
  performanceDocumentRouted?: boolean
  humanInteractionGeneration: number
  nativeInputEnvironmentGeneration: number
  browserSessionGeneration: number
  overviewPreviewSequence: number
  navigationPolicyDenialSequence: number
  pinned: boolean
  sleeping: boolean
  /** Whether the page holds full screen for one of its elements, as a video player does. */
  pageFullscreen?: boolean
  /** Whether Hronaut already asked the page to leave full screen since it took it. */
  pageFullscreenExitRequested?: boolean
  /**
   * Whether the page took full screen while the window did not show it, so it does not hold the window's and stays in
   * its page card until it leaves, which it is asked to.
   */
  pageFullscreenRefused?: boolean
  /**
   * Set while going to sleep replaces the page: the discarded page may still
   * run until the sleeping page loads, and it cannot start a wallet call.
   */
  walletPageUnloading?: boolean
  pageLifecycleState: BrowserPageLifecycleState
  pageLifecycleUnknownRequest?: Exclude<BrowserPageLifecycleState, 'unknown'>
  pageLifecycleOperation?: {
    requestedState: Exclude<BrowserPageLifecycleState, 'unknown'>
    promise: Promise<BrowserPageLifecycleResult>
  }
  pageLifecycleAnimations?: Array<{ currentTime: number | null; playbackRate: number }>
  /** When the tab was last in view or used, on the monotonic clock, from which Memory Saver times its sleep whatever the wall clock does. */
  lastActiveAt: number
  /**
   * Runtime only: the shell's field that had the keyboard when the person left the tab, the address field or Find's,
   * which takes it back when the tab is shown again, as Chrome gives a tab its focused view back; the page otherwise.
   */
  fieldFocusOnReturn?: ShellTabField
  sleepNavigationHistory?: { entries: NavigationEntry[]; index: number }
  wakePromise?: Promise<void>
  /** What a tab created asleep waits for before it first wakes. */
  pageReady?: Promise<void>
  /** Whether the tab waits asleep to load in its turn, among the tabs opened behind the one shown. */
  waitsForTurn?: boolean
  /** Where the tab's history stood when it was last saved for the next start, to read it again only once it moved. */
  savedHistoryPosition?: string
  humanInteractionLocked: boolean
  /** Runtime only: the lock changes waiting for the page, and the native input barrier last applied to it. */
  inputLock?: TabInputLockState
  tabAgentPaused: boolean
  /** Runtime only: the tab as it was when the person took it over from its agent. */
  takeOver?: TakeOverMark
  /** Runtime only: the person's latest hand back, with its note for the agent. */
  handedBack?: { at: number; note: string; noteWithoutUrlDetail?: string }
  /** The person's comments for the agent on elements of the tab's pages. */
  elementComments?: TabElementComments
  zoomIsolated: boolean
  /** Construction-time WebPreferences value; undefined is the browser default of 16. */
  defaultFontSize?: number
  preserveDiagnosticLogs: boolean
  faviconDataUrl?: string
  faviconRequestId: number
  faviconAbortController?: AbortController
  /**
   * Runtime only: the icon list History and Bookmarks took the page's icon from, the first its document gave, as
   * faviconRequestId numbered it, and the largest icon of it so far, which the document's routes get too.
   */
  siteIconSource?: { documentGeneration: number; requestId: number; icon: string }
  audible: boolean
  tabMuted: boolean
  muted: boolean
  /** Muted because Mute Site muted its website, as Chrome's Sound setting; runtime only. */
  mutedBySite: boolean
  /** Whether its website was muted when that setting was last applied to the tab; runtime only. */
  siteMuteApplied: boolean
  /**
   * The document shown when the person changed a permission of its website, which applies once it loads again, so Site
   * controls offer to reload it while it shows; runtime only.
   */
  permissionReloadOffered?: number
  view: WebContentsView
  // Keep the WebContents handle independently from WebContentsView. Electron
  // can invalidate the view's webContents getter during native-view teardown,
  // while the original handle remains safe to query with isDestroyed().
  webContents: WebContents
  // Session cleanup must remain possible after the WebContents is destroyed.
  browserSession: Session
  consoleMessages: BrowserConsoleMessageRecord[]
  pendingRuntimeConsoleMessages: ConsoleCapture[]
  consoleSequence: number
  networkRoutes: BrowserNetworkRouteRecord[]
  networkConditionApplication: 'confirmed' | 'pending' | 'unknown'
  networkConditionEpoch: number
  networkDebuggerEpoch: number
  inspectorIssues: BrowserInspectorIssue[]
  inspectorIssuesTruncated: boolean
  authChallenges: BrowserAuthChallengeObservation[]
  authChallengesTruncated: boolean
  /** Between a main-frame document navigation start and its commit or failure. */
  authNavigationPending: boolean
  networkDebuggerEnabled: boolean
  /**
   * When the person last clicked or pressed a key in the tab's page, on the monotonic clock, so that a clock set back
   * does not stretch the window it opens; never, for a tab they have not touched.
   */
  lastHumanInteractionAt: number
  /** When an agent's latest tool call on the tab began, on the monotonic clock; never, for a tab no agent called on. */
  agentCallStartedAt: number
  suppressInitialHistory: boolean
  pendingHistoryUrl: string | null
  /** Where the main frame's document navigation under way is headed, after redirects, until it commits or ends. */
  pendingMainFrameUrl?: string
  pageProblem?: BrowserPageProblem
  dialog?: BrowserJavaScriptDialog
  emulation: BrowserEmulationState
  emulationApplication: 'confirmed' | 'pending' | 'unknown'
  emulationRevision: number
  emulationContextGeneration: number
  emulationExtraHttpHeaders: Record<string, string>
  /**
   * The emulated viewport size the page's view is sized for. It is set just
   * before the override that gives the page that viewport, and cleared when
   * Hronaut no longer knows the page has it. Without one the view fills its
   * space, since the page's real viewport is then the view itself.
   */
  emulationViewSize?: { width: number; height: number }
  mcpGroupId?: string
  snapshotBaselineGeneration: number
  accessibilityBaseline?: BrowserAccessibilityAudit
  accessibilityBaselineGeneration: number
  performanceBaseline?: {
    report: BrowserPerformanceReport
    environment: BrowserPerformanceEnvironment
    environmentFingerprint: string
  }
  performanceBaselineGeneration: number
  reproRecording?: BrowserReproRecordingInternal
  domChangesRecording?: BrowserDomRecordingState
  liveRegionRecording?: BrowserLiveRegionRecordingState
  visualComparison?: BrowserVisualComparisonInternal
  visualComparisonGeneration: number
  storageComparison?: {
    baseline: BrowserStorageSnapshot
    current?: BrowserStorageSnapshot
  }
  storageComparisonGeneration: number
}

export interface BrowserVisualCapture {
  observationContext: BrowserSnapshotDeltaContext
  navigationGeneration: number
  snapshot: BrowserVisualSnapshot
  png: Buffer
  bitmap: Buffer
}

export interface BrowserVisualComparisonInternal {
  baseline: Pick<BrowserVisualCapture, 'snapshot' | 'png' | 'navigationGeneration'>
  lastReport?: BrowserVisualCompareReport
  diffPng?: Buffer
}
