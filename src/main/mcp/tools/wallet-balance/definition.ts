import { defineTool } from '../tool-definition.js'

export const walletBalance = defineTool({
  name: 'wallet_balance',
  title: 'Read a wallet balance',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'wallet',
  description: 'Read the native balance of one attached wallet using the walletSessionId from wallet_list, or with token one ERC-20 (EVM), SPL mint '
    + '(Solana) or TRC-20 (TRON) token balance with its decimals and symbol, and with spender on EVM or TRON the allowance that spender may '
    + 'still use, requesting human account-disclosure permission when needed.'
})
