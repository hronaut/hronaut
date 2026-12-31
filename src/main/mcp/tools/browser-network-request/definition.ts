import { defineTool } from '../tool-definition.js'

export const browserNetworkRequest = defineTool({
  name: 'browser_network_request',
  title: 'Inspect a network request',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Inspect one HTTP, WebSocket, or EventSource request with bounded bodies or messages, redacted secrets, response source, service-worker and '
    + 'Cache Storage provenance, initiator frames, redirect and Chromium-reported request relationships, browser timing, and parsed Server-Timing '
    + 'metrics; for HTTP(S), optionally return a sanitized cURL, PowerShell or fetch reproduction that must be reviewed before sharing or running. '
    + 'Headers every browser sends, such as sec-ch-ua and user-agent, are left out and named in omittedHeaders unless includeAllHeaders is true.'
})
