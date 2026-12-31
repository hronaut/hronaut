import { defineTool } from '../tool-definition.js'

export const browserMemory = defineTool({
  name: 'browser_memory',
  title: 'Inspect page memory',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  description: 'Compare JavaScript heap and DOM counters against a per-tab baseline, or sample the functions retaining live allocations. '
    + 'take-heap-snapshot (pauses the page; at most 384 MiB) keeps per-class counts and self sizes, detached DOM nodes and documents still held, '
    + 'and native contexts; compare-heap-snapshots diffs two kept snapshots (default the two latest) to find what grows; list-heap-snapshots and '
    + 'clear-heap-snapshots manage the last four per tab. Never object values, strings, source or page content.'
})
