import { defineTool } from '../tool-definition.js'

export const walletList = defineTool({
  name: 'wallet_list',
  title: 'List attached wallets',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'wallet',
  openWorld: false,
  description: 'Required first wallet step: open a short-lived wallet agent session and list non-secret wallet descriptors attached to this workspace. '
    + 'Addresses remain hidden until this session is granted account access. Pass the returned walletSessionId to every other wallet tool.'
})
