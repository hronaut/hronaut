import { defineTool } from '../tool-definition.js'

export const browserNetworkHar = defineTool({
  name: 'browser_network_har',
  title: 'Create a network HAR',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'network',
  description: 'Return or save a property-filtered, bounded, sanitized HAR 1.2 network log with bodies omitted by default; saved files use collision-safe '
    + 'names in Downloads.'
})
