import type { WalletSecretPort } from '../signer-rpc.js'

/** Reads the one secret the main window sends over a port, which the caller overwrites once it is used. */
export function receiveSecret(port: WalletSecretPort): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    port.on('message', ({ data }) => {
      if (data instanceof Uint8Array) resolve(Buffer.from(data.buffer, data.byteOffset, data.byteLength))
      else reject(new Error('Wallet secret must be bytes'))
    })
    port.on('close', () => reject(new Error('The window closed before it sent the wallet secret')))
    port.start()
  }).finally(() => port.close())
}
