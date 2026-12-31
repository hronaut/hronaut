import { defineTool } from '../tool-definition.js'

export const browserCpuProfile = defineTool({
  name: 'browser_cpu_profile',
  title: 'Record a CPU profile',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  description: 'Record bounded JavaScript CPU samples in one workspace tab and report the hottest functions by direct self time without returning source '
    + 'code, arguments, or page content.'
})
