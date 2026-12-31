import { defineTool } from '../tool-definition.js'

export const browserShow = defineTool({
  name: 'browser_show',
  title: 'Show Hronaut',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  idempotent: true,
  openWorld: false,
  description: 'Show the visible Hronaut window without taking keyboard or mouse focus.'
})
