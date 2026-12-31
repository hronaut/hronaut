import { defineTool } from '../tool-definition.js'

export const browserQualityAudit = defineTool({
  name: 'browser_quality_audit',
  title: 'Run a page quality audit',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Run one bounded local audit across accessibility, observed Web Vitals, metadata and SEO, transport security, PWA readiness, retained '
    + 'Chromium issues, and agent readiness (WebMCP, llms.txt, ARD manifest, accessibility rules agents rely on) without inventing a synthetic '
    + 'score.'
})
