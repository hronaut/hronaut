import { defineTool } from '../tool-definition.js'

export const browserVisitHistory = defineTool({
  name: 'browser_visit_history',
  title: 'Manage visit history',
  category: 'Session',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { list: 'read' },
  destructive: true,
  description: 'Search, remove, clear, or reopen locally recorded web visits.'
})
