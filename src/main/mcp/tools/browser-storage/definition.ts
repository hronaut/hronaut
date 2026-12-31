import { defineTool } from '../tool-definition.js'

export const browserStorage = defineTool({
  name: 'browser_storage',
  title: 'Manage browser storage',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'site-data',
  actionAccess: { list: 'read', get: 'read' },
  destructive: true,
  description: 'Inspect or edit bounded local storage, session storage, and non-HttpOnly cookies in one workspace tab.'
})
