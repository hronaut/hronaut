import { defineTool } from '../tool-definition.js'

export const browserIssues = defineTool({
  name: 'browser_issues',
  title: 'Manage Chromium issues',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { list: 'read' },
  destructive: true,
  description: 'List or clear bounded Chromium Issues such as CORS, CSP, mixed-content, cookie, deprecation, quirks-mode, and stylesheet problems, plus '
    + 'observed HTTP Basic authentication challenges (origin and request kind only; when Hronaut asks the person to sign in, they answer in its '
    + 'own dialog, and agents never see what they type and cannot answer it).'
})
