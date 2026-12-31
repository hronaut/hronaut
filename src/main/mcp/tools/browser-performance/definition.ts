import { defineTool } from '../tool-definition.js'

export const browserPerformance = defineTool({
  name: 'browser_performance',
  title: 'Measure page performance',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  description: 'Measure local Core Web Vitals plus navigation, resources, long tasks, Long Animation Frame scripts, an LCP image\'s load priority problem, '
    + 'and the custom tracks the page adds with performance.measure. Waits until the page is quiet, at most 0.8 s; settleMs sets another wait. '
    + 'set-baseline saves a per-tab baseline that later measurements are compared with, noting a different URL or environment.'
})
