import { defineTool } from '../tool-definition.js'

export const browserNetworkSearch = defineTool({
  name: 'browser_network_search',
  title: 'Search network activity',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Search bounded sanitized URLs, headers, payloads, responses, retained WebSocket text, and server-sent events across recent requests; '
    + 'returns request IDs and short matching snippets for follow-up inspection.'
})
