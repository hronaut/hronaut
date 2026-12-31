import { defineTool } from '../tool-definition.js'

export const browserDesignOverview = defineTool({
  name: 'browser_design_overview',
  title: 'Inspect the page design',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Summarize bounded computed colors, typography, media queries, and likely text-contrast issues without returning page text or CSS source.'
})
