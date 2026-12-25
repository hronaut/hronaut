import { randomUUID } from 'node:crypto'
import { WebContentsView, type WebContents } from 'electron'
import { LocalizedError } from '../../localized-error.js'
import { pageScript } from '../../../shared/page-script.js'

const TIMEOUT_MS = 8_000

async function withDeadline<T>(operation: Promise<T>, stage: string, timeoutMs = TIMEOUT_MS): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([operation, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new LocalizedError('appErrors.workspaceData.timedOut', undefined, { message: `Workspace storage ${stage} timed out` }))
      }, timeoutMs)
      timer.unref()
    })])
  } finally { if (timer) clearTimeout(timer) }
}

/** The hidden pages open now, by the id of their contents. */
const siteDataPages = new Set<number>()

/** Whether these contents are a hidden page of Hronaut's own, whose requests are all answered here and reach no website. */
export function isSiteDataPage(webContentsId: number | undefined): boolean {
  return webContentsId !== undefined && siteDataPages.has(webContentsId)
}

/**
 * A hidden page of a workspace that stands in for its websites, to read and write what they keep. It answers every
 * address itself with an empty document, so no website is contacted and none of its scripts run.
 */
export class SiteDataPage {
  private readonly view: WebContentsView
  private readonly webContents: WebContents
  /** Kept here, as destroyed contents no longer tell theirs. */
  private readonly id: number
  private pendingRequest: { resolve: () => void; reject: (error: Error) => void; timer: NodeJS.Timeout } | null = null

  constructor(partition: string) {
    this.view = new WebContentsView({
      webPreferences: {
        partition,
        backgroundThrottling: false,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false
      }
    })
    this.webContents = this.view.webContents
    this.id = this.webContents.id
    siteDataPages.add(this.id)
    this.webContents.debugger.on('message', (_event, method, params) => {
      if (method !== 'Fetch.requestPaused') return
      const request = params as { requestId?: string }
      if (!request.requestId) return
      void this.webContents.debugger.sendCommand('Fetch.fulfillRequest', {
        requestId: request.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'text/html; charset=utf-8' },
          { name: 'Content-Security-Policy', value: "default-src 'none'" },
          { name: 'Cache-Control', value: 'no-store' }
        ],
        body: Buffer.from('<!doctype html><meta charset="utf-8"><title>Hronaut workspace storage</title>').toString('base64')
      }).then(() => {
        if (!this.pendingRequest) return
        clearTimeout(this.pendingRequest.timer)
        this.pendingRequest.resolve()
        this.pendingRequest = null
      }, (error: unknown) => {
        if (!this.pendingRequest) return
        clearTimeout(this.pendingRequest.timer)
        this.pendingRequest.reject(error instanceof Error ? error : new Error(String(error)))
        this.pendingRequest = null
      })
    })
  }

  async initialize(): Promise<void> {
    this.webContents.debugger.attach('1.3')
    // Network-domain commands need an initialized renderer. Bootstrap a safe
    // opaque page before applying bypass, without contacting a website.
    await withDeadline(this.webContents.loadURL('about:blank'), 'renderer initialization')
    await this.send('Network.enable')
    // Storage probes must not wake a site's service worker or run its fetch handler.
    await this.send('Network.setBypassServiceWorker', { bypass: true })
    await this.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] })
  }

  /** Runs a debugger command on the page. */
  send(method: string, params?: object): Promise<unknown> {
    return withDeadline(this.webContents.debugger.sendCommand(method, params), method)
  }

  async loadOrigin(origin: string): Promise<void> {
    if (this.pendingRequest) throw new Error('A workspace storage transfer is already loading an origin')
    const intercepted = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pendingRequest) return
        this.pendingRequest = null
        reject(new LocalizedError('appErrors.workspaceData.timedOut', undefined, { message: `Timed out preparing workspace storage for ${origin}` }))
      }, TIMEOUT_MS)
      timer.unref()
      this.pendingRequest = { resolve, reject, timer }
    })
    await Promise.all([
      withDeadline(this.webContents.loadURL(`${origin}/.well-known/hronaut-workspace-storage-${randomUUID()}`), 'origin load'),
      intercepted
    ])
  }

  /** Runs a page function in the website loaded last. */
  run<Args extends unknown[], Result>(run: (...args: Args) => Result, args: NoInfer<Args>, timeoutMs?: number): Promise<Awaited<Result>> {
    return withDeadline(this.webContents.executeJavaScript(pageScript(run, ...args), true), 'script execution', timeoutMs)
  }

  close(): void {
    siteDataPages.delete(this.id)
    if (this.pendingRequest) {
      clearTimeout(this.pendingRequest.timer)
      this.pendingRequest.reject(new Error('Workspace storage transfer was canceled'))
      this.pendingRequest = null
    }
    if (!this.webContents.isDestroyed()) this.webContents.close()
  }
}

/** Opens a hidden page of the workspace for the operation and closes it after. */
export async function withSiteDataPage<T>(partition: string, operation: (page: SiteDataPage) => Promise<T>): Promise<T> {
  const page = new SiteDataPage(partition)
  try {
    await page.initialize()
    return await operation(page)
  } finally {
    page.close()
  }
}

/** How many hidden pages read or write websites at once, each in a process of its own, and how many websites are worth one more. */
const MAX_PAGES = 4
const WEBSITES_PER_PAGE = 5

/**
 * Visits these origins in hidden pages of the workspace, a few at a time. After a failure no other origin is started,
 * and it throws once those under way have ended, so nothing still writes when the caller undoes what was written.
 */
export async function visitOrigins<Entry extends { origin: string }>(
  partition: string,
  entries: readonly Entry[],
  visit: (page: SiteDataPage, entry: Entry) => Promise<void>
): Promise<void> {
  const waiting = [...entries]
  const pages = Array.from({ length: Math.min(MAX_PAGES, Math.ceil(entries.length / WEBSITES_PER_PAGE)) })
  const results = await Promise.allSettled(pages.map(() => withSiteDataPage(partition, async (page) => {
    for (let entry = waiting.shift(); entry; entry = waiting.shift()) {
      await page.loadOrigin(entry.origin)
      await visit(page, entry)
    }
  }).catch((error: unknown) => {
    waiting.length = 0
    throw error
  })))
  const failure = results.find((result) => result.status === 'rejected')
  if (failure) throw failure.reason
}
