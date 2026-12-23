import { utilityProcess, type MessagePortMain } from 'electron'
import signerPath from './signer/signer.process?modulePath'
import type { WalletSignerProcess } from './signer-client.js'

/** Starts the wallet signer's process. It has no output: what a library prints there never reaches Hronaut's logs. */
export function launchWalletSigner(): WalletSignerProcess {
  const child = utilityProcess.fork(signerPath, [], { serviceName: 'Hronaut Wallet Signer', stdio: 'ignore' })
  return {
    postMessage: (message, secretPort) => child.postMessage(message, secretPort ? [secretPort as MessagePortMain] : []),
    onMessage: (listener) => { child.on('message', listener) },
    onExit: (listener) => { child.once('exit', () => listener()) },
    kill: () => { child.kill() }
  }
}
