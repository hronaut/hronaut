import { defineTool } from '../tool-definition.js'

export const browserCssStatePreview = defineTool({
  name: 'browser_css_state_preview',
  title: 'Preview a forced CSS state',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  description: 'Force CSS states (:hover, :active, :focus, :focus-visible, :focus-within, :target; :buffering and :stalled on audio or video where '
    + 'Chromium supports them, not in 156) on exactly one top-level light-DOM element (not html, head or body) for 1 to 60 seconds (default 30), '
    + 'to inspect or capture its styling without moving the pointer. set needs selector and states; get reports it; clear removes it. One '
    + 'preview per tab; a new set replaces it. It also ends on navigation, removal of the element, a pause or control change, Developer Tools or '
    + 'the person\'s reset. No events are sent and the DOM does not change, so it shows styling, not behavior. Screenshots, element inspection '
    + 'and visual comparison taken meanwhile include cssStatePreview. CSS provenance and code coverage are unavailable while it is active.'
})
