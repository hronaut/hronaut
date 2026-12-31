import { defineTool } from '../tool-definition.js'

export const browserReact = defineTool({
  name: 'browser_react',
  title: 'Inspect opted-in React topology',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  description: 'Enable, inspect or disable reading the component tree of ReactDOM 16.8 to 19, production or development, in one top-level tab. After '
    + 'enable, reload or navigate yourself; it never does. Returns readiness, component names, partial limits and subtree IDs that expire; no '
    + 'props, state, context, keys, source or DOM text. Names and versions are what the page claims. After disable, the hook stays until a '
    + 'reload. Needs write ownership.'
})
