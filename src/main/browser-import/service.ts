import { randomUUID } from 'node:crypto'
import type { BrowserImportExistingChoice, BrowserImportPreview, BrowserImportProfile, BrowserImportResult } from '../../shared/browser-import.js'
import { BrowserImportError, type CookieSnapshot, type DestinationSites, type ImportProfile, type ImportSite } from './contracts.js'
import { groupImportSites, hostsOverlap } from './sites.js'
import { isTrackerSite } from './trackers.js'

export interface ImportDestination { id: string; name: string; fingerprint: string }
interface ImportPorts {
  destination(id: string): ImportDestination
  discover(): Promise<ImportProfile[]>
  consent(profile: BrowserImportProfile, destination: ImportDestination): Promise<boolean>
  read(profile: ImportProfile, signal: AbortSignal): Promise<CookieSnapshot>
  inspect(destination: ImportDestination): Promise<DestinationSites>
  write(destination: ImportDestination, sites: ImportSite[], existing: BrowserImportExistingChoice): Promise<BrowserImportResult>
}
/** A preview's expiry shows on the wall clock; it ends on the monotonic clock, which a clock set back or forward does not move. */
interface PreviewState {
  id: string; destination: ImportDestination; sites: ImportSite[]; expiresAt: number; deadlineMonotonic: number
}
const LIFETIME = 5 * 60_000

function clearSecrets(sites: ImportSite[]): void {
  for (const site of sites) for (const cookie of site.cookies) cookie.value = ''
}

/** The caller authenticates the trusted shell. Neither profiles nor previews enter MCP. */
export class BrowserImportService {
  private generation = 0
  private profiles: ImportProfile[] = []
  private destination: ImportDestination | null = null
  private previewState: PreviewState | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private committing = false
  // The profile read under way, which may wait on a keyring or wallet unlock prompt.
  private reading: AbortController | undefined
  constructor(private readonly ports: ImportPorts) {}
  cancel(): void {
    this.generation++
    this.reading?.abort(); this.reading = undefined
    this.profiles = []; this.destination = null
    if (this.previewState) clearSecrets(this.previewState.sites)
    this.previewState = null
    clearTimeout(this.timer)
  }
  private check(generation: number, destination: ImportDestination): void {
    if (generation !== this.generation || this.ports.destination(destination.id).fingerprint !== destination.fingerprint) throw new BrowserImportError('expired')
  }
  async list(id: string): Promise<BrowserImportProfile[]> {
    if (this.committing) throw new BrowserImportError('busy')
    this.cancel()
    const generation = this.generation
    const destination = this.ports.destination(id)
    const profiles = await this.ports.discover()
    this.check(generation, destination)
    this.destination = destination; this.profiles = profiles
    this.timer = setTimeout(() => this.cancel(), LIFETIME); this.timer.unref()
    return profiles.map(({ id, browser, name }) => ({ id, browser, name }))
  }
  async preview(workspaceId: string, profileId: string): Promise<BrowserImportPreview | null> {
    if (this.committing) throw new BrowserImportError('busy')
    const destination = this.destination
    const profile = this.profiles.find(p => p.id === profileId)
    if (!destination || workspaceId !== destination.id || !profile) throw new BrowserImportError('expired')
    // Changing profiles invalidates both the old read grant and old cookie values.
    const generation = ++this.generation
    this.reading?.abort(); this.reading = undefined
    if (this.previewState) clearSecrets(this.previewState.sites)
    this.previewState = null
    this.check(generation, destination)
    if (!await this.ports.consent({ id: profile.id, browser: profile.browser, name: profile.name }, destination)) return null
    this.check(generation, destination)
    const reading = this.reading = new AbortController()
    let snapshot: CookieSnapshot
    try { snapshot = await this.ports.read(profile, reading.signal) } finally { if (this.reading === reading) this.reading = undefined }
    const sites = groupImportSites(snapshot.cookies)
    let held: DestinationSites
    try {
      this.check(generation, destination)
      held = await this.ports.inspect(destination)
      this.check(generation, destination)
    } catch (error) { clearSecrets(sites); throw error }
    const id = randomUUID()
    const expiresAt = Date.now() + LIFETIME
    this.previewState = { id, destination, sites, expiresAt, deadlineMonotonic: performance.now() + LIFETIME }
    clearTimeout(this.timer); this.timer = setTimeout(() => this.cancel(), LIFETIME); this.timer.unref()
    const listed = sites.map(({ domain, hosts, cookies }) => {
      const used = hosts.flatMap(host => snapshot.lastUsed.get(host) ?? [])
      const status = !cookies.some(held.allowed) ? 'blocked' as const
        : hosts.some(host => held.hosts.some(known => hostsOverlap(host, known))) ? 'existing' as const : 'new' as const
      return { domain, hosts, lastUsed: used.length ? Math.max(...used) : null, tracker: isTrackerSite(domain), status }
    })
    // The websites the person uses come first; the rest of the list is in no order a person would look for.
    listed.sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || a.domain.localeCompare(b.domain))
    return { id, expiresAt, skipped: snapshot.skipped, sites: listed }
  }
  async commit(id: string, domains: string[], existing: BrowserImportExistingChoice): Promise<BrowserImportResult> {
    if (this.committing) throw new BrowserImportError('busy')
    const preview = this.previewState
    if (!preview || preview.id !== id) throw new BrowserImportError('expired')
    if (preview.deadlineMonotonic <= performance.now()) { this.cancel(); throw new BrowserImportError('expired') }
    try { this.check(this.generation, preview.destination) } catch (error) { this.cancel(); throw error }
    const available = new Set(preview.sites.map(site => site.domain))
    if (!domains.length || domains.length > 20_000 || domains.some(d => !available.has(d))) throw new BrowserImportError('expired')
    const selected = new Set(domains)
    const sites = preview.sites.filter(site => selected.has(site.domain))
    // Consume before dispatch. Cancellation cannot authorize a second write.
    this.previewState = null; clearTimeout(this.timer); this.committing = true
    try { return await this.ports.write(preview.destination, sites, existing) }
    finally { clearSecrets(preview.sites); this.committing = false; this.cancel() }
  }
}
