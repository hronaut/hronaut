import { defineTool } from '../tool-definition.js'

export const browserScroll = defineTool({
  name: 'browser_scroll',
  title: 'Scroll the page',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Scroll the page or a specific scrollable element.'
})
