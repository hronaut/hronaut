import { defineTool } from '../tool-definition.js'

export const browserAuditReceipts = defineTool({
  name: 'browser_audit_receipts',
  title: 'Manage action audit receipts',
  category: 'Session',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { list: 'read', read: 'read', evidence: 'read' },
  destructive: true,
  openWorld: false,
  description: 'Start or stop action receipts for your workspace, list retained runs, read a sanitized JSON report, or resolve an evidence reference to '
    + 'the report tool that can open it. Off by default. Keeps three runs of at most 1 MiB / 1000 entries; a fourth retires the oldest. Reports '
    + 'hold tool names, opaque identifiers, access decisions and outcomes, never arguments, results, URLs or page contents. Live references '
    + 'expire when the process, control, page or tab changes. Omitted evidence is counted and interrupted actions are never replayed. Audit, '
    + 'workspace-lifecycle and wallet tools are not recorded.'
})
