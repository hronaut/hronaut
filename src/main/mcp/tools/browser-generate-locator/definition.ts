import { defineTool } from '../tool-definition.js'

export const browserGenerateLocator = defineTool({
  name: 'browser_generate_locator',
  title: 'Generate a Playwright locator',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Generate a unique Playwright locator for one snapshot ref or CSS selector, preferring semantic and explicit test contracts without '
    + 'returning page source or form values.'
})
