import { defineTool } from '../tool-definition.js'

export const walletRequestStatus = defineTool({
  name: 'wallet_request_status',
  title: 'Read wallet request status',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'read',
  openWorld: false,
  description: 'Using the walletSessionId from wallet_list, read the sanitized status of a request created by this exact wallet session, workspace, tab, '
    + 'and current top-level page. Wallet addresses stay hidden until account permission is active.'
})
