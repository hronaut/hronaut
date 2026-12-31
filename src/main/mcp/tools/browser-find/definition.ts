import { defineTool } from '../tool-definition.js'

export const browserFind = defineTool({
  name: 'browser_find',
  title: 'Find in the page snapshot',
  category: 'Inspection',
  toolSet: 'essentials',
  access: 'read',
  description: 'Search the whole page for literal text and return compact matching snippets and element refs. rootSelector limits it to one component.'
})
