import { defineTool } from '../tool-definition.js'

export const browserZoom = defineTool({
  name: 'browser_zoom',
  title: 'Read or change page zoom',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  actionWithoutName: () => 'get',
  description: 'Read or change page zoom from 25% to 500% without resizing the browser chrome. Without an action it only reads the tab\'s zoom; in, out, '
    + 'reset and set change it, as the person\'s zoom does, for the site\'s tabs in the workspace unless the tab\'s zoom is isolated. reset also '
    + 'shows a page the person pinched at its normal scale again, except in an emulated phone viewport, which keeps its own scale.'
})
