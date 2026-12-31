import { defineTool } from '../tool-definition.js'

export const browserSelectTab = defineTool({
  name: 'browser_select_tab',
  title: 'Select a browser tab',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  idempotent: true,
  description: 'Select the active tab in the agent workspace without taking the view: Follow agents may show it once you work in it, unless the person is '
    + 'busy; browser_show makes it visible.'
})
