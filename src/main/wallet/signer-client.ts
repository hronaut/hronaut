import type { WalletDescriptor } from '../../shared/wallet.js'
import { LocalizedError } from '../localized-error.js'
import type { WalletSafeStorage } from './key-provider.js'
import type { WalletSignerHostOperations, WalletSignerOperations, WalletVaultLocation } from './signer-protocol.js'
import { connectWalletSignerRpc, type RemoteFailure, type WalletSignerPort, type WalletSignerRpc } from './signer-rpc.js'

export interface WalletSignerProcess extends WalletSignerPort {
  onExit(listener: () => void): void
  kill(): void
}

interface WalletSignerClientOptions {
  path: string
  mode: WalletVaultLocation['mode']
  /** The wallets the vault's file lists, shown while it is locked and authenticated once it is unlocked. */
  wallets: readonly WalletDescriptor[]
  safeStorage: WalletSafeStorage
  start(): WalletSignerProcess
  /** The process ended on its own while the vault was unlocked, so its keys are gone. */
  onStopped(): void
}

/**
 * Main's side of the wallet signer: it starts the process when the vault is first opened, passes it what to do and
 * keeps the wallets' public descriptors. Main never holds a wallet's stored secret.
 */
export class WalletSignerClient {
  private process: WalletSignerProcess | undefined
  private rpc: WalletSignerRpc<WalletSignerOperations> | undefined
  private wallets: Map<string, WalletDescriptor>
  private unlocked = false
  private lockGeneration = 0
  private updates: Promise<unknown> = Promise.resolve()

  constructor(private readonly options: WalletSignerClientOptions) {
    this.wallets = new Map(options.wallets.map((wallet) => [wallet.id, wallet]))
  }

  list(): WalletDescriptor[] {
    return [...this.wallets.values()].map((wallet) => structuredClone(wallet))
  }

  isLocked(): boolean {
    return !this.unlocked
  }

  initialize(authority: Uint8Array, passphrase?: Uint8Array): Promise<void> {
    return this.unlocking(async (rpc) => {
      await rpc.call('initialize', { ...this.location(passphrase), authority })
      this.wallets.clear()
    })
  }

  unlock(passphrase?: Uint8Array): Promise<void> {
    return this.unlocking(async (rpc) => {
      const wallets = await rpc.call('unlock', this.location(passphrase))
      this.wallets = new Map(wallets.map((wallet) => [wallet.id, wallet]))
    })
  }

  lock(): void {
    this.lockGeneration += 1
    this.unlocked = false
    // A process that stopped meanwhile holds no key to lock.
    this.rpc?.call('lock', null).catch(() => undefined)
  }

  /** Locks the vault and ends the process. */
  dispose(): void {
    this.lock()
    const ended = this.process
    this.disconnect()
    ended?.kill()
  }

  async generate(draft: Omit<WalletDescriptor, 'publicAddress'>): Promise<{ wallet: WalletDescriptor; recoveryMaterial: string }> {
    const generated = await this.opened().call('generate', draft)
    this.remember(generated.wallet)
    return generated
  }

  prepareImport(input: Parameters<WalletSignerOperations['prepareImport']>[0]): Promise<{ publicAddress: string }> {
    return this.opened().call('prepareImport', input)
  }

  async addImport(token: string, wallet: WalletDescriptor): Promise<WalletDescriptor> {
    return this.remember(await this.opened().call('addImport', { token, wallet }))
  }

  discardImport(token: string): void {
    this.rpc?.call('discardImport', token).catch(() => undefined)
  }

  /** Each update starts from what the one before it left. */
  updateDescriptor(walletId: string, update: (wallet: WalletDescriptor) => WalletDescriptor): Promise<WalletDescriptor> {
    const updated = this.updates.then(async () => {
      const current = this.wallets.get(walletId)
      if (!current) throw new Error('Wallet not found')
      return this.remember(await this.opened().call('replaceDescriptor', update(structuredClone(current))))
    })
    this.updates = updated.catch(() => undefined)
    return updated
  }

  async remove(walletId: string): Promise<boolean> {
    const removed = await this.opened().call('remove', walletId)
    this.wallets.delete(walletId)
    return removed
  }

  readAuthorityState(): Promise<Uint8Array> {
    return this.opened().call('readAuthority', null)
  }

  replaceEncryptedAuthorityState(next: Uint8Array): Promise<void> {
    return this.opened().call('replaceAuthority', next)
  }

  signMessage(input: Parameters<WalletSignerOperations['signMessage']>[0]): Promise<string> {
    return this.opened().call('signMessage', input)
  }

  signTransaction(input: Parameters<WalletSignerOperations['signTransaction']>[0]): Promise<string> {
    return this.opened().call('signTransaction', input)
  }

  private location(passphrase?: Uint8Array): WalletVaultLocation {
    return { path: this.options.path, mode: this.options.mode, ...(passphrase ? { passphrase } : {}) }
  }

  private remember(wallet: WalletDescriptor): WalletDescriptor {
    this.wallets.set(wallet.id, wallet)
    return structuredClone(wallet)
  }

  private opened(): WalletSignerRpc<WalletSignerOperations> {
    if (!this.rpc || !this.unlocked) throw new LocalizedError('appErrors.wallet.vaultLocked')
    return this.rpc
  }

  /** A lock asked for before the answer arrives wins over it. */
  private async unlocking(open: (rpc: WalletSignerRpc<WalletSignerOperations>) => Promise<void>): Promise<void> {
    const generation = this.lockGeneration
    await open(this.rpc ?? this.connect())
    if (generation !== this.lockGeneration) throw new Error('Wallet vault unlock was cancelled')
    this.unlocked = true
  }

  private connect(): WalletSignerRpc<WalletSignerOperations> {
    const { safeStorage } = this.options
    const started = this.options.start()
    const rpc = connectWalletSignerRpc<WalletSignerOperations, WalletSignerHostOperations>(started, {
      encryptString: (plainText) => safeStorage.encryptStringAsync(plainText),
      decryptString: (encrypted) => safeStorage.decryptStringAsync(Buffer.from(encrypted))
    }, ({ message, key, parameters }: RemoteFailure) => (
      key ? new LocalizedError(key, parameters, { message }) : new Error(message)
    ))
    this.process = started
    this.rpc = rpc
    started.onExit(() => {
      if (this.process !== started) return
      const wasUnlocked = this.unlocked
      this.disconnect()
      if (wasUnlocked) this.options.onStopped()
    })
    return rpc
  }

  private disconnect(): void {
    this.rpc?.close(new LocalizedError('appErrors.wallet.vaultLocked'))
    this.unlocked = false
    this.process = undefined
    this.rpc = undefined
  }
}
