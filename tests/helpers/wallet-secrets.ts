import type { WalletService } from '../../src/main/wallet/service.js'
import type { WalletSecretPort } from '../../src/main/wallet/signer-rpc.js'
import type { WalletCreateInput, WalletDescriptor } from '../../src/shared/wallet.js'

/** Two ends of a message channel, which keeps what is sent to an end until that end starts, as Electron's does. */
export function secretChannel(): [WalletSecretPort, WalletSecretPort] {
  const queues: unknown[][] = [[], []]
  const listeners = [0, 1].map(() => ({ message: [] as Array<(event: { data: unknown }) => void>, close: [] as Array<() => void> }))
  const started = [false, false]
  let closed = false
  const deliver = (own: number): void => {
    if (!started[own]) return
    for (const data of queues[own]!.splice(0)) for (const listener of listeners[own]!.message) listener({ data })
    if (closed) for (const listener of listeners[own]!.close.splice(0)) listener()
  }
  const end = (own: number): WalletSecretPort => ({
    postMessage: (message) => {
      if (closed) return
      queues[1 - own]!.push(structuredClone(message))
      queueMicrotask(() => deliver(1 - own))
    },
    on: (event: string, listener: never) => { listeners[own]![event as 'message' | 'close'].push(listener) },
    start: () => {
      started[own] = true
      queueMicrotask(() => deliver(own))
    },
    close: () => {
      closed = true
      queueMicrotask(() => { deliver(0); deliver(1) })
    }
  })
  return [end(0), end(1)]
}

/** The port over which the main window sends the signer what the person typed. */
export function secretPort(secret: string): WalletSecretPort {
  const [window, signer] = secretChannel()
  window.postMessage(new TextEncoder().encode(secret))
  return signer
}

/** Generates a wallet as the main window does, with the recovery phrase the signer sent it. */
export async function generateWallet(
  service: Pick<WalletService, 'generate'>, input: WalletCreateInput
): Promise<{ wallet: WalletDescriptor; recoveryMaterial: string }> {
  const [window, signer] = secretChannel()
  const phrase = new Promise<string>((resolve) => { window.on('message', ({ data }) => resolve(data as string)) })
  window.start()
  const wallet = await service.generate(input, signer)
  return { wallet, recoveryMaterial: await phrase }
}
