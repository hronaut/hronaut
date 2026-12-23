import { perBrowser } from '../per-browser.js'

interface AgentPause {
  /** Every agent is paused. */
  all: boolean
  /** Whether the person may let agents go on in a tab while all are paused. */
  overridesAllowed: boolean
  /** The tabs where they did. */
  readonly resumedTabIds: Set<string>
}

export const agentPauseOf = perBrowser((): AgentPause => ({ all: false, overridesAllowed: true, resumedTabIds: new Set() }))
