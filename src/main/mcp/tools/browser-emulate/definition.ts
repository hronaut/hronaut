import { defineTool } from '../tool-definition.js'

export const browserEmulate = defineTool({
  name: 'browser_emulate',
  title: 'Emulate a browser environment',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  description: 'Reproduce responsive, network, cache, service-worker, Data Saver, CPU, animation-playback, CSS media, vision, locale, time-zone, '
    + 'JavaScript-disabled, location, request-header, and user-agent conditions, or show paint, layout-shift, layer, frame, and scrolling '
    + 'diagnostics in one tab. Reads distinguish unconfirmed native application from retained settings; recover:true explicitly restores the '
    + 'last committed settings without replaying a failed request.'
})
