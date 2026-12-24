import { session, type Cookie } from 'electron'
import type { BrowserImportExistingChoice, BrowserImportResult } from '../../../shared/browser-import.js'
import { BrowserImportError, type DestinationSites, type ImportSite } from '../../browser-import/contracts.js'
import type { ImportDestination } from '../../browser-import/service.js'
import { cookieHost } from '../../browser-import/sites.js'
import { writeImportedCookies } from '../../browser-import/write.js'
import { keepSessionCookies } from '../session-cookies/saved-session-cookies.js'
import { evaluateWorkspaceNavigation } from '../workspace-navigation-policy.js'
import { normalizeWorkspaceStorageOrigins, workspacePartition } from '../workspace-storage.js'
import type { Browser } from '../browser.js'
import { withGlobalWorkspaceStorageOperation, withSavedWorkspaceOperation, withWorkspaceOperation } from '../workspace-operations/workspace-operations.js'
import { publishChange } from '../browser-state/browser-state.js'
import { sessionCookiesOf } from '../session-hooks/session-hooks.js'

/**
 * An open or archived workspace as a browser import destination, with a
 * fingerprint of its storage and navigation policy so an import can tell
 * that it changed meanwhile.
 */
export function browserImportDestination(browser: Browser, id: string): ImportDestination {
  const group = browser.mcpTabGroups.get(id) ?? browser.savedTabGroups.get(id)
  if (!group) throw new BrowserImportError('expired')
  return { id, name: group.name, fingerprint: JSON.stringify([group.storageId, group.navigationPolicy]) }
}

/** Whether a workspace's site rules let it open the page a cookie belongs to. */
function cookieAllowed(policy: Parameters<typeof evaluateWorkspaceNavigation>[0], cookie: Cookie): boolean {
  return evaluateWorkspaceNavigation(policy, `${cookie.secure ? 'https' : 'http'}://${cookieHost(cookie)}/`).allowed
}

/** What the workspace already holds, so the import can say which sites it would replace before the person chooses. */
export async function inspectImportDestination(browser: Browser, destination: ImportDestination): Promise<DestinationSites> {
  const id = destination.id
  const group = browser.mcpTabGroups.get(id) ?? browser.savedTabGroups.get(id)
  if (!group) throw new BrowserImportError('expired')
  if (browser.workspaceStorageOperation || browser.workspaceOperations.has(id) || browser.savedWorkspaceOperations.has(id)) {
    throw new BrowserImportError('workspaceBusy')
  }
  const { origins, navigationPolicy } = group
  const target = session.fromPartition(workspacePartition(browser.options.partition, group.storageId))
  browser.options.configureSession?.(target)
  await keepSessionCookies(target)
  const cookies = await target.cookies.get({})
  return {
    hosts: [...new Set([...cookies.map(cookieHost), ...origins.map(origin => new URL(origin).hostname)])],
    allowed: cookie => cookieAllowed(navigationPolicy, cookie)
  }
}

/**
 * Writes cookies imported from another browser into a workspace's isolated
 * storage, keeping only those its navigation policy allows, while no other
 * operation holds the workspace or any workspace's storage busy. The
 * destination must still match its fingerprint when the write starts.
 */
export async function importBrowserCookies(
  browser: Browser, destination: ImportDestination, sites: ImportSite[], existing: BrowserImportExistingChoice
): Promise<BrowserImportResult> {
  const id = destination.id
  if (!browser.mcpTabGroups.has(id) && !browser.savedTabGroups.has(id)) throw new BrowserImportError('expired')
  if (browser.workspaceStorageOperation || browser.workspaceOperations.has(id) || browser.savedWorkspaceOperations.has(id)) throw new BrowserImportError('workspaceBusy')
  const action = 'importing browser cookies'
  return withGlobalWorkspaceStorageOperation(browser, action, () => {
    const write = async () => {
      if (browserImportDestination(browser, id).fingerprint !== destination.fingerprint) throw new BrowserImportError('expired')
      const group = (browser.mcpTabGroups.get(id) ?? browser.savedTabGroups.get(id))!
      const target = session.fromPartition(workspacePartition(browser.options.partition, group.storageId))
      browser.options.configureSession?.(target)
      // The sign-ins it saved at the last quit are back first, so the import sees them as the cookies a site has.
      await keepSessionCookies(target)
      sessionCookiesOf(browser).importing.add(target)
      try {
        const { origins, ...result } = await writeImportedCookies(target, sites, {
          origins: group.origins, allowed: cookie => cookieAllowed(group.navigationPolicy, cookie), existing
        })
        if (origins.length) {
          group.origins = normalizeWorkspaceStorageOrigins([...group.origins, ...origins])
          publishChange(browser)
        }
        return result
      } finally {
        sessionCookiesOf(browser).importing.delete(target)
        publishChange(browser, false)
      }
    }
    return browser.mcpTabGroups.has(id)
      ? withWorkspaceOperation(browser, id, action, write)
      : withSavedWorkspaceOperation(browser, id, action, write)
  })
}
