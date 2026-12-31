import { defineTool } from '../tool-definition.js'

export const browserDomMutationSource = defineTool({
  name: 'browser_dom_mutation_source',
  title: 'Capture the code behind a DOM change',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  description: 'Capture the JavaScript stack behind the next change to one element. arm takes a selector for exactly one top-level light-DOM element (not '
    + 'html, head or body), a kind (attribute-modified, subtree-modified for children added or removed below it, or node-removed) and durationMs '
    + '1,000 to 120,000 (default 30,000); get reports it; cancel ends it. A DOM breakpoint pauses the page for a moment, keeps the first change '
    + 'and is removed. The result has up to 20 frames, synchronous then asynchronous, with function names, script addresses without query and '
    + '1-based positions; never locals, source, page text, markup or values. One capture per tab; arming again replaces it, and a finished one '
    + 'stays readable until then. Navigation, removal of the element, a change of control or human input, Developer Tools or a renderer exit '
    + 'ends it as invalidated. While armed the tab stays awake and debugger statements also pause briefly. It excludes code coverage, CSS state '
    + 'previews, logpoints, CSS provenance and Developer Tools.'
})
