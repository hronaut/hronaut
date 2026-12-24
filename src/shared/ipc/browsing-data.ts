import type { BrowsingDataClearOptions, BrowsingDataSiteSummary, BrowsingDataSummary, BrowsingDataWebsiteSummary, WebsiteDataKind } from '../types.js'
import type { InvokeChannel } from './channel.js'

/** What Hronaut keeps of the person's browsing, for Clear browsing data and a site's data. */
export const BROWSING_DATA_IPC = {
  /** Shell → main: how much of each kind of browsing data is kept. */
  summary: 'browsing-data:summary' as InvokeChannel<[], BrowsingDataSummary>,
  /** Shell → main: what one website keeps, for the tab showing it. */
  siteSummary: 'browsing-data:site-summary' as InvokeChannel<[url: string, tabId: string], BrowsingDataSiteSummary>,
  /** Shell → main: clears one website's cookies, storage and cache for the tab showing it, answering with what it keeps after. */
  clearSite: 'browsing-data:clear-site' as InvokeChannel<[url: string, tabId: string], BrowsingDataSiteSummary>,
  /** Shell → main: clears the cookies and storage, or the cached files, of all websites in every workspace. */
  clearAllSites: 'browsing-data:clear-all-sites' as InvokeChannel<[kind: WebsiteDataKind], void>,
  /** Shell → main: every website that keeps data. */
  websites: 'browsing-data:websites' as InvokeChannel<[], BrowsingDataWebsiteSummary[]>,
  /** Shell → main: clears the chosen kinds of data, answering with what is kept after. */
  clear: 'browsing-data:clear' as InvokeChannel<[options: BrowsingDataClearOptions], BrowsingDataSummary>
} as const
