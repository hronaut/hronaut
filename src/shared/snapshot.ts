export const BROWSER_SNAPSHOT_FORMAT_VERSION = 2

/** Completeness of the bounded snapshot representation, not the entire DOM. */
export interface BrowserSnapshot {
  captureId?: string
  scope?: { kind: 'component'; rootTag: string; outsideScopeOmitted: true }
  formatVersion: number
  text: string
  maxChars: number
  returnedChars: number
  truncated: boolean
  omitted: { headings: boolean; controls: boolean; bodyText: boolean; characters: boolean; frames?: boolean }
  /** The URL line shows only the page's origin and path, as the person chose. */
  urlDetail?: 'omitted'
}
