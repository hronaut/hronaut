import { defineTool } from '../tool-definition.js'

export const browserLogpoint = defineTool({
  name: 'browser_logpoint',
  title: 'Record values at a source location',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'interact',
  // Records are what expressions read from the page, so reading them takes the same permission as adding them.
  actionAccess: { scripts: 'read' },
  destructive: true,
  description: 'Record an expression\'s value each time the tab\'s top-level HTTP(S) page reaches a chosen line, without editing or rebuilding the app. '
    + 'scripts lists the scripts of the document and its same-origin frames and the sources their source maps name. add sets 1 to 5 logpoints, '
    + 'replacing the tab\'s earlier ones: each takes a script url and line, or a source (or the end of its path, such as src/cart.ts) and line, '
    + 'plus an expression, and returns where Chromium set it. Each hit pauses the page for about 2 ms; an expression that could change the page '
    + 'or takes over 50 ms is refused. Strings are cut to 200 characters, objects to a five-property preview. A logpoint stops after maxHits '
    + 'hits (default 10, at most 50), hits in other frames and unreadable ones included. get returns the records and counts; remove ends them. '
    + 'They survive reloads and navigations within the origin that run the same script, and end after durationMs (default 60000, at most '
    + '300000), on leaving the origin, Developer Tools, or when a person uses or takes over the tab. Values can be private and stay in memory. '
    + 'No record does not prove a line never ran.'
})
