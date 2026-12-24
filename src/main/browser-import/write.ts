import type { Cookie, Session } from 'electron'
import type { BrowserImportExistingChoice, BrowserImportOutcome, BrowserImportResult } from '../../shared/browser-import.js'
import { cookieDetails, cookieIdentity, isPartitionedCookie, sameCookie } from '../browser/workspace-storage.js'
import type { ImportSite } from './contracts.js'
import { cookieHost, hostsOverlap } from './sites.js'

interface WriteOptions {
  /** The websites known to keep storage in the workspace. */
  origins: string[]
  allowed(cookie: Cookie): boolean
  /** What happens to a site the workspace already has cookies or storage for. */
  existing: BrowserImportExistingChoice
}

/**
 * Writes the chosen sites while the workspace's pages stay open. A failed import never removes the cookies it wrote,
 * since a page or worker may have updated them meanwhile. A site the person replaces loses the cookies it had only
 * after all of its new ones are saved, and never one that a page changed while the import ran.
 */
export async function writeImportedCookies(
  target: Session, sites: ImportSite[], options: WriteOptions
): Promise<BrowserImportResult & { origins: string[] }> {
  const storedHosts = options.origins.map(origin => new URL(origin).hostname)
  const outcomes = new Map<string, BrowserImportOutcome>(sites.map(site => [site.domain, 'failed']))
  const attempted = new Map<string, Cookie>()
  const written = new Map<string, Cookie[]>()
  let recoveryRequired = false
  const readTarget = async (): Promise<Map<string, Cookie>> =>
    new Map((await target.cookies.get({})).filter(cookie => !isPartitionedCookie(cookie)).map(cookie => [cookieIdentity(cookie), cookie]))

  for (const site of sites) {
    const cookies = site.cookies.filter(options.allowed)
    if (!cookies.length) { outcomes.set(site.domain, 'blocked'); continue }
    const hosts = [...new Set(cookies.map(cookieHost))]
    let before: Cookie[]
    try { before = await target.cookies.get({}) } catch {
      // A read that fails before anything is written leaves nothing to recover.
      recoveryRequired = attempted.size > 0
      break
    }
    // Read again before each site, without this import's own unchanged writes, so a page that signs in meanwhile counts.
    const foreign = before.filter(cookie => {
      const own = attempted.get(cookieIdentity(cookie))
      return !own || !sameCookie(cookie, own)
    })
    const present = foreign.some(cookie => hosts.some(host => hostsOverlap(host, cookieHost(cookie))))
      || storedHosts.some(stored => hosts.some(host => hostsOverlap(host, stored)))
    if (present && options.existing === 'keep') { outcomes.set(site.domain, 'kept'); continue }

    for (const cookie of cookies) {
      attempted.set(cookieIdentity(cookie), cookie)
      try { await target.cookies.set(cookieDetails(cookie)) } catch { /* Reading back tells whether the write applied. */ }
    }
    written.set(site.domain, cookies)
    if (!present) { outcomes.set(site.domain, 'imported'); continue }

    // Cookies left from the old session would be sent beside the imported ones and could end the sign-in.
    const identities = new Set(cookies.map(cookieIdentity))
    const wholeDomain = cookies.some(cookie => !cookie.hostOnly && cookieHost(cookie) === site.domain)
    const stale = foreign.filter(cookie => {
      const host = cookieHost(cookie)
      return !identities.has(cookieIdentity(cookie)) && !isPartitionedCookie(cookie)
        && (hosts.includes(host) || (wholeDomain && host.endsWith(`.${site.domain}`)))
    })
    try {
      let now = await readTarget()
      if (!cookies.every(cookie => sameCookie(now.get(cookieIdentity(cookie)), cookie))) continue
      const unchanged = stale.filter(cookie => sameCookie(now.get(cookieIdentity(cookie)), cookie))
      // Expiring the exact cookie; cookies.remove(url, name) can match another path or domain.
      for (const cookie of unchanged) await target.cookies.set({ ...cookieDetails(cookie), expirationDate: 1 })
      now = await readTarget()
      if (unchanged.every(cookie => !sameCookie(now.get(cookieIdentity(cookie)), cookie))) outcomes.set(site.domain, 'replaced')
    } catch { /* The site stays reported as failed; what was saved is kept. */ }
  }

  const kept: Cookie[] = []
  if (attempted.size) {
    try { await target.cookies.flushStore() } catch { recoveryRequired = true }
    try {
      const actual = await readTarget()
      for (const [domain, cookies] of written) {
        const saved = cookies.filter(cookie => sameCookie(actual.get(cookieIdentity(cookie)), cookie))
        kept.push(...saved)
        if (saved.length < cookies.length) outcomes.set(domain, 'failed')
      }
    } catch { recoveryRequired = true }
  }
  if (recoveryRequired) for (const domain of written.keys()) outcomes.set(domain, 'failed')
  const retained = recoveryRequired ? [...attempted.values()] : kept
  return {
    sites: sites.map(({ domain }) => ({ domain, outcome: outcomes.get(domain)! })),
    recoveryRequired,
    origins: [...new Set(retained.map(cookie => `${cookie.secure ? 'https' : 'http'}://${cookieHost(cookie)}`))]
  }
}
