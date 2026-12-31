import { defineTool } from '../tool-definition.js'

export const browserLiveRegion = defineTool({
  name: 'browser_live_region',
  title: 'Record one live region',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  description: 'Record the text of one status, loading or result region at each DOM change, so that updates gone before the next snapshot stay readable. '
    + 'start takes a CSS selector matching exactly one top-level light-DOM element (not html/body, form fields, editable content or frames); '
    + 'get, stop and clear manage the recording. Returns the initial text, up to 100 changes of 1000 characters each (50000 in all), callback '
    + 'counts, the authored role and aria-live/atomic/relevant/busy, and a stop reason. It stops after five minutes, on removal of the element, '
    + 'a full navigation, a pause or a control change. The text can be private and is not persisted. These are DOM observations, not what a '
    + 'screen reader announces.'
})
