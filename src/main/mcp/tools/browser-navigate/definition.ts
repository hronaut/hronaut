import { defineTool } from '../tool-definition.js'

export const browserNavigate = defineTool({
  name: 'browser_navigate',
  title: 'Navigate the browser',
  category: 'Navigation',
  toolSet: 'essentials',
  access: 'navigate',
  destructive: true,
  description: 'Navigate to a URL or search phrase; an empty workspace gets a tab for it. Returns only the loaded tab (address, title, load state, page '
    + 'problem) and, unless read is none, a snapshot of the page as browser_snapshot captures it; browser_tabs lists the workspace.'
})
