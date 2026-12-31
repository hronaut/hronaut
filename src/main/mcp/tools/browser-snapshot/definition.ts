import { defineTool } from '../tool-definition.js'

export const browserSnapshot = defineTool({
  name: 'browser_snapshot',
  title: 'Capture a page snapshot',
  category: 'Inspection',
  toolSet: 'essentials',
  access: 'read',
  description: 'Read a compact page snapshot with stable element refs. Controls in open shadow roots and in frames, also of other sites, get refs too: '
    + 'e7.e3 is a control in the frame e7. Read other shadow text with shadowHostSelector. frameSelector reads one same-origin iframe alone, '
    + 'without refs. set-baseline and delta return only what changed; take a fresh baseline after navigation or an invalidated result. '
    + 'assess-quality tells usable content from empty shells, login walls, soft 404s and wrong origins. Live form values and recognized secrets '
    + 'in addresses are left out. A snapshot is no proof of an outcome outside the page.'
})
