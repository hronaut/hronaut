import { defineTool } from '../tool-definition.js'

export const browserPwa = defineTool({
  name: 'browser_pwa',
  title: 'Inspect PWA and offline data',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'read',
  description: 'Inspect service-worker registrations and bounded Cache Storage entries for one workspace tab. Cached response bodies and headers are '
    + 'omitted by default, and the tool is read-only.'
})
