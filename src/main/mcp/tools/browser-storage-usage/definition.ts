import { defineTool } from '../tool-definition.js'

export const browserStorageUsage = defineTool({
  name: 'browser_storage_usage',
  title: 'Inspect browser storage usage',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'read',
  description: 'Inspect aggregate usage, quota, and browser-defined storage-category byte counts for one workspace tab. The report is read-only and never '
    + 'returns stored keys, values, filenames, or response bodies.'
})
