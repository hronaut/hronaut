import { defineTool } from '../tool-definition.js'

export const browserDiagnosticLogs = defineTool({
  name: 'browser_diagnostic_logs',
  title: 'Manage diagnostic logs',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  destructive: true,
  description: 'Inspect, preserve across navigation, or clear the bounded Console and Network evidence for one workspace tab.'
})
