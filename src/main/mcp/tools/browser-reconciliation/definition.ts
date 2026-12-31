import { defineTool } from '../tool-definition.js'

export const browserReconciliation = defineTool({
  name: 'browser_reconciliation',
  title: 'Reconcile a browser record',
  category: 'Session',
  toolSet: 'qa',
  access: 'read',
  description: 'Perform a bounded, read-only lookup of one logical item and target before a visible browser write. Returns new, already_present, changed, '
    + 'not_found, blocked, or unknown from exact isolated-world origin, account, and target comparisons. Identifiers and page values are '
    + 'returned only as domain-separated fingerprints. Repeat the same reconciliation as a browser_click precondition to prevent stale '
    + 'preparation from dispatching a write.'
})
