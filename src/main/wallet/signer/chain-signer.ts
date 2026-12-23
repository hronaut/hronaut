import type { WalletNormalizedTransaction } from '../adapters/types.js'
import type { WalletMessageSigningInput } from '../signer-protocol.js'

export interface DerivedWalletAccount {
  publicAddress: string
  privateKey: Buffer
}

/** What the signer does with one chain family's private keys. */
export interface ChainSigner {
  fromMnemonic(mnemonic: string): Promise<DerivedWalletAccount>
  /** Reads a private key a person typed or a derived key's 32 bytes; undefined when it is not one. */
  parsePrivateKey(text: string): Buffer | undefined
  addressOf(privateKey: Buffer): Promise<string>
  sameAddress(left: string, right: string): boolean
  signMessage(privateKey: Buffer, input: WalletMessageSigningInput): Promise<string>
  /** Signs a transaction whose signer was already matched to the key. */
  signTransaction(account: DerivedWalletAccount, transaction: WalletNormalizedTransaction): Promise<string>
}

/** The bytes to sign, or an error for a message no wallet signs. */
export function messageBytes(input: WalletMessageSigningInput): Uint8Array {
  if (input.kind === 'typed-data') throw new Error('Typed-data signing is only supported for EVM wallets')
  if (!input.message.length || input.message.length > 1_048_576) throw new Error('Wallet message is invalid')
  return input.message
}
