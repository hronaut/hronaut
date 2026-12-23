import type { WalletSignerHostOperations, WalletSignerOperations } from '../../src/main/wallet/signer-protocol.js'
import type { WalletSignerProcess } from '../../src/main/wallet/signer-client.js'
import { connectWalletSignerRpc, type WalletSecretPort, type WalletSignerPort, type WalletSignerRpc } from '../../src/main/wallet/signer-rpc.js'
import type { signWalletTransaction } from '../../src/main/wallet/signer/accounts.js'
import { createWalletSigner } from '../../src/main/wallet/signer/wallet-signer.js'

export interface InProcessSigner extends WalletSignerProcess {
  /** Ends the signer as a crash does: main hears of it and nothing answers anymore. */
  crash(): void
  killed: boolean
}

/** Two ends of a channel that clones each message as it is sent and delivers it later, as processes do. */
function channel(): [WalletSignerPort, WalletSignerPort, () => void] {
  const listeners: Array<(message: unknown, secretPort?: WalletSecretPort) => void> = []
  let open = true
  const end = (own: number): WalletSignerPort => ({
    postMessage: (message, secretPort) => {
      const received = structuredClone(message)
      queueMicrotask(() => { if (open) listeners[1 - own]?.(received, secretPort) })
    },
    onMessage: (listener) => { listeners[own] = listener }
  })
  return [end(0), end(1), () => { open = false }]
}

/** The signer without its process: the same protocol, vault and signing as `signer.process.ts`, in the test's own. */
export function startInProcessSigner(signTransaction?: typeof signWalletTransaction): InProcessSigner {
  const [mainEnd, signerEnd, close] = channel()
  const main: WalletSignerRpc<WalletSignerHostOperations> = connectWalletSignerRpc<WalletSignerHostOperations, WalletSignerOperations>(
    signerEnd,
    createWalletSigner({
      safeStorage: {
        encryptStringAsync: async (plainText) => Buffer.from(await main.call('encryptString', plainText)),
        decryptStringAsync: (encrypted) => main.call('decryptString', encrypted)
      },
      ...(signTransaction ? { signTransaction } : {})
    }),
    (failure) => new Error(failure.message)
  )
  let exited = (): void => undefined
  const signer: InProcessSigner = {
    ...mainEnd,
    killed: false,
    onExit: (listener) => { exited = listener },
    kill: () => {
      signer.killed = true
      close()
    },
    crash: () => {
      close()
      exited()
    }
  }
  return signer
}
