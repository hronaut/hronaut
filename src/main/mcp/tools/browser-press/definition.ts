import { defineTool } from '../tool-definition.js'

export const browserPress = defineTool({
  name: 'browser_press',
  title: 'Press a keyboard key',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Send a keyboard key or modifier combination to the active page. Paste keys are refused. On Windows and Linux, Shift+F10 needs a page '
    + 'locked in the trusted UI.'
})
