import { defineTool } from '../tool-definition.js'

export const browserComputedAccessibility = defineTool({
  name: 'browser_computed_accessibility',
  title: 'Read an element\'s computed accessibility',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Read Chromium\'s computed accessibility for one element of the top-level document, by snapshot ref or a unique CSS selector: its role, '
    + 'whether it is left out of the accessibility tree and why (such as ariaHiddenElement, inertElement or notRendered), and states such as '
    + 'expanded, selected, pressed, checked, required and readonly; states Chromium did not report are listed apart from false. Name, '
    + 'description, value and related elements are never returned. Elements with over 100,000 characters or 5,000 elements are refused. Not '
    + 'screen-reader output or a conformance verdict; it does not pierce frames or shadow roots.'
})
