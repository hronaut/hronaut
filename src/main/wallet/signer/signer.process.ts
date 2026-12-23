import { connectWalletSignerRpc, type WalletSignerRpc } from '../signer-rpc.js'
import type { WalletSignerHostOperations, WalletSignerOperations } from '../signer-protocol.js'
import { createWalletSigner } from './wallet-signer.js'

// The wallet signer's own process, which main starts with utilityProcess (../launch-signer.ts). The vault's key, the
// wallets' secrets and the libraries that sign with them live here and nowhere else.

const main: WalletSignerRpc<WalletSignerHostOperations> = connectWalletSignerRpc<WalletSignerHostOperations, WalletSignerOperations>({
  postMessage: (message) => process.parentPort.postMessage(message),
  onMessage: (listener) => { process.parentPort.on('message', (event) => listener(event.data)) }
}, createWalletSigner({
  safeStorage: {
    encryptStringAsync: async (plainText) => Buffer.from(await main.call('encryptString', plainText)),
    decryptStringAsync: (encrypted) => main.call('decryptString', encrypted)
  }
}), (failure) => new Error(failure.message))
