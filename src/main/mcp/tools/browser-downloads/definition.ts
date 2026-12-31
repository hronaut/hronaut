import { defineTool } from '../tool-definition.js'

export const browserDownloads = defineTool({
  name: 'browser_downloads',
  title: 'Manage downloads',
  category: 'Inspection',
  toolSet: 'essentials',
  access: 'external-request',
  actionAccess: { list: 'read' },
  actionWithoutName: () => 'list',
  destructive: true,
  description: 'List, pause, resume, cancel, retry, or clear downloads created by the selected agent workspace. retry downloads an entry with canRetry '
    + '(cancelled or failed) again from its address as a new download in the workspace, which a later list shows; the old entry stays.'
})
