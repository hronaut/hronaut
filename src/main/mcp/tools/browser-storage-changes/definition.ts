import { defineTool } from '../tool-definition.js'

export const browserStorageChanges = defineTool({
  name: 'browser_storage_changes',
  title: 'Track browser storage changes',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  description: 'Set a volatile per-origin baseline and compare bounded local storage, session storage, and applicable cookie changes after an action. '
    + 'Values are omitted by default and HttpOnly cookie values are never returned.'
})
