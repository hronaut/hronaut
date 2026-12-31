import { defineTool } from '../tool-definition.js'

export const browserIndexeddb = defineTool({
  name: 'browser_indexeddb',
  title: 'Inspect IndexedDB',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'read',
  description: 'Inspect bounded IndexedDB databases, object-store schemas, indexes, counts, keys, and optional record previews for one workspace tab. '
    + 'Values are omitted by default and the tool is read-only.'
})
