import { defineTool } from '../tool-definition.js'

export const browserRequestUserAttention = defineTool({
  name: 'browser_request_user_attention',
  title: 'Request user attention',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  openWorld: false,
  description: 'Alert a person to a manual browser step with a tray pulse, system notification, and a visible marker on the requested tab. Supply a '
    + 'short, secret-free notificationMessage for the system notification.'
})
