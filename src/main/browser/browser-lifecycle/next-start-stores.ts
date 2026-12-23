import { perBrowser } from '../per-browser.js'
import { ClosedTabsStore } from '../saved-closed-tabs/saved-closed-tabs.js'
import { TabHistoryStore } from '../saved-tab-history/saved-tab-history.js'

interface NextStartStores {
  readonly tabHistory?: TabHistoryStore
  readonly closedTabs?: ClosedTabsStore
}

/** Where the tabs' Back and Forward history and Recently closed are kept for the next start, when they are. */
export const nextStartStoresOf = perBrowser(({ options }): NextStartStores => ({
  tabHistory: options.tabHistoryPath ? new TabHistoryStore(options.tabHistoryPath) : undefined,
  closedTabs: options.closedTabsPath ? new ClosedTabsStore(options.closedTabsPath) : undefined
}))
