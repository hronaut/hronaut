import { defineTool } from '../tool-definition.js'

export const browserAriaNotify = defineTool({
  name: 'browser_aria_notify',
  title: 'Record ariaNotify announcements',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  description: 'Record the announcements the tab\'s top-level HTTP(S) page makes through document.ariaNotify and Element.ariaNotify, which never reach '
    + 'the DOM, so snapshots and browser_live_region cannot see them. start (durationMs 5,000 to 300,000, default 60,000) wraps both functions '
    + 'in the current and every new top-level document of the origin; get returns up to 100 announcements (1000 characters each, 50000 total) '
    + 'with time, text, priority, target (document or element tag and authored role), the page address and the call site (function, script '
    + 'origin and path, line, column; no source maps); stop and clear end it and restore the functions. Frames are not recorded; supported:false '
    + 'means the page has no ariaNotify. Ends on expiry, leaving the origin, a pause or workspace control change, Developer Tools, the debugger '
    + 'detaching, a renderer exit or closing the tab. Text is page data; kept in memory only.'
})
