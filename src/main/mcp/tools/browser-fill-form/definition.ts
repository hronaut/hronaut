import { defineTool } from '../tool-definition.js'

export const browserFillForm = defineTool({
  name: 'browser_fill_form',
  title: 'Fill a form',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Fill several form fields in one tool call.'
})
