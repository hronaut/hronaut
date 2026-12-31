import { defineTool } from '../tool-definition.js'

export const walletRequest = defineTool({
  name: 'wallet_request',
  title: 'Request a wallet action',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'wallet',
  destructive: true,
  description: 'Using the walletSessionId from wallet_list, request transaction signing, sign-and-send, or message signing through Hronaut policy and '
    + 'trusted human approval. This tool cannot approve its own request.'
})
