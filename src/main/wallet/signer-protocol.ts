import type { TypedDataDefinition } from 'viem'
import type { WalletChainFamily, WalletDescriptor, WalletSecretFormat } from '../../shared/wallet.js'
import type { WalletNormalizedTransaction } from './adapters/types.js'
import type { PersistedWalletKeyProtection } from './vault-file.js'

export type WalletMessageSigningInput =
  | { kind: 'message'; message: Uint8Array }
  | { kind: 'typed-data'; typedData: TypedDataDefinition }

export interface WalletVaultLocation {
  path: string
  mode: PersistedWalletKeyProtection['mode']
  passphrase?: Uint8Array
}

/**
 * What main may ask of the signer process, which alone holds the vault's key and the wallets' secrets. No operation
 * returns a stored secret: a new wallet's recovery phrase comes back once, from `generate`, for the person to save.
 */
export interface WalletSignerOperations {
  /** Creates the vault with a new key and leaves it unlocked. */
  initialize(input: WalletVaultLocation & { authority: Uint8Array }): Promise<void>
  /** Opens the vault and returns its authenticated wallets. */
  unlock(input: WalletVaultLocation): Promise<WalletDescriptor[]>
  /** Overwrites the vault's key and any pending imports, and cancels an unlock that is under way. */
  lock(input: null): Promise<void>
  generate(wallet: Omit<WalletDescriptor, 'publicAddress'>): Promise<{ wallet: WalletDescriptor; recoveryMaterial: string }>
  /** Checks what a person typed and keeps it under the token until it is added, discarded or the vault locks. */
  prepareImport(input: { token: string; chainFamily: WalletChainFamily; format: WalletSecretFormat; material: Uint8Array }): Promise<{ publicAddress: string }>
  addImport(input: { token: string; wallet: WalletDescriptor }): Promise<WalletDescriptor>
  discardImport(token: string): Promise<void>
  replaceDescriptor(wallet: WalletDescriptor): Promise<WalletDescriptor>
  remove(walletId: string): Promise<boolean>
  readAuthority(input: null): Promise<Uint8Array>
  replaceAuthority(authority: Uint8Array): Promise<void>
  signMessage(input: { walletId: string; input: WalletMessageSigningInput }): Promise<string>
  signTransaction(input: { walletId: string; transaction: WalletNormalizedTransaction }): Promise<string>
}

/** What the signer may ask of main: the operating system's secure storage, which Electron offers only there. */
export interface WalletSignerHostOperations {
  encryptString(plainText: string): Promise<Uint8Array>
  decryptString(encrypted: Uint8Array): Promise<{ result: string; shouldReEncrypt: boolean }>
}
