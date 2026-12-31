import { defineTool } from '../tool-definition.js'

export const walletPageRequests = defineTool({
  name: 'wallet_page_requests',
  title: 'Read wallet requests made by the page',
  category: 'Wallet',
  toolSet: 'essentials',
  access: 'read',
  openWorld: false,
  description: 'With the walletSessionId from wallet_list, read what the page itself asked the wallet for in this tab: requests (connect, sign, send) '
    + 'with status and result hashes; suggestedAssets from wallet_watchAsset; failedCalls with method and error; and callBatches, the '
    + 'wallet_sendCalls batches with each call\'s state and transaction hash. Use it to learn why a wallet button did nothing, where a batch '
    + 'stopped, why a simulation reverted (simulationRevert), and whether a person approved. Read-only. Addresses stay hidden until account '
    + 'permission is active.'
})
