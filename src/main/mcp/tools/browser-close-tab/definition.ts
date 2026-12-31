import { defineTool } from '../tool-definition.js'

export const browserCloseTab = defineTool({
  name: 'browser_close_tab',
  title: 'Close a browser tab',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  destructive: true,
  description: 'Close a tab and keep the browser session alive.'
})
