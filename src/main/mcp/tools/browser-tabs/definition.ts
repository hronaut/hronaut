import { defineTool } from '../tool-definition.js'

export const browserTabs = defineTool({
  name: 'browser_tabs',
  title: 'List browser tabs',
  category: 'Session',
  toolSet: 'essentials',
  access: 'read',
  description: 'List tabs and navigation state in the selected agent workspace. Optional search returns bounded compact title/address matches for live '
    + 'HTTP(S) tabs; omitted search preserves full state.'
})
