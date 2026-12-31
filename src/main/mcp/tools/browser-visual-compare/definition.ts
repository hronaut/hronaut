import { defineTool } from '../tool-definition.js'

export const browserVisualCompare = defineTool({
  name: 'browser_visual_compare',
  title: 'Compare page appearance',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  description: 'Compare how a page looks now with a baseline: set-baseline, make the change, compare; returns changed-pixel counts and a diff PNG. '
    + 'Without name the baseline is the tab\'s one, of the viewport, in memory. With name it is kept on disk for the workspace, for any of its '
    + 'tabs and after a restart; list shows the saved ones and clear deletes one. fullPage (needs name) covers the whole page. clip limits a '
    + 'baseline to a rectangle in viewport CSS pixels; later comparisons need the same viewport, zoom, pixel ratio and scroll, and without name '
    + 'also the same document. The size must match, except the height of a whole page, whose change is reported.'
})
