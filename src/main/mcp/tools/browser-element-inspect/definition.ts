import { defineTool } from '../tool-definition.js'

export const browserElementInspect = defineTool({
  name: 'browser_element_inspect',
  title: 'Inspect a page element',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Inspect one element by snapshot ref or CSS selector: computed box model, layout, typography, contrast, accessibility properties and :focus '
    + 'state, never form values. Top-level selectors do not pierce frames or shadow roots. Optional parts, most of them only for one unique '
    + 'rendered element picked by selector in an active tab: cssProperties lists the CSS declarations of 1–8 properties with source locations, '
    + 'which one wins and why the others lose. includeFonts lists up to 20 rendered fonts of a leaf element. includeScroll adds the element\'s '
    + 'scroll offsets and sizes. includeValidity gives a native field\'s validity booleans. includePasswordOccupancy tells whether a password input '
    + 'is empty, never its value or length. expectedValue (≤4,096 UTF-16 code units) compares a text input or textarea with that exact string and '
    + 'returns only match, mismatch or unavailable. includeSizingInputs gives flex-basis/grow/shrink, min/max width/height and align-self; no '
    + 'parent collection or flex participation, applicability, cause, resolved base size or cascade winner claim. Optional includeFlexContainer '
    + 'adds those inputs plus the immediate parent flex container: display, direction, wrap, gaps, writing mode and content size, or the reason it '
    + 'is unavailable. No siblings, ancestors beyond the parent or causal claim. Validity, occupancy, sizing and expectedValue cannot combine with '
    + 'each other, a ref, cssProperties or fonts.'
})
