import { defineTool } from '../tool-definition.js'

export const browserSecurity = defineTool({
  name: 'browser_security',
  title: 'Inspect connection security',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Inspect the current main document transport, TLS connection, and bounded certificate metadata without returning raw certificates.'
})
