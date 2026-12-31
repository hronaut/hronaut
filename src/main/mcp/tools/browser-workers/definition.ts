import { defineTool } from '../tool-definition.js'

export const browserWorkers = defineTool({
  name: 'browser_workers',
  title: 'Evaluate JavaScript in a page worker',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'interact',
  actionAccess: { list: 'read' },
  destructive: true,
  description: 'List the tab\'s own dedicated workers, or evaluate JavaScript in one of them. list returns handles for at most 16 workers that the '
    + 'top-level HTTP(S) document created from scripts of its own origin; workers of frames, blob: or data: workers and any over the limit are '
    + 'only counted, and shared, service and nested ones are not reported. evaluate takes a handle from the latest list and a script, awaits a '
    + 'returned promise up to timeoutMs (default 30000) and returns its JSON value, cut past 100,000 characters. A new list, navigation, control '
    + 'change, Developer Tools or the worker\'s end retires handles. A script still running at its deadline is stopped and reports '
    + 'OUTCOME_UNKNOWN.'
})
