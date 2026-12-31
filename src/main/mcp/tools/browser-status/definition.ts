import { defineTool } from '../tool-definition.js'

export const browserStatus = defineTool({
  name: 'browser_status',
  title: 'Show browser status',
  category: 'Session',
  toolSet: 'essentials',
  access: 'read',
  description: 'Show the current workspace, endpoint, tabs, and active workspace tab.'
})
