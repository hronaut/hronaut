import { defineTool } from '../tool-definition.js'

export const browserBookmarks = defineTool({
  name: 'browser_bookmarks',
  title: 'Manage bookmarks',
  category: 'Session',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { list: 'read' },
  destructive: true,
  description: 'List, save, rename, remove, or open local browser bookmarks. Saving an address that is already bookmarked leaves that bookmark unchanged.'
})
