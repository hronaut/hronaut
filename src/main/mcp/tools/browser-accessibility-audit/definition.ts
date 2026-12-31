import { defineTool } from '../tool-definition.js'

export const browserAccessibilityAudit = defineTool({
  name: 'browser_accessibility_audit',
  title: 'Run an accessibility audit',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Audit a page or element with local axe-core rules, save a volatile tab baseline, and compare stable rule-and-target fingerprints after a '
    + 'fix.'
})
