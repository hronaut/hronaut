import type { Cookie } from 'electron'
import type { BrowserImportErrorCode, BrowserImportProfile } from '../../shared/browser-import.js'

/** Shared import contracts: orchestration and destinations do not depend on source I/O. */
export class BrowserImportError extends Error {
  constructor(readonly code: BrowserImportErrorCode) { super(code) }
}

export interface ImportProfile extends BrowserImportProfile {
  file: string
  kind: 'chromium' | 'firefox'
  keyApplication: string
}

export interface CookieSnapshot {
  cookies: Cookie[]
  skipped: number
  /** When the source browser last used a cookie of each host, in milliseconds. */
  lastUsed: Map<string, number>
}

/** A website with the cookies of all its hosts, which are chosen and imported together. */
export interface ImportSite {
  domain: string
  hosts: string[]
  cookies: Cookie[]
  /** The person saw that the workspace has data for the site, so choosing it replaces the site's cookies there. */
  replace: boolean
}

/** What the destination workspace holds and allows, read when the sites are listed. */
export interface DestinationSites {
  /** The hosts of its cookies and of its known site storage. */
  hosts: string[]
  allowed(cookie: Cookie): boolean
}
