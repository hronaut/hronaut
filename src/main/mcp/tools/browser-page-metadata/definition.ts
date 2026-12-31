import { defineTool } from '../tool-definition.js'

export const browserPageMetadata = defineTool({
  name: 'browser_page_metadata',
  title: 'Inspect page metadata',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Inspect bounded title, canonical, robots, social cards, alternates, icons, headings, and structured-data types without returning body '
    + 'content or full JSON-LD.'
})
