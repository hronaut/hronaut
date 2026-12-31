import { defineTool } from '../tool-definition.js'

export const browserType = defineTool({
  name: 'browser_type',
  title: 'Type into the page',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Type into a field and optionally submit its form.'
})
