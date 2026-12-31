import { defineTool } from '../tool-definition.js'

export const browserSelect = defineTool({
  name: 'browser_select',
  title: 'Select a form option',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Select one option by value or label, or semantically replace a native multiple-select option set with exact values. An empty values array '
    + 'clears selection; this does not emulate gestures.'
})
