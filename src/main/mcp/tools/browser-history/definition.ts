import { defineTool } from '../tool-definition.js'

export const browserHistory = defineTool({
  name: 'browser_history',
  title: 'Control page history',
  category: 'Navigation',
  toolSet: 'essentials',
  access: 'navigate',
  destructive: true,
  description: 'Go back, forward, reload normally or without cache, or stop loading. Returns the tab and, unless read is none, a snapshot of its page, as '
    + 'browser_navigate does.'
})
