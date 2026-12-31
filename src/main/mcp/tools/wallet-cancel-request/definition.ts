import { defineTool } from '../tool-definition.js'

export const walletCancelRequest = defineTool({
  name: 'wallet_cancel_request',
  title: 'Cancel a wallet request',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'wallet',
  destructive: true,
  openWorld: false,
  description: 'Using the walletSessionId from wallet_list, cancel a pending request created by this exact wallet session, workspace, tab, and current '
    + 'top-level page.'
})
