/** What Hronaut's DevTools session saw of one document of the page. */
interface DocumentEvidence {
  frameId: string
  loaderId: string
  requestId?: string
  requestUrl?: string
  responseUrl?: string
  status?: number
  commitUrl?: string
  parentId?: string
  committed: boolean
  poisoned: boolean
}
export interface ObservedFrame { id: string; loaderId: string; url: string; parentId?: string; unreachableUrl?: string }
const string = (value: unknown): string | undefined => typeof value === 'string' && value.length > 0 && value.length <= 8192 ? value : undefined
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {}
export function committedHttpOrigin(value: string): string | undefined {
  try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.origin : undefined } catch { return undefined }
}
/** The most documents one page's evidence covers; the oldest ones no frame shows go first. */
const MAX_DOCUMENTS = 128
export class FrameProvenance {
  private readonly entries = new Map<string, DocumentEvidence>()
  private readonly active = new Map<string, string>()
  /** Child sessions Chromium attached: workers have no frames, and out-of-process frames are never observed. */
  private readonly childSessions = new Set<string>()
  revision = 0
  constructor(readonly epoch: string) {}
  /**
   * What was seen may be incomplete from here on: ends the observation that is running and forgets the documents' evidence,
   * except for the documents known to have been replaced in place, which stay refused.
   */
  invalidate(): void {
    this.revision++
    this.active.clear()
    for (const [key, entry] of this.entries) if (!entry.poisoned) this.entries.delete(key)
  }
  navigation(): void { this.revision++ }
  private key(frame: string, loader: string): string { return JSON.stringify([this.epoch, frame, loader]) }
  private entry(frameId: unknown, loaderId: unknown): DocumentEvidence | undefined {
    const frame = string(frameId), loader = string(loaderId)
    if (!frame || !loader) {
      // Some document of the frame was replaced; which one is not known, so all of them seen so far stay refused.
      if (frame) this.poisonFrame(frame)
      this.invalidate()
      return
    }
    const key = this.key(frame, loader)
    let value = this.entries.get(key)
    if (!value) {
      const shown = new Set(this.active.values())
      for (const old of this.entries.keys()) {
        if (this.entries.size < MAX_DOCUMENTS) break
        if (!shown.has(old)) this.entries.delete(old)
      }
      if (this.entries.size >= MAX_DOCUMENTS) this.invalidate()
      value = { frameId: frame, loaderId: loader, committed: false, poisoned: false }
      this.entries.set(key, value)
    }
    return value
  }
  private poisonFrame(frame: string): void {
    for (const entry of this.entries.values()) if (entry.frameId === frame) entry.poisoned = true
  }
  observe(method: string, input: unknown, sessionId?: string): void {
    const p = object(input)
    if (method === 'Target.attachedToTarget') {
      const session = string(p.sessionId)
      if (session && this.childSessions.size < 1024) this.childSessions.add(session)
      return
    }
    if (method === 'Target.detachedFromTarget') {
      const session = string(p.sessionId)
      if (session) this.childSessions.delete(session)
      return
    }
    if (sessionId) {
      if (!this.childSessions.has(sessionId)) this.invalidate()
      return
    }
    if (method === 'Page.frameDetached') {
      this.revision++
      // A frame that moved to another process shows documents of another site, which the frame tree then leaves out.
      const frame = string(p.frameId)
      if (frame) this.active.delete(frame)
      return
    }
    if (method === 'Runtime.executionContextsCleared' || method === 'Page.navigatedWithinDocument') { this.revision++; return }
    if (method === 'Inspector.detached' || method === 'Inspector.targetCrashed') { this.invalidate(); return }
    if (method === 'Network.requestWillBeSent' && p.type === 'Document') {
      this.revision++
      const e = this.entry(p.frameId, p.loaderId), requestId = string(p.requestId), url = string(object(p.request).url)
      if (!e || !requestId || !url) { this.invalidate(); return }
      if (!e.requestId) { e.requestId = requestId; this.active.set(e.frameId, this.key(e.frameId, e.loaderId)) }
      if (e.requestId !== requestId) e.poisoned = true
      e.requestUrl = url
    } else if (method === 'Network.responseReceived' && p.type === 'Document') {
      const e = this.entry(p.frameId, p.loaderId), response = object(p.response)
      const url = string(response.url), status = response.status
      if (!e || !url || typeof status !== 'number' || !Number.isInteger(status)) { this.invalidate(); return }
      const otherRequest = e.requestId !== undefined && e.requestId !== p.requestId
      if (otherRequest || status < 200 || status === 204 || status === 205 || (status >= 300 && status < 400) || status >= 600) e.poisoned = true
      if (e.responseUrl && (e.responseUrl !== url || e.status !== status)) e.poisoned = true
      e.responseUrl = url; e.status = status
    } else if (method === 'Network.loadingFailed') {
      for (const e of this.entries.values()) if (e.requestId === p.requestId) { e.poisoned = true; this.revision++ }
    } else if (method === 'Page.frameNavigated' || method === 'Page.documentOpened') {
      this.revision++
      const frame = object(p.frame), e = this.entry(frame.id, frame.loaderId)
      if (!e) return
      if (method === 'Page.documentOpened') { e.poisoned = true; return }
      // Back and Forward show a kept document again, with its own frames.
      if (p.type === 'BackForwardCacheRestore') this.active.set(e.frameId, this.key(e.frameId, e.loaderId))
      const url = string(frame.url)
      if (!url) { this.invalidate(); return }
      if (frame.unreachableUrl || (e.committed && e.commitUrl !== url)) e.poisoned = true
      e.committed = true; e.commitUrl = url; e.parentId = string(frame.parentId)
    }
  }
  /** Why the document cannot be read, for the refusal. */
  reason(frame: ObservedFrame): string {
    if (frame.unreachableUrl || !committedHttpOrigin(frame.url)) return 'unsupported-document'
    const key = this.key(frame.id, frame.loaderId), e = this.entries.get(key)
    if (e?.poisoned) return 'poisoned-loader'
    if (e && (this.active.get(frame.id) ?? key) !== key) return 'stale-loader'
    return 'inconsistent-document'
  }
  /**
   * Whether the frame tree's document may be read. What was seen of it must agree with the tree: its request, its final
   * response, its commit and its parent. A document that loaded before Hronaut's session joined the page has no evidence,
   * and nothing against it either; the page's own same-origin check decides whether its content is reachable.
   */
  matches(frame: ObservedFrame): boolean {
    if (!frame.id || !frame.loaderId || frame.unreachableUrl || committedHttpOrigin(frame.url) === undefined) return false
    const key = this.key(frame.id, frame.loaderId), e = this.entries.get(key)
    if ((this.active.get(frame.id) ?? key) !== key) return false
    if (!e) return true
    const agrees = (seen: string | undefined): boolean => seen === undefined || seen === frame.url
    return !e.poisoned && (e.committed ? e.parentId === frame.parentId : !e.requestId)
      && agrees(e.requestUrl) && agrees(e.responseUrl) && agrees(e.commitUrl)
  }
  pair(parent: ObservedFrame, child: ObservedFrame): boolean {
    return !parent.parentId && child.parentId === parent.id && this.matches(parent) && this.matches(child)
      && committedHttpOrigin(parent.url) === committedHttpOrigin(child.url)
  }
}
