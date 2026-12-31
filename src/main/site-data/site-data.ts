import type { Session } from 'electron'
import { cookieAvailableToOrigin } from './browsing-data-websites.js'
import { keepSessionCookies } from '../browser/session-cookies/saved-session-cookies.js'
import { loadSavedSignIn } from '../browser/saved-sign-in/load-saved-sign-in.js'
import type { Browser } from '../browser/browser.js'
import type { BrowserTab } from '../browser/browser-tab.js'
import { isWebUrl } from '../browser/url.js'
import type { HistoryStore } from '../bookmarks-history/history-store.js'
import type { SiteDataOperations, SiteDataType } from '../mcp/server.js'
import type { BrowsingDataSiteSummary, WebsiteDataKind } from '../../shared/types.js'
import { withEveryWorkspaceDataCleanup, withWorkspaceSiteDataCleanup, workspaceSession } from '../browser/workspace-data/workspace-data.js'
import { forgetHistoryPages } from '../browser/tab-history-pages/forget-history-pages.js'
import { forgetTrustedCertificates } from '../browser/certificate-errors/certificate-errors.js'
import { publishChange } from '../browser/browser-state/browser-state.js'

function closedTabOrigin(url: string): string | undefined {
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}

interface SiteDataHost {
  /** The tab runtime, which clears a workspace's site data between its storage operations. */
  tabs(): Browser
  /** The visit history; the collection and browsing data IPC, the MCP server and shutdown read it too. */
  historyStore(): Pick<HistoryStore, 'list' | 'clearOrigin'>
  publishVisitHistory(): void
}

/**
 * One website's stored data in a browser session: what it holds, as the shell's site summary and agents read it, and
 * clearing chosen kinds of it from one workspace for an agent or the person. `agentSiteData` is what the MCP server
 * offers agents; `clearWebsiteData` is Site controls' Clear data for this website, and `clearAllWebsiteData` Settings' for all of them.
 */
export function createSiteData(host: SiteDataHost): {
  currentBrowsingDataSiteSummary(value: string, browserSession: Session | undefined): Promise<BrowsingDataSiteSummary>
  clearWebsiteData(workspaceId: string, value: string): Promise<BrowsingDataSiteSummary>
  clearAllWebsiteData(kind: WebsiteDataKind): Promise<void>
  agentSiteData: SiteDataOperations
} {
  async function currentBrowsingDataSiteSummary(
    value: string,
    browserSession: Session | undefined
  ): Promise<BrowsingDataSiteSummary> {
    if (!browserSession) throw new Error('Persistent browser storage is unavailable')
    let url: URL
    try {
      url = new URL(value)
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) throw new Error()
    } catch {
      throw new TypeError('Website must be a valid HTTP or HTTPS address')
    }
    const history = host.historyStore().list().filter((entry) => new URL(entry.url).origin === url.origin)
    const cookies = (await browserSession.cookies.get({}))
      .filter((cookie) => cookieAvailableToOrigin(cookie, url.origin))
    return {
      origin: url.origin,
      cookieCount: cookies.length,
      historyEntries: history.length,
      historyVisits: history.reduce((total, entry) => total + entry.visitCount, 0)
    }
  }

  /**
   * Removes the cookies the origin receives, the ones its summary counts. Chromium clears cookies by origin for the whole
   * registrable domain, such as every subdomain of example.com, and with them cached HTTP sign-ins, so they are removed
   * one name at a time, through the origin's own address at the cookie's path, which only cookies the origin receives
   * are sent to.
   */
  async function removeOriginCookies(browserSession: Session, origin: string): Promise<void> {
    const cookies = (await browserSession.cookies.get({})).filter((cookie) => cookieAvailableToOrigin(cookie, origin))
    for (const cookie of cookies) await browserSession.cookies.remove(`${origin}${cookie.path || '/'}`, cookie.name)
  }

  async function clearWorkspaceSiteData(
    workspaceId: string,
    value: string,
    dataTypes: SiteDataType[]
  ): Promise<{ origin: string; cleared: SiteDataType[]; remaining: BrowsingDataSiteSummary }> {
    return withWorkspaceSiteDataCleanup(host.tabs(), workspaceId, async (browserSession) => {
      const site = await currentBrowsingDataSiteSummary(value, browserSession)
      const selected = new Set(dataTypes)
      const originScope = { origins: [site.origin], originMatchingMode: 'origin-in-all-contexts' as const }
      if (selected.has('history')) {
        await host.historyStore().clearOrigin(site.origin)
        // The website's pages in the workspace's Recently closed tabs and in its tabs' Back and Forward lists go with its
        // history, as in Chrome; other workspaces' tabs are not the agent's to change.
        forgetHistoryPages(host.tabs(), (url) => closedTabOrigin(url) === site.origin, workspaceId)
        host.publishVisitHistory()
        // The certificates the person chose to trust anyway for the website in the workspace go too, as in Chrome.
        forgetTrustedCertificates({ host: new URL(site.origin).hostname, session: browserSession })
      }
      if (selected.has('cookies-and-storage') && selected.has('cache')) {
        await browserSession.clearData({
          dataTypes: ['backgroundFetch', 'cache', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers', 'webSQL'],
          ...originScope
        })
        await removeOriginCookies(browserSession, site.origin)
      } else if (selected.has('cookies-and-storage')) {
        await browserSession.clearData({
          dataTypes: ['backgroundFetch', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers', 'webSQL'],
          ...originScope
        })
        await browserSession.clearStorageData({ storages: ['cachestorage'], origin: site.origin })
        await removeOriginCookies(browserSession, site.origin)
      } else if (selected.has('cache')) {
        await browserSession.clearData({ dataTypes: ['cache'], ...originScope })
      }
      return {
        origin: site.origin,
        cleared: dataTypes,
        remaining: await currentBrowsingDataSiteSummary(site.origin, browserSession)
      }
    })
  }

  /**
   * The person's Clear data for this website in Site controls, as Chrome's: the website's cookies, storage, service
   * workers and cache in the tab's workspace, leaving its history and permissions. Its pages open in the workspace
   * still hold what they read, so each offers to reload, as after a permission change.
   */
  async function clearWebsiteData(workspaceId: string, value: string): Promise<BrowsingDataSiteSummary> {
    const { origin, remaining } = await clearWorkspaceSiteData(workspaceId, value, ['cookies-and-storage', 'cache'])
    offerReload((tab) => tab.mcpGroupId === workspaceId && closedTabOrigin(tab.url) === origin)
    return remaining
  }

  /** Offers to reload the open pages that still hold what they read before it was cleared. */
  function offerReload(holdsClearedData: (tab: BrowserTab) => boolean): void {
    const browser = host.tabs()
    let offered = false
    for (const tab of browser.tabs.values()) {
      if (tab.sleeping || tab.webContents.isDestroyed() || !holdsClearedData(tab)) continue
      if (tab.permissionReloadOffered === tab.documentGeneration) continue
      tab.permissionReloadOffered = tab.documentGeneration
      offered = true
    }
    if (offered) publishChange(browser, false)
  }

  /**
   * The person's Clear for the cookies and site data, or the cached files, of all websites in every workspace, archived
   * ones too. Cookies take the storage, service workers and HTTP sign-ins with them, as in Chrome, and leave each
   * workspace knowing only the websites its tabs still show. Clearing the cache keeps what a website stored itself to
   * work offline.
   */
  async function clearAllWebsiteData(kind: WebsiteDataKind): Promise<void> {
    const browser = host.tabs()
    if (kind === 'cache') {
      await withEveryWorkspaceDataCleanup(browser, async (browserSession) => {
        await browserSession.clearCache()
        await browserSession.clearCodeCaches({})
      })
      return
    }
    await withEveryWorkspaceDataCleanup(browser, async (browserSession) => {
      await browserSession.clearData({
        dataTypes: ['backgroundFetch', 'cookies', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers', 'webSQL']
      })
      await browserSession.clearStorageData({ storages: ['cachestorage'] })
      await browserSession.clearAuthCache()
    }, (workspaceId) => [...browser.tabs.values()]
      .filter((tab) => tab.mcpGroupId === workspaceId && isWebUrl(tab.url))
      .map((tab) => new URL(tab.url).origin))
    publishChange(browser)
    offerReload((tab) => isWebUrl(tab.url))
  }

  /** Agents' site data operations, each in the session of the workspace they name. */
  const agentSiteData: SiteDataOperations = {
    inspect: async (workspaceId, origin) => {
      const browserSession = workspaceSession(host.tabs(), workspaceId)
      // A workspace without tabs has its saved session cookies back first, as the sites it shows would.
      await keepSessionCookies(browserSession)
      return currentBrowsingDataSiteSummary(origin, browserSession)
    },
    clear: (workspaceId, origin, dataTypes: SiteDataType[]) => clearWorkspaceSiteData(workspaceId, origin, dataTypes),
    loadState: (workspaceId, origin, path) => loadSavedSignIn(host.tabs(), workspaceId, origin, path)
  }

  return { currentBrowsingDataSiteSummary, clearWebsiteData, clearAllWebsiteData, agentSiteData }
}
