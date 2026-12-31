import { defineTool } from '../tool-definition.js'

export const browserEvaluateFile = defineTool({
  name: 'browser_evaluate_file',
  title: 'Evaluate an explicitly authorized Linux source file',
  category: 'Interaction',
  toolSet: 'complete',
  access: 'interact',
  destructive: true,
  description: 'Execute one exact authorized UTF-8 file (at most 64 KiB) in the bound HTTP(S) document; Linux only. Requires a separate capability grant '
    + 'that binds source path, raw SHA-256, workspace, tab and expected origin together; full-access credentials and ordinary evaluation grants '
    + 'are insufficient. Supply matching outer workspaceId/tabId. The script can do anything page JavaScript can: the digest is identity, not '
    + 'safety, and the origin does not limit where it sends data. Never replayed.'
})
