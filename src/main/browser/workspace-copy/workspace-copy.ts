import { session, type Session } from 'electron'
import { LocalizedError } from '../../localized-error.js'
import { keepSessionCookies } from '../session-cookies/saved-session-cookies.js'
import { flushBrowserSessionStorage, normalizeWorkspaceStorageOrigins } from '../workspace-storage.js'
import { cookieIdentity, expireCookie, readCookies, sameCookie, writeCookie, type WorkspaceCookie } from './cookies.js'
import { copyDatabases } from './indexed-db.js'
import { hasDatabasesInPage } from './indexed-db.page.js'
import {
  mergeLocalStorageInPage,
  readLocalStorageInPage,
  removeUnchangedLocalStorageInPage,
  restoreLocalStorageInPage
} from './local-storage.page.js'
import { visitOrigins, withSiteDataPage, type SiteDataPage } from './site-data-page.js'
import { cookieChooser } from './sites.js'

export interface WorkspaceStorageTransferOptions {
  mode?: 'copy' | 'move'
  /** Caller must exclude source cookie writers throughout cleanup. Defaults to false. */
  allowCookieCleanup?: boolean
  /** Caller must exclude source document writers throughout cleanup. Defaults to false. */
  allowLocalStorageCleanup?: boolean
  sourcePartition: string
  targetPartition: string
  /** The origins whose local storage and databases are copied. */
  origins: string[]
  /** Every cookie, those the origins themselves receive, or those of whole websites. */
  cookies: 'all' | 'of-origins' | { sites: string[] }
  configureSession?: (browserSession: Session) => void
  /** Hears how much is done, from 0 to 1. */
  onProgress?: (done: number) => void
}

export interface WorkspaceStorageTransferResult {
  cleanupStatus?: 'complete' | 'incomplete'
  removedCookieCount?: number
  removedLocalStorageItemCount?: number
  retainedCookieCount?: number
  retainedLocalStorageItemCount?: number
  cookieCount: number
  localStorageOriginCount: number
  localStorageItemCount: number
  databaseCount: number
  /** Cookies kept for the page of another website that the destination cannot hold. */
  omittedPartitionedCookieCount?: number
  origins: string[]
  /** The hosts whose cookies were copied. */
  cookieHosts: string[]
  /** The origins that had local storage or databases to copy. */
  storedOrigins: string[]
  /** The origins with a database that was not copied, or on a move not removed from the source. */
  incompleteOrigins: string[]
}

interface OriginData {
  origin: string
  items: Array<[string, string]>
  hasDatabases: boolean
}

interface LocalStorageRollbackEntry {
  origin: string
  items: Array<[string, string]>
  previous: Array<[string, string]>
}

/** Whether a browser sends the cookie to one of these exact origins. */
function sentToOrigins(origins: readonly string[]): (cookie: WorkspaceCookie) => boolean {
  const urls = origins.map((origin) => new URL(origin))
  return (cookie) => {
    const domain = cookie.domain?.replace(/^\./, '').toLowerCase()
    return domain !== undefined && urls.some(({ protocol, hostname }) => (
      (!cookie.secure || protocol === 'https:')
      && (hostname === domain || (!cookie.hostOnly && hostname.endsWith(`.${domain}`)))
    ))
  }
}

async function chosenCookies(
  available: readonly WorkspaceCookie[],
  choice: WorkspaceStorageTransferOptions['cookies'],
  origins: readonly string[]
): Promise<{ cookies: WorkspaceCookie[]; omitted: number }> {
  const chosen = choice === 'all' ? () => true : choice === 'of-origins' ? sentToOrigins(origins) : await cookieChooser(choice.sites)
  // Chromium can return more than one row for the same writable cookie identity. A destination cannot hold both; the
  // last row is copied, and that exact copy verified.
  const cookies = new Map<string, WorkspaceCookie>()
  let omitted = 0
  for (const cookie of available) {
    if (!await chosen(cookie)) continue
    if (cookie.partitionKeyOpaque) omitted += 1
    else cookies.set(cookieIdentity(cookie), cookie)
  }
  return { cookies: [...cookies.values()], omitted }
}

const byIdentity = (cookies: readonly WorkspaceCookie[]): Map<string, WorkspaceCookie> => (
  new Map(cookies.map((cookie) => [cookieIdentity(cookie), cookie]))
)

/** Gives each copied cookie that is still in the destination its previous value back, or removes it when it had none. */
async function restoreCookies(
  target: Session,
  page: SiteDataPage,
  cookies: readonly WorkspaceCookie[],
  previous: ReadonlyMap<string, WorkspaceCookie>
): Promise<unknown[]> {
  const errors: unknown[] = []
  const current = byIdentity(await readCookies(page))
  const undone = cookies.filter((cookie) => sameCookie(current.get(cookieIdentity(cookie)), cookie))
  for (const cookie of undone) {
    const before = previous.get(cookieIdentity(cookie))
    try {
      await (before ? writeCookie(target, page, before) : expireCookie(target, page, cookie))
    } catch (error) {
      errors.push(error)
    }
  }
  const restored = byIdentity(await readCookies(page))
  for (const cookie of undone) {
    const before = previous.get(cookieIdentity(cookie))
    const now = restored.get(cookieIdentity(cookie))
    if (before ? !sameCookie(now, before) : now !== undefined) {
      errors.push(new Error(`Workspace cookie rollback verification failed for ${cookie.name}.`))
    }
  }
  return errors
}

/**
 * Copies, or moves, sign-ins and site data between two workspaces. Cookies and local storage arrive verified or not at
 * all: a failure gives the destination back what it had. Each database is copied whole or left out and its origin named.
 */
export async function transferWorkspaceStorage(options: WorkspaceStorageTransferOptions): Promise<WorkspaceStorageTransferResult> {
  const { sourcePartition, targetPartition } = options
  if (options.mode !== undefined && options.mode !== 'copy' && options.mode !== 'move') throw new TypeError('Invalid workspace storage transfer mode')
  if (sourcePartition === targetPartition) throw new LocalizedError('appErrors.workspaceData.sameStorage')
  const origins = normalizeWorkspaceStorageOrigins(options.origins)
  const source = session.fromPartition(sourcePartition, { cache: true })
  const target = session.fromPartition(targetPartition, { cache: true })
  options.configureSession?.(source)
  options.configureSession?.(target)
  // An archived workspace's session cookies saved at the last quit are back before its cookies are copied or replaced.
  await Promise.all([keepSessionCookies(source), keepSessionCookies(target)])

  // Everything is read before anything is written, and reading takes half of the progress.
  const stored: OriginData[] = []
  let readCount = 0
  await visitOrigins(sourcePartition, origins.map((origin) => ({ origin })), async (page, { origin }) => {
    const items = await page.run(readLocalStorageInPage, [])
    const hasDatabases = await page.run(hasDatabasesInPage, [])
    if (items.length || hasDatabases) stored.push({ origin, items, hasDatabases })
    options.onProgress?.(++readCount / origins.length / 2)
  })
  const withItems = stored.filter(({ items }) => items.length)
  const withDatabases = stored.filter(({ hasDatabases }) => hasDatabases)
  const writeCount = withItems.length * 2 + withDatabases.length
  let written = 0
  const wrote = (): void => options.onProgress?.(0.5 + ++written / writeCount / 2)

  const chosen = await withSiteDataPage(sourcePartition, async (page) => (
    chosenCookies(await readCookies(page), options.cookies, origins)
  ))
  let { cookies, omitted } = chosen
  const localStorageRollback: LocalStorageRollbackEntry[] = []
  let previousCookies = new Map<string, WorkspaceCookie>()
  try {
    await withSiteDataPage(targetPartition, async (page) => {
      previousCookies = byIdentity(await readCookies(page))
      const refused = new Set<WorkspaceCookie>()
      for (const cookie of cookies) {
        await writeCookie(target, page, cookie).catch((error: unknown) => {
          // A cookie kept for another website's page is left out rather than widened, and does not hold up the rest.
          if (!cookie.partitionKey) throw error
          refused.add(cookie)
        })
      }
      cookies = cookies.filter((cookie) => !refused.has(cookie))
      omitted += refused.size
    })
    await visitOrigins(targetPartition, withItems, async (page, { origin, items }) => {
      const present = new Map(await page.run(readLocalStorageInPage, []))
      const previous = items.flatMap(([key]): Array<[string, string]> => present.has(key) ? [[key, present.get(key)!]] : [])
      localStorageRollback.push({ origin, items, previous })
      await page.run(mergeLocalStorageInPage, [items])
      wrote()
    })
    await flushBrowserSessionStorage(target)
    const copied = byIdentity(await withSiteDataPage(targetPartition, readCookies))
    if (cookies.some((cookie) => !sameCookie(copied.get(cookieIdentity(cookie)), cookie))) {
      throw new LocalizedError('appErrors.workspaceData.cookieCopyUnverified')
    }
    await visitOrigins(targetPartition, withItems, async (page, { items }) => {
      const present = new Map(await page.run(readLocalStorageInPage, []))
      if (items.some(([key, value]) => present.get(key) !== value)) {
        throw new LocalizedError('appErrors.workspaceData.localStorageCopyUnverified')
      }
      wrote()
    })
  } catch (transferError) {
    const rollbackErrors: unknown[] = []
    const attempt = async (operation: () => Promise<unknown>): Promise<void> => {
      try { await operation() } catch (error) { rollbackErrors.push(error) }
    }
    if (localStorageRollback.length) {
      await attempt(() => withSiteDataPage(targetPartition, async (page) => {
        for (const { origin, items, previous } of localStorageRollback) {
          await attempt(async () => {
            await page.loadOrigin(origin)
            await page.run(restoreLocalStorageInPage, [previous, items])
          })
        }
      }))
    }
    if (cookies.length) {
      await attempt(async () => rollbackErrors.push(...await withSiteDataPage(targetPartition, (page) => (
        restoreCookies(target, page, cookies, previousCookies)
      ))))
    }
    await attempt(() => flushBrowserSessionStorage(target))
    if (rollbackErrors.length) {
      throw new LocalizedError('appErrors.workspaceData.rollbackFailed', undefined, { cause: new AggregateError([transferError, ...rollbackErrors]) })
    }
    throw transferError
  }

  const incompleteOrigins: string[] = []
  let databaseCount = 0
  if (withDatabases.length) {
    const remove = options.mode === 'move' && options.allowLocalStorageCleanup === true
    try {
      await withSiteDataPage(sourcePartition, (sourcePage) => withSiteDataPage(targetPartition, async (targetPage) => {
        for (const { origin } of withDatabases) {
          const { copied, complete } = await copyDatabases(sourcePage, targetPage, origin, remove)
          databaseCount += copied
          if (!complete) incompleteOrigins.push(origin)
          wrote()
        }
      }))
    } catch (error) {
      // The pages did not open, so no database was copied; what was verified above stays.
      console.error('[workspace] Could not copy the databases of websites:', error)
      incompleteOrigins.push(...withDatabases.map(({ origin }) => origin))
    }
  }

  const localStorageItemCount = withItems.reduce((count, { items }) => count + items.length, 0)
  const result: WorkspaceStorageTransferResult = {
    cookieCount: cookies.length, localStorageOriginCount: withItems.length, localStorageItemCount, databaseCount,
    ...(omitted ? { omittedPartitionedCookieCount: omitted } : {}),
    origins,
    cookieHosts: [...new Set(cookies.flatMap(({ domain }) => domain ? [domain.replace(/^\./, '').toLowerCase()] : []))],
    storedOrigins: stored.map(({ origin }) => origin),
    incompleteOrigins
  }
  if (options.mode !== 'move') return result

  // Destination has been flushed and verified. Cleanup is deliberately outside
  // the copy rollback: a cleanup failure must never destroy the verified copy.
  let cleanupFailed = incompleteOrigins.length > 0
  const cleanUp = async (operation: () => Promise<void>): Promise<void> => {
    try { await operation() } catch { cleanupFailed = true }
  }
  if (options.allowCookieCleanup) {
    await cleanUp(() => withSiteDataPage(sourcePartition, async (page) => {
      const current = byIdentity(await readCookies(page))
      for (const cookie of cookies) {
        if (sameCookie(current.get(cookieIdentity(cookie)), cookie)) await cleanUp(() => expireCookie(source, page, cookie))
      }
    }))
  }
  if (options.allowLocalStorageCleanup) {
    await cleanUp(() => visitOrigins(sourcePartition, withItems, async (page, { items }) => {
      await cleanUp(async () => { await page.run(removeUnchangedLocalStorageInPage, [items]) })
    }))
  }
  await cleanUp(() => flushBrowserSessionStorage(source))
  // What is gone is counted after flushing. A page/session that writes again must be reported as retained, not as a
  // complete Move.
  let removedCookieCount = 0
  let removedLocalStorageItemCount = 0
  if (options.allowCookieCleanup) {
    await cleanUp(async () => {
      const remaining = byIdentity(await withSiteDataPage(sourcePartition, readCookies))
      removedCookieCount = cookies.filter((cookie) => !remaining.has(cookieIdentity(cookie))).length
    })
  }
  if (options.allowLocalStorageCleanup) {
    await cleanUp(() => visitOrigins(sourcePartition, withItems, async (page, { items }) => {
      const remaining = new Map(await page.run(readLocalStorageInPage, []))
      removedLocalStorageItemCount += items.filter(([key]) => !remaining.has(key)).length
    }))
  }
  const retainedCookieCount = cookies.length - removedCookieCount + omitted
  const retainedLocalStorageItemCount = localStorageItemCount - removedLocalStorageItemCount
  return {
    ...result,
    cleanupStatus: cleanupFailed || retainedCookieCount || retainedLocalStorageItemCount ? 'incomplete' : 'complete',
    removedCookieCount, removedLocalStorageItemCount, retainedCookieCount, retainedLocalStorageItemCount
  }
}
