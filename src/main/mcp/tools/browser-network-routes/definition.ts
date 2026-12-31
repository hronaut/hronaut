import { defineTool } from '../tool-definition.js'

export const browserNetworkRoutes = defineTool({
  name: 'browser_network_routes',
  title: 'Manage network routes',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'network',
  actionAccess: { list: 'read', held: 'read' },
  destructive: true,
  description: 'List, add, prioritize, set-enabled, remove, or clear temporary per-tab request mocks, failures, and individual network throttles. A '
    + 'mock\'s response.allowOrigin lets a page of another origin read it (CORS). set-enabled takes routeId and enabled and keeps the route\'s '
    + 'settings and order; traffic of a disabled route goes to the next rule or its normal destination. When Hronaut cannot confirm a change, '
    + 'only clear is accepted. clear keeps tab-wide network emulation. A mock with holdUntilReleased keeps one same-origin GET fetch or '
    + 'XMLHttpRequest of the top frame pending, to check loading states (up to holdSeconds, default 30, at most 120; at most 4 per tab); held '
    + 'lists them, release answers one with its mock, cancel fails it. A hold that ends otherwise fails its request; navigation, clear, closing '
    + 'the tab and Developer Tools end holds.'
})
