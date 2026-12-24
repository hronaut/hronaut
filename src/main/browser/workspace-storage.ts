import { session, type Session } from 'electron'
import { LocalizedError } from '../localized-error.js'
import { forgetSessionCookies, saveSessionCookies } from './session-cookies/saved-session-cookies.js'

/** Writes a session's site data and cookies to the disk, with the session cookies it keeps for the next start. */
export async function flushBrowserSessionStorage(browserSession: Session): Promise<void> {
  const results = await Promise.allSettled([
    browserSession.flushStorageData(),
    browserSession.cookies.flushStore(),
    saveSessionCookies(browserSession)
  ])
  const errors = results.flatMap((result) => result.status === 'rejected' ? [result.reason] : [])
  if (errors.length) {
    throw new LocalizedError('appErrors.workspaceData.flushFailed', undefined, { cause: new AggregateError(errors) })
  }
}

export function workspacePartition(defaultPartition: string, storageId: string): string {
  const profile = defaultPartition.startsWith('persist:') ? defaultPartition.slice('persist:'.length) : defaultPartition
  return `persist:${profile}-workspace-${storageId}`
}

export function normalizeWorkspaceStorageOrigins(values: string[]): string[] {
  const origins = new Set<string>()
  for (const value of values) {
    const parsed = new URL(value)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      // Agents read which origin was refused; a person reads the rule without the address.
      throw new LocalizedError('appErrors.workspaceData.invalidOrigin', undefined, { message: `Workspace storage origin must be HTTP or HTTPS: ${value}` })
    }
    origins.add(parsed.origin)
  }
  return [...origins].sort()
}

/**
 * Deletes a closed or deleted workspace's storage. Its downloads that have not ended go on, as Chrome's go on once
 * their tab or window closes, and paused ones can still be resumed: closing the session's connections would fail them,
 * and clearing its downloads would cancel any that Chromium stops and could resume. So its cookies, site data and cache
 * go now, and the rest, with every connection, once those downloads end.
 */
export async function destroyWorkspaceStorage(
  partition: string,
  configureSession?: (browserSession: Session) => void,
  downloadsEnd?: (browserSession: Session) => Promise<void> | undefined
): Promise<void> {
  const browserSession = session.fromPartition(partition, { cache: true })
  configureSession?.(browserSession)
  const clearEverything = async (): Promise<void> => {
    await browserSession.closeAllConnections()
    await browserSession.clearData()
    await forgetSessionCookies(browserSession)
    await flushBrowserSessionStorage(browserSession)
  }
  const downloads = downloadsEnd?.(browserSession)
  if (!downloads) return clearEverything()
  await browserSession.clearData({
    dataTypes: ['backgroundFetch', 'cache', 'cookies', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers', 'webSQL']
  })
  await forgetSessionCookies(browserSession)
  await flushBrowserSessionStorage(browserSession)
  void (async () => {
    // A download can start after the wait began, so the downloads are checked again once those it waited for ended.
    for (let ending: Promise<void> | undefined = downloads; ending; ending = downloadsEnd?.(browserSession)) await ending
    await clearEverything()
  })().catch((error: unknown) => {
    console.error('[workspace] Could not delete the rest of the storage of a closed workspace after its downloads ended:', error)
  })
}
