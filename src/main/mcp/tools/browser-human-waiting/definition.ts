import { defineTool } from '../tool-definition.js'

export const browserHumanWaiting = defineTool({
  name: 'browser_human_waiting',
  title: 'Manage human waiting',
  category: 'Session',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { list: 'read' },
  openWorld: false,
  description: 'Request, list, or cancel a bounded human decision in your workspace, including when no tab is open. An approve-action review may describe '
    + 'one exact mutation or 2–4 ordered browser_click steps with declarative postconditions. Acknowledgment and resolution require the trusted '
    + 'local UI; list shows when the person answered and any note they wrote (kept until Hronaut quits). Waiting blocks consequential dispatch; '
    + 'cancellation does not clear continuity review or replay an action. Repeat the approved call with its reviewId and reviewRevision; they '
    + 'grant nothing else.'
})
