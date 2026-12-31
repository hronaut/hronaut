import { defineTool } from '../tool-definition.js'

export const browserNetworkWait = defineTool({
  name: 'browser_network_wait',
  title: 'Wait for a network request',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Wait without polling for a retained or future network request matching a URL pattern and optional method, resource type, status, or '
    + 'lifecycle phase; use a prior request ID cursor when an endpoint may repeat.'
})
