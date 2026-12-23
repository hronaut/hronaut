import type { Browser } from '../browser.js'
import { perBrowser } from '../per-browser.js'

interface AgentFollow {
  enabled: boolean
  /**
   * The tab following last showed, the agent it followed there (its opaque presence key and cleaned name) and the tab
   * selection that showed it: any later selection means the person moved on.
   */
  current?: { tabId: string; agentId: string; agentName: string; selectionGeneration: number }
}

export const agentFollowOf = perBrowser((browser): AgentFollow => ({ enabled: browser.options.followAgentActivity === true }))

/** What the shell shows of following: only while the tab it showed is still the one in view. */
export function publishedAgentFollow(browser: Browser): { tabId: string; agentName: string } | undefined {
  const follow = agentFollowOf(browser).current
  if (
    !follow
    || !agentFollowOf(browser).enabled
    || follow.tabId !== browser.activeTabId
    // A tab the person picked, even the same one again, is not being followed.
    || follow.selectionGeneration !== browser.tabSelectionGeneration
    || !browser.tabs.has(follow.tabId)
  ) return undefined
  return { tabId: follow.tabId, agentName: follow.agentName }
}
