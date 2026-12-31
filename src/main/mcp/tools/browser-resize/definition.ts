import { defineTool } from '../tool-definition.js'

export const browserResize = defineTool({
  name: 'browser_resize',
  title: 'Resize the page viewport',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  idempotent: true,
  description: 'Set or reset the page viewport for responsive UI testing.'
})
