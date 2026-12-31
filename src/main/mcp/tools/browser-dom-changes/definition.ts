import { defineTool } from '../tool-definition.js'

export const browserDomChanges = defineTool({
  name: 'browser_dom_changes',
  title: 'Track DOM changes',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  description: 'Record bounded structural DOM mutations in one workspace tab without returning page text, markup, IDs, classes, or values.'
})
