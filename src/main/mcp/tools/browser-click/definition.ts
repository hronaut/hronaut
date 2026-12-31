import { defineTool } from '../tool-definition.js'

export const browserClick = defineTool({
  name: 'browser_click',
  title: 'Click a page element',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Click or double-click an element by snapshot ref or CSS selector, or click viewport coordinates on a canvas or another visual-only surface. '
    + 'The default is an exact-element click; set native=true only when a control needs trusted pointer events. Native clicks are rejected on '
    + 'covered targets. After a partial failure read the page; do not repeat the click blindly. With an active audit run, postcondition reads the '
    + 'result back without clicking again. tabsOpenedDuringClick lists tabs that opened while the click ran, not later popups. waitForRequestsMs '
    + 'waits for the requests that start after the click and returns them. reportChanges returns what changed on the page, instead of another snapshot.'
})
