import type { TypedDataDefinition } from 'viem'
import type { WalletChainFamily, WalletDescriptor, WalletSecretFormat } from '../../shared/wallet.js'
import type { WalletNormalizedTransaction } from './adapters/types.js'
import type { PersistedWalletKeyProtection } from './vault-file.js'
import type { WalletSecretPort } from './signer-rpc.js'

export type WalletMessageSigningInput =
  | { kind: 'message'; message: Uint8Array }
  | { kind: 'typed-data'; typedData: TypedDataDefinition }

export interface WalletVaultLocation {
  path: string
  mode: PersistedWalletKeyProtection['mode']
}

/**
 * What main may ask of the signer process, which alone holds the vault's key and the wallets' secrets. No operation
 * takes or returns a secret: what the person types, and a new wallet's recovery phrase, go between the main window and
 * the signer over a port that main passes on with the call.
 */
export interface WalletSignerOperations {
  /** Creates the vault with a new key and leaves it unlocked. */
  initialize(input: WalletVaultLocation & { authority: Uint8Array }, passphrase?: WalletSecretPort): Promise<void>
  /** Opens the vault and returns its authenticated wallets. */
  unlock(input: WalletVaultLocation, passphrase?: WalletSecretPort): Promise<WalletDescriptor[]>
  /** Overwrites the vault's key and any pending imports, and cancels an unlock that is under way. */
  lock(input: null): Promise<void>
  /** Adds a wallet with a new key and sends its recovery phrase to the port once, for the person to save. */
  generate(wallet: Omit<WalletDescriptor, 'publicAddress'>, phrase: WalletSecretPort): Promise<WalletDescriptor>
  /** Checks what a person typed and keeps it under the token until it is added, discarded or the vault locks. */
  prepareImport(
    input: { token: string; chainFamily: WalletChainFamily; format: WalletSecretFormat }, material: WalletSecretPort
  ): Promise<{ publicAddress: string }>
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
