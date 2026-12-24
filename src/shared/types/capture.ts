export interface BrowserElementSelection {
  canceled: boolean
  copied: boolean
}

export interface BrowserSnapshotCopyResult {
  copied: true
  characters: number
  truncated: boolean
}

export interface BrowserAreaCaptureResult {
  canceled: boolean
  copied: boolean
  width?: number
  height?: number
}

export interface BrowserElementCaptureResult {
  canceled: boolean
  copied: boolean
  width?: number
  height?: number
}

export interface BrowserPageCaptureOptions {
  tabId?: string
  fullPage?: boolean
}

export interface BrowserPageCaptureResult {
  copied: true
  width: number
  height: number
}

export const MAX_FIND_QUERY_LENGTH = 1_000

export interface BrowserFindOptions {
  tabId?: string
  query: string
  forward?: boolean
  findNext?: boolean
  caseSensitive?: boolean
  /**
   * Collapses the page's selection to its start first. A new Chromium search passes over a match that is the selection it
   * starts from, so this finds a selected match itself instead of the one after it.
   */
  fromSelectionStart?: boolean
}

export interface BrowserFindResult {
  activeMatchOrdinal: number
  matches: number
}

/** The keys Chrome's find bar sends on from its field to the page, which scroll it; Home and End only with Ctrl. */
export const FIND_PAGE_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'] as const

/** A key the person pressed or released in the Find field, for the page. */
export interface BrowserFindPageKey {
  type: 'keyDown' | 'keyUp'
  key: (typeof FIND_PAGE_KEYS)[number]
  shift: boolean
  control: boolean
  alt: boolean
  meta: boolean
  repeat: boolean
}

export type BrowserScreenshotFormat = 'png' | 'jpeg'

export interface BrowserScreenshotClip {
  x: number
  y: number
  width: number
  height: number
}

export interface BrowserScreenshotOptions {
  annotateRefs?: string[]
  tabId?: string
  fullPage?: boolean
  /** Which part of a full page to capture, from 1; given, a page too tall for one image comes in parts. */
  part?: number
  ref?: string
  selector?: string
  clip?: BrowserScreenshotClip
  format?: BrowserScreenshotFormat
  quality?: number
  maxWidth?: number
  maxHeight?: number
  /** Leaves out the browser's white page background, so what the page does not paint is transparent; a PNG of an element, clip or full page. */
  omitBackground?: boolean
}

export type BrowserVisualCompareAction = 'get' | 'set-baseline' | 'compare' | 'clear'
export type BrowserVisualCompareStatus = 'empty' | 'baseline' | 'compared'

export type BrowserVisualCompareScope = { kind: 'viewport' } | {
  kind: 'region'
  clip: BrowserScreenshotClip
  bitmapClip: BrowserScreenshotClip
  viewport: { width: number; height: number }
  source: { width: number; height: number }
}

export interface BrowserVisualCompareContext {
  viewportWidth: number
  viewportHeight: number
  devicePixelRatio: number
  zoomFactor: number
  scrollX: number
  scrollY: number
}

export interface BrowserVisualSnapshot {
  capturedAt: string
  url: string
  width: number
  height: number
  scope?: BrowserVisualCompareScope
  context?: BrowserVisualCompareContext
}

export interface BrowserVisualCompareReport {
  action: BrowserVisualCompareAction
  status: BrowserVisualCompareStatus
  tabId: string
  title: string
  url: string
  threshold: number
  scope?: BrowserVisualCompareScope
  baseline?: BrowserVisualSnapshot
  current?: BrowserVisualSnapshot
  identical?: boolean
  changedPixels?: number
  totalPixels?: number
  changedPercent?: number
  diffBounds?: BrowserScreenshotClip
  cleared?: boolean
  caveats: string[]
}

export interface BrowserVisualCompareOptions {
  tabId?: string
  action: BrowserVisualCompareAction
  threshold?: number
  settleMs?: number
  clip?: BrowserScreenshotClip
}

/** A named visual baseline kept in the profile for its workspace. */
export interface BrowserSavedVisualBaseline {
  name: string
  capturedAt: string
  url: string
  width: number
  height: number
  /** The whole page's height, which is more than the captured one past the limit. */
  pageHeight?: number
  /** The height of each part, from the top of the page. */
  parts: number[]
  /** How many image pixels one unit of a whole page's layout takes. */
  scale?: number
  scope: BrowserVisualCompareScope | { kind: 'full-page' }
  context?: BrowserVisualCompareContext
}

export interface BrowserSavedVisualCompareOptions {
  tabId?: string
  action: BrowserVisualCompareAction | 'list'
  name?: string
  fullPage?: boolean
  threshold?: number
  settleMs?: number
  clip?: BrowserScreenshotClip
}

export interface BrowserVisualChangedPart {
  changedPixels: number
  /** Where the changed pixels are, in image pixels from the top of the capture. */
  bounds: BrowserScreenshotClip
  /** Which of the returned diff images shows it, counted from 1, and where that image begins. */
  diffImage?: number
  top?: number
}

export interface BrowserSavedVisualCompareReport {
  action: BrowserSavedVisualCompareOptions['action']
  name?: string
  baselines?: BrowserSavedVisualBaseline[]
  baseline?: BrowserSavedVisualBaseline
  current?: BrowserSavedVisualBaseline
  threshold?: number
  identical?: boolean
  changedPixels?: number
  totalPixels?: number
  changedPercent?: number
  pageHeightChange?: { baseline: number; current: number }
  /** How far down the page the comparison went, when it left some of it out. */
  comparedHeight?: number
  changedParts?: BrowserVisualChangedPart[]
  cleared?: boolean
  caveats?: string[]
}

export interface BrowserVisualCompareView extends BrowserVisualCompareReport {
  diffPngDataUrl?: string
}

export type BrowserZoomAction = 'in' | 'out' | 'reset' | 'set'

export interface BrowserZoomOptions {
  tabId?: string
  action: BrowserZoomAction
  percent?: number
}

export type BrowserPdfPageSize = 'A4' | 'Letter' | 'Legal'

export interface BrowserPdfOptions {
  tabId?: string
  filename?: string
  landscape?: boolean
  pageSize?: BrowserPdfPageSize
  /** Adds Chromium's heading bookmarks, which need a tagged PDF. */
  outline?: boolean
  /** Uses the page's CSS @page size where it sets one, instead of pageSize and landscape. */
  preferCSSPageSize?: boolean
}

export interface BrowserPdfExport {
  filename: string
  path: string
  bytes: number
}
