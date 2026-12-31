import { defineTool } from '../tool-definition.js'

export const browserPageLifecycle = defineTool({
  name: 'browser_page_lifecycle',
  title: 'Freeze or resume one live page',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  description: 'Inspect, freeze, or explicitly resume the main document in one live tab without selecting, sleeping, or reloading it. A freeze is a QA '
    + 'hold, not a security boundary or complete browser snapshot.'
})
