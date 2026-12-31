import { defineTool } from '../tool-definition.js'

export const browserEvaluate = defineTool({
  name: 'browser_evaluate',
  title: 'Evaluate JavaScript',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'interact',
  destructive: true,
  description: 'Evaluate JavaScript and return a JSON-safe result. Waits up to timeoutMs (default 30000) for a returned promise; a script still running '
    + 'then reports OUTCOME_UNKNOWN and may keep running in the page.'
})
