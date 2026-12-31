import { defineTool } from '../tool-definition.js'

export const browserTaskRuns = defineTool({
  name: 'browser_task_runs',
  title: 'Manage task-run contracts',
  category: 'Session',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { get: 'read', list: 'read', metrics: 'read', 'list-saved': 'read', preview: 'read' },
  destructive: true,
  openWorld: false,
  description: 'Save, preview, start, heartbeat, inspect, complete, or report review metrics for a browser-workflow contract. Reusable definitions keep '
    + 'runtime inputs apart from the exact tab, origin and workspace they are bound to. Previews show the declared capabilities, evidence, human '
    + 'gates and read-only retry limits, not input values. Heartbeat and completion check the context again; a stale one blocks blind retry. '
    + 'Success comes from current-page or retained-audit checks, never from what the caller says. Stores no input value, page text, URL or '
    + 'credential. Not the MCP Tasks extension.'
})
