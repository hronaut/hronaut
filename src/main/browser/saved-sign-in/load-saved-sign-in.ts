import { cookieAvailableToOrigin } from '../../site-data/browsing-data-websites.js'
import type { Browser } from '../browser.js'
import { publishChange } from '../browser-state/browser-state.js'
import { keepSessionCookies, saveSessionCookies } from '../session-cookies/saved-session-cookies.js'
import { cookieIdentity, readCookies, writeCookie, type WorkspaceCookie } from '../workspace-copy/cookies.js'
import { mergeLocalStorageInPage } from '../workspace-copy/local-storage.page.js'
import { withSiteDataPage } from '../workspace-copy/site-data-page.js'
import { workspaceSession } from '../workspace-data/workspace-data.js'
import { workspaceMayOpen } from '../workspace-navigation/workspace-navigation.js'
import { withWorkspaceStorageOperation } from '../workspace-operations/workspace-operations.js'
import { flushBrowserSessionStorage, normalizeWorkspaceStorageOrigins, workspacePartition } from '../workspace-storage.js'
import { readStorageStateFile } from './storage-state-file.js'

const MAX_LISTED_ORIGINS = 50

export interface SavedSignInResult {
  origin: string
  /** Cookies the workspace now holds with the file's values. */
  cookiesLoaded: number
  /** Cookies of the file that had already expired, so the saved sign-in may be over. */
  cookiesExpired: number
  /** Cookies Chromium did not take. */
  cookiesRefused: number
  localStorageItemsLoaded: number
  /** The file also has IndexedDB data for the origin, which is not loaded. */
  indexedDbNotLoaded?: true
  /** The file's cookies that this origin does not receive. */
  cookiesOfOtherWebsites: number
  /** Other origins the file has local storage for; load each with a call of its own. */
  otherOrigins: string[]
  note: string
}

/**
 * Loads one origin's part of a Playwright storage state file into an open workspace: the cookies the origin receives and
 * its own local storage. Values with the same names are replaced and others stay. The result never has values.
 */
export async function loadSavedSignIn(browser: Browser, workspaceId: string, value: string, path: string): Promise<SavedSignInResult> {
  const origin = normalizeWorkspaceStorageOrigins([value])[0]!
  if (!workspaceMayOpen(browser, workspaceId, `${origin}/`)) throw new Error('The workspace may not open this website, so nothing was loaded.')
  const state = await readStorageStateFile(path)
  const received = state.cookies.filter((cookie) => cookieAvailableToOrigin(cookie, origin))
  const cookies = received.filter(({ expirationDate }) => expirationDate === undefined || expirationDate > Date.now() / 1_000)
  const own = state.origins.filter((entry) => entry.origin === origin)
  const items = own.flatMap(({ localStorage }) => localStorage)
  const otherOrigins = [...new Set(state.origins.map((entry) => entry.origin))].filter((other) => other !== origin && other !== 'null')
  if (!received.length && !own.length) {
    throw new Error(`The file has nothing for ${origin}, so nothing was loaded.${otherOrigins.length
      ? ` It has local storage for ${otherOrigins.slice(0, MAX_LISTED_ORIGINS).join(', ')}.` : ''}`)
  }

  const loaded = await withWorkspaceStorageOperation(browser, workspaceId, 'copying workspace data', async () => {
    const group = browser.mcpTabGroups.get(workspaceId)!
    const browserSession = workspaceSession(browser, workspaceId)
    // The sign-ins saved at the last quit are back first, so they do not replace the loaded ones later.
    await keepSessionCookies(browserSession)
    try {
      return await withSiteDataPage(workspacePartition(browser.options.partition, group.storageId), async (page) => {
        // Local storage first: it alone can fail as a whole, such as over the website's quota.
        if (items.length) {
          await page.loadOrigin(origin)
          await page.run(mergeLocalStorageInPage, [items])
        }
        for (const cookie of cookies) await writeCookie(browserSession, page, cookie).catch(() => undefined)
        const present = new Map((await readCookies(page)).map((cookie) => [cookieIdentity(cookie), cookie.value]))
        return cookies.filter((cookie: WorkspaceCookie) => present.get(cookieIdentity(cookie)) === cookie.value).length
      })
    } finally {
      await flushBrowserSessionStorage(browserSession)
      await saveSessionCookies(browserSession)
      group.origins = normalizeWorkspaceStorageOrigins([...group.origins, origin])
      publishChange(browser)
    }
  }, true)

  return {
    origin,
    cookiesLoaded: loaded,
    cookiesExpired: received.length - cookies.length,
    cookiesRefused: cookies.length - loaded,
    localStorageItemsLoaded: items.length,
    ...(own.some(({ hasDatabases }) => hasDatabases) ? { indexedDbNotLoaded: true } : {}),
    cookiesOfOtherWebsites: state.cookies.length - received.length,
    otherOrigins: otherOrigins.slice(0, MAX_LISTED_ORIGINS),
    note: 'Reload pages of this website that are already open. This does not prove that the website still accepts the sign-in.'
  }
}
