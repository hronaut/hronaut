import { defineTool } from '../tool-definition.js'

export const browserPreflight = defineTool({
  name: 'browser_preflight',
  title: 'Check workspace readiness',
  category: 'Session',
  toolSet: 'qa',
  access: 'read',
  description: 'Check your workspace before navigation or a consequential action. Returns bounded PASS, WARN or BLOCKED checks for ownership, tab '
    + 'readiness, expected origin, site policy and human attention. Does not wake tabs or navigate. Session identity is unverified and write '
    + 'safety is never established by this check. No page contents, origins, policy rules or account data are returned. Recheck fresh state '
    + 'before acting; nothing is retried automatically.'
})
