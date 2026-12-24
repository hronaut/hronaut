/** Human UI contracts only. Never expose these operations through MCP. */
export interface BrowserImportProfile { id: string; browser: string; name: string }
/** What the destination workspace holds for a site: nothing, cookies or storage of its own, or a rule that keeps it out. */
export type BrowserImportSiteStatus = 'new' | 'existing' | 'blocked'
export interface BrowserImportSite {
  /** The website, which names the choice: `google.com` for `accounts.google.com` and `mail.google.com`. */
  domain: string
  /** Every host of the site the profile holds cookies for, the site's own first. */
  hosts: string[]
  /** When the source browser last used one of its cookies, in milliseconds, when the profile says so. */
  lastUsed: number | null
  tracker: boolean
  status: BrowserImportSiteStatus
}
export interface BrowserImportPreview {
  id: string
  sites: BrowserImportSite[]
  skipped: number
  expiresAt: number
}
/** What happens to a chosen site the workspace already has data for. */
export type BrowserImportExistingChoice = 'replace' | 'keep'
export type BrowserImportOutcome = 'imported' | 'replaced' | 'kept' | 'blocked' | 'failed'
export interface BrowserImportSiteResult { domain: string; outcome: BrowserImportOutcome }
export interface BrowserImportResult {
  sites: BrowserImportSiteResult[]
  recoveryRequired: boolean
}
export type BrowserImportErrorCode = 'unsupported' | 'readFailed' | 'keyUnavailable' | 'secretToolMissing' | 'kwalletQueryMissing'
  | 'tooLarge' | 'expired' | 'busy' | 'workspaceBusy' | 'restricted' | 'failed'
export type BrowserImportResponse<T> = { ok: true; value: T } | { ok: false; error: BrowserImportErrorCode }
export interface BrowserImportApi {
  list(workspaceId: string): Promise<BrowserImportResponse<BrowserImportProfile[]>>
  preview(workspaceId: string, profileId: string): Promise<BrowserImportResponse<BrowserImportPreview | null>>
  cancel(): Promise<void>
  commit(previewId: string, domains: string[], existing: BrowserImportExistingChoice): Promise<BrowserImportResponse<BrowserImportResult>>
}
