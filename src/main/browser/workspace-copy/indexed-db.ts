import { deleteDatabaseInPage, readDatabasesInPage, writeDatabaseInPage } from './indexed-db.page.js'
import type { SiteDataPage } from './site-data-page.js'

/** More than sign-ins take; a website with more, such as an offline archive of messages, loads it again itself. */
const MAX_ORIGIN_BYTES = 50 * 1024 * 1024
const DATABASES_TIMEOUT_MS = 30_000

async function databasesSize(page: SiteDataPage, origin: string): Promise<number> {
  const { usageBreakdown } = await page.send('Storage.getUsageAndQuota', { origin }) as {
    usageBreakdown: Array<{ storageType: string; usage: number }>
  }
  return usageBreakdown.find(({ storageType }) => storageType === 'indexeddb')?.usage ?? 0
}

export interface DatabasesCopyResult {
  copied: number
  /** Whether every database was copied and, on a move, removed from the source. */
  complete: boolean
}

/**
 * Copies an origin's IndexedDB databases, replacing those the destination has under the same names. Each is copied
 * whole or not at all, so a failure here leaves the origin's other copied data as good as it was: it is reported, not
 * thrown.
 */
export async function copyDatabases(source: SiteDataPage, target: SiteDataPage, origin: string, remove: boolean): Promise<DatabasesCopyResult> {
  let copied = 0
  try {
    if (await databasesSize(source, origin) > MAX_ORIGIN_BYTES) return { copied, complete: false }
    await Promise.all([source.loadOrigin(origin), target.loadOrigin(origin)])
    const { databases, uncopied } = await source.run(readDatabasesInPage, [], DATABASES_TIMEOUT_MS)
    let complete = uncopied === 0
    for (const database of databases) {
      if (!await target.run(writeDatabaseInPage, [database], DATABASES_TIMEOUT_MS)) {
        complete = false
        continue
      }
      copied += 1
      if (remove && !await source.run(deleteDatabaseInPage, [database.name])) complete = false
    }
    return { copied, complete }
  } catch (error) {
    console.error('[workspace] Could not copy the databases of a website:', error)
    return { copied, complete: false }
  }
}
