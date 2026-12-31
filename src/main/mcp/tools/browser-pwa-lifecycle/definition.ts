import { defineTool } from '../tool-definition.js'

export const browserPwaLifecycle = defineTool({
  name: 'browser_pwa_lifecycle',
  title: 'Observe service-worker lifecycle',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  actionWithoutName: () => 'get',
  description: 'Start, get, stop or clear an observation of service-worker lifecycle changes for a top-level HTTP(S) page; it changes no worker, cache or '
    + 'permission. Registrations belong to the origin and workspace, not only the tab. Discovery polls once per second, so short transitions can '
    + 'be missed and history is never complete. At most 100 events, 20 registrations, 100 workers and two minutes; five captures are kept in '
    + 'memory. Navigation, closing the tab or lost authority ends it and keeps what was read. Use captureId with another live tab of the '
    + 'workspace to read a closed tab\'s capture.'
})
