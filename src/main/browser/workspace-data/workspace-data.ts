import { session, type Session } from 'electron'
import type { BrowserWorkspaceSite, BrowserWorkspaceStorageTransferOptions, BrowserWorkspaceStorageTransferResult } from '../../../shared/types.js'
import { LocalizedError } from '../../localized-error.js'
import { keepSessionCookies, saveSessionCookies } from '../session-cookies/saved-session-cookies.js'
import { withWorkspaceMoveGuard } from '../workspace-move-guard.js'
import { chosenWorkspaceSites, groupWorkspaceSites, sitesWithData } from '../workspace-copy/sites.js'
import { transferWorkspaceStorage as transferPartitionStorage } from '../workspace-copy/workspace-copy.js'
import { normalizeWorkspaceStorageOrigins, workspacePartition } from '../workspace-storage.js'
import type { Browser } from '../browser.js'
import { withGlobalWorkspaceStorageOperation, withSavedWorkspaceOperation, withWorkspaceOperation, withWorkspaceStorageOperation } from '../workspace-operations/workspace-operations.js'
import { publishChange } from '../browser-state/browser-state.js'
import { isClosingWorkspace } from '../workspace-archive/workspace-archive.js'

/** A workspace that is gone: agents read its id, the person that it is no longer available. */
function unknownWorkspace(workspaceId: string): LocalizedError {
  return new LocalizedError('appErrors.workspace.unavailable', undefined, { message: `Unknown workspace: ${workspaceId}.` })
}

/** The origins an open or archived workspace keeps site data for. */
export function listWorkspaceStorageOrigins(browser: Browser, workspaceId: string): string[] {
  const workspace = browser.mcpTabGroups.get(workspaceId) ?? browser.savedTabGroups.get(workspaceId)
  if (!workspace) throw unknownWorkspace(workspaceId)
  return [...workspace.origins]
}

/** The websites an open or archived workspace keeps site data for, each with its origins. */
export function listWorkspaceSites(browser: Browser, workspaceId: string): Promise<BrowserWorkspaceSite[]> {
  return groupWorkspaceSites(listWorkspaceStorageOrigins(browser, workspaceId))
}

/** The configured session of an open workspace's isolated storage. */
export function workspaceSession(browser: Browser, workspaceId: string): Session {
  const workspace = browser.mcpTabGroups.get(workspaceId)
  if (!workspace) throw unknownWorkspace(workspaceId)
  const partition = workspacePartition(browser.options.partition, workspace.storageId)
  const browserSession = session.fromPartition(partition, { cache: true })
  browser.options.configureSession?.(browserSession)
  return browserSession
}

/**
 * Runs a website data cleanup on an open workspace's session while it holds the workspace and every workspace's storage
 * busy. Its saved session cookies are back first and saved again after, so cookies it clears do not come back.
 */
export async function withWorkspaceSiteDataCleanup<T>(
  browser: Browser,
  workspaceId: string,
  operation: (browserSession: Session) => Promise<T>
): Promise<T> {
  return withWorkspaceStorageOperation(
    browser,
    workspaceId,
    'clearing website data',
    async () => {
      const browserSession = workspaceSession(browser, workspaceId)
      await keepSessionCookies(browserSession)
      try {
        return await operation(browserSession)
      } finally {
        await saveSessionCookies(browserSession)
      }
    },
    true
  )
}

/**
 * Runs a website data cleanup on the session of every workspace, archived ones too, one after another, while it holds
 * them all and refuses when one is busy, so none is left half done. The sites each is known to keep data for become the
 * ones `keepsData` names, or stay when it is left out.
 */
export async function withEveryWorkspaceDataCleanup(
  browser: Browser,
  operation: (browserSession: Session) => Promise<void>,
  keepsData?: (workspaceId: string) => string[]
): Promise<void> {
  const action = 'clearing website data'
  const open = [...browser.mcpTabGroups.values()]
  const archived = [...browser.savedTabGroups.values()]
  const clearAll = async (): Promise<void> => {
    for (const workspace of [...open, ...archived]) {
      const browserSession = session.fromPartition(workspacePartition(browser.options.partition, workspace.storageId), { cache: true })
      browser.options.configureSession?.(browserSession)
      await keepSessionCookies(browserSession)
      try {
        await operation(browserSession)
      } finally {
        await saveSessionCookies(browserSession)
      }
      if (keepsData) workspace.origins = normalizeWorkspaceStorageOrigins(keepsData(workspace.id))
    }
  }
  const holdArchived = archived.reduce((held, { id }) => () => withSavedWorkspaceOperation(browser, id, action, held), clearAll)
  const holdAll = open.reduce((held, { id }) => () => withWorkspaceOperation(browser, id, action, held), holdArchived)
  await withGlobalWorkspaceStorageOperation(browser, action, holdAll)
}

/**
 * Copies, or for two archived workspaces moves, sign-ins and site data from
 * one workspace to another, holding both and every workspace's storage busy,
 * and refusing a workspace the person just closed. `onProgress` hears how much
 * is done, from 0 to 1.
 */
export async function transferWorkspaceStorage(
  browser: Browser,
  options: BrowserWorkspaceStorageTransferOptions,
  onProgress?: (done: number) => void
): Promise<BrowserWorkspaceStorageTransferResult> {
  const sourceId = options.sourceWorkspaceId
  const targetId = options.targetWorkspaceId
  if (sourceId === targetId) throw new LocalizedError('appErrors.workspaceData.sameWorkspace')
  const source = browser.mcpTabGroups.get(sourceId) ?? browser.savedTabGroups.get(sourceId)
  const target = browser.mcpTabGroups.get(targetId) ?? browser.savedTabGroups.get(targetId)
  if (!source || !target) throw new LocalizedError('appErrors.workspaceData.unavailable')
  const closing = [source, target].find((workspace) => isClosingWorkspace(browser, workspace.id))
  if (closing) throw new LocalizedError('appErrors.workspaceData.justClosed', { name: closing.name })
  const mode = options.mode
  if (mode === 'move' && (!browser.savedTabGroups.has(sourceId) || !browser.savedTabGroups.has(targetId))) throw new LocalizedError('appErrors.workspaceData.moveRequiresArchive')
  const action = mode === 'move' ? 'moving workspace data' : 'copying workspace data'
  const lock = <T>(id: string, operation: () => Promise<T>): Promise<T> => (
    browser.mcpTabGroups.has(id)
      ? withWorkspaceOperation(browser, id, action, operation, mode === 'move')
      : withSavedWorkspaceOperation(browser, id, action, operation)
  )
  return withGlobalWorkspaceStorageOperation(browser, action, () => lock(sourceId, () => lock(targetId, async () => {
    const sites = await chosenWorkspaceSites(source.origins, options.sites)
    const origins = normalizeWorkspaceStorageOrigins(sites.flatMap((site) => site.origins))
    const copy = (permissions = { allowCookieCleanup: false, allowLocalStorageCleanup: false }) => transferPartitionStorage({
      ...permissions,
      sourcePartition: workspacePartition(browser.options.partition, source.storageId),
      targetPartition: workspacePartition(browser.options.partition, target.storageId),
      mode,
      origins,
      cookies: options.sites ? { sites: options.sites } : 'all',
      configureSession: browser.options.configureSession,
      ...(onProgress ? { onProgress } : {})
    })
    const sourceSession = session.fromPartition(workspacePartition(browser.options.partition, source.storageId))
    const targetSession = session.fromPartition(workspacePartition(browser.options.partition, target.storageId))
    const result = mode === 'move'
      ? await withWorkspaceMoveGuard(sourceSession, permissions => withWorkspaceMoveGuard(targetSession, () => copy(permissions)))
      : await copy()
    target.origins = normalizeWorkspaceStorageOrigins([...target.origins, ...origins])
    if ('lastUsedAt' in target) target.lastUsedAt = new Date().toISOString()
    publishChange(browser)
    return {
      sourceWorkspaceId: sourceId,
      targetWorkspaceId: targetId,
      mode,
      ...(result.cleanupStatus ? { cleanupStatus: result.cleanupStatus } : {}),
      cookieCount: result.cookieCount,
      ...(result.omittedPartitionedCookieCount ? { omittedPartitionedCookieCount: result.omittedPartitionedCookieCount } : {}),
      localStorageItemCount: result.localStorageItemCount,
      databaseCount: result.databaseCount,
      sites: await sitesWithData(sites, result.cookieHosts, result.storedOrigins),
      incompleteSites: (await groupWorkspaceSites(result.incompleteOrigins)).map(({ site }) => site)
    }
  })))
}
