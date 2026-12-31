import { defineTool } from '../tool-definition.js'

export const walletPrepareTransaction = defineTool({
  name: 'wallet_prepare_transaction',
  title: 'Prepare a wallet transaction',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'wallet',
  description: 'Using the walletSessionId from wallet_list, normalize, decode, estimate fees, and simulate a chain-specific unsigned transaction without '
    + 'signing or broadcasting it. When an EVM simulation reverts, simulation.revert gives the contract reason.'
})
