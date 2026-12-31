import { defineTool } from '../tool-definition.js'

export const browserSiteData = defineTool({
  name: 'browser_site_data',
  title: 'Manage website data',
  category: 'Session',
  toolSet: 'complete',
  access: 'site-data',
  actionAccess: { inspect: 'read' },
  destructive: true,
  description: 'Inspect or clear selected cookies, storage, cache, or history for one explicit website origin inside the selected workspace. '
    + 'load-state signs in with a file saved by Playwright storageState: it loads the cookies and local storage the origin has in it.'
})
