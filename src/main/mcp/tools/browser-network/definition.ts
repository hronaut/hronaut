import { defineTool } from '../tool-definition.js'

export const browserNetwork = defineTool({
  name: 'browser_network',
  title: 'Inspect or clear network requests',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'network',
  actionAccess: { list: 'read' },
  actionWithoutName: input => input.clear === true ? 'clear' : 'list',
  destructive: true,
  description: 'Read, search, property-filter, sort, limit, or clear bounded network request metadata, including duration, TTFB, and the exact browser, '
    + 'prefetch, disk-cache, or service-worker response source, from a tab.'
})
