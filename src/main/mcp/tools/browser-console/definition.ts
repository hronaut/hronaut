import { defineTool } from '../tool-definition.js'

export const browserConsole = defineTool({
  name: 'browser_console',
  title: 'Inspect or clear the console',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { list: 'read' },
  actionWithoutName: input => input.clear === true ? 'clear' : 'list',
  destructive: true,
  description: 'Read or clear bounded sanitized console entries with repeat counts, distinct uncaught exceptions, and structured call stacks from a tab. '
    + 'Pass the highest sequence you have read as since to get only what was logged after it.'
})
