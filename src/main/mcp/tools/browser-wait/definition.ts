import { defineTool } from '../tool-definition.js'

export const browserWait = defineTool({
  name: 'browser_wait',
  title: 'Wait for page state',
  category: 'Navigation',
  toolSet: 'essentials',
  access: 'read',
  description: 'Wait for navigation, a matching page URL, visible or disappearing page text, or an element to become attached, detached, visible, or '
    + 'hidden.'
})
