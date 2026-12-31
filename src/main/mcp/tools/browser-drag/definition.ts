import { defineTool } from '../tool-definition.js'

export const browserDrag = defineTool({
  name: 'browser_drag',
  title: 'Drag on the page',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Drag an element onto another element, or drag between viewport coordinates for canvas and other visual-only surfaces. No key events are '
    + 'sent.'
})
