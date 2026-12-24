import type { McpTabActivity } from '../../../shared/types.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { perBrowser } from '../per-browser.js'
import { AGENT_DRAWING_LINGER_MS, keepPageDrawn } from './page-drawing.js'

/** How to let each call in flight go, by its activity id. */
const callsOf = perBrowser((): { releases: Map<string, () => void> } => ({ releases: new Map() }))

/** Keeps a tab's page drawn while an agent's call on it runs and a moment longer, whether or not the person sees it. */
export function drawPageDuringCall(browser: Browser, tab: BrowserTab, activity: Pick<McpTabActivity, 'activityId' | 'phase'>): void {
  const { releases } = callsOf(browser)
  const earlier = releases.get(activity.activityId)
  releases.delete(activity.activityId)
  if (activity.phase === 'started') releases.set(activity.activityId, keepPageDrawn(browser, tab, AGENT_DRAWING_LINGER_MS))
  earlier?.()
}
