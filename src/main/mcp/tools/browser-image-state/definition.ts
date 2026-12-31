import { defineTool } from '../tool-definition.js'

export const browserImageState = defineTool({
  name: 'browser_image_state',
  title: 'Inspect sampled native image state',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Read a unique top-level light-DOM image\'s complete, naturalWidth, naturalHeight and hasSelectedSource by selector (no refs) in an '
    + 'already active tab; hidden images are allowed. No source URLs, alt text or bytes, and nothing is decoded, scrolled, focused or woken. '
    + 'complete is also true for broken and source-less images; the sizes are density-corrected CSS pixels. Limits: 1000 selector characters, '
    + '5000 elements, five seconds. The state is of the moment it was read, not proof of what is drawn or stays.'
})
