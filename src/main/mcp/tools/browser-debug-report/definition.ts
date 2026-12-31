import { defineTool } from '../tool-definition.js'

export const browserDebugReport = defineTool({
  name: 'browser_debug_report',
  title: 'Create a debug report',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Summarize bounded console and network evidence for one workspace tab in a copy-ready, security-filtered report.'
})
