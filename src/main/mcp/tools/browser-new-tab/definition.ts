import { defineTool } from '../tool-definition.js'

export const browserNewTab = defineTool({
  name: 'browser_new_tab',
  title: 'Open a new tab',
  category: 'Session',
  toolSet: 'essentials',
  access: 'navigate',
  description: 'Open a tab in your workspace without taking the view; browser_show with its tabId makes it visible. It answers while its url may still be '
    + 'loading (loadProblem says when it failed at once), so several tabs can open at once: call browser_wait with the tabId before you click, '
    + 'press keys or read the page, since a load that commits during an action rejects it.'
})
