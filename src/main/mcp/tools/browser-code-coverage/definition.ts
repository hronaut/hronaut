import { defineTool } from '../tool-definition.js'

export const browserCodeCoverage = defineTool({
  name: 'browser_code_coverage',
  title: 'Record code coverage',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  description: 'Record bounded JavaScript and CSS usage in one workspace tab and report unused bytes without returning source code.'
})
