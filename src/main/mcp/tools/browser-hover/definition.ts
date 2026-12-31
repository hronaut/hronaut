import { defineTool } from '../tool-definition.js'

export const browserHover = defineTool({
  name: 'browser_hover',
  title: 'Hover over the page',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Hover an element or viewport coordinates to reveal menus, tooltips, canvas details, or hover states.'
})
