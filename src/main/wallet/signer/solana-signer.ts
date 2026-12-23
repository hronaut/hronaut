import {
  address,
  createKeyPairSignerFromPrivateKeyBytes,
  createSignableMessage,
  getBase64EncodedWireTransaction,
  type Transaction
} from '@solana/kit'
import { mnemonicToSeedSync } from '@scure/bip39'
import slip10 from 'micro-key-producer/slip10.js'
import { base64Bytes, decodeOwnedTransaction } from '../solana-transaction.js'
import { messageBytes, type ChainSigner } from './chain-signer.js'

const addressOf = async (privateKey: Buffer): Promise<string> => (await createKeyPairSignerFromPrivateKeyBytes(privateKey)).address

export const solanaSigner: ChainSigner = {
  async fromMnemonic(mnemonic) {
    const seed = mnemonicToSeedSync(mnemonic)
    try {
      const privateKey = Buffer.from(slip10.fromMasterSeed(seed).derive("m/44'/501'/0'/0'").privateKey)
      return { publicAddress: await addressOf(privateKey), privateKey }
    } finally {
      seed.fill(0)
    }
  },
  /** A key file's list of bytes: the 32-byte key, alone or followed by its public key. */
  parsePrivateKey(text) {
    if (!/^\[(?:\s*\d{1,3}\s*,){31,63}\s*\d{1,3}\s*\]$/.test(text)) return undefined
    const values = JSON.parse(text) as number[]
    if ((values.length !== 32 && values.length !== 64) || values.some((value) => value > 255)) return undefined
    return Buffer.from(values.slice(0, 32))
  },
  addressOf,
  sameAddress: (left, right) => left === right,
  async signMessage(privateKey, input) {
    const signer = await createKeyPairSignerFromPrivateKeyBytes(privateKey)
    const [signatures] = await signer.signMessages([createSignableMessage(Buffer.from(messageBytes(input)))])
    const signature = signatures?.[signer.address]
    if (!signature) throw new Error('Wallet message signing failed')
    return Buffer.from(signature).toString('base64')
  },
  async signTransaction(account, transaction) {
    const bytes = base64Bytes(transaction.raw.transaction as string)
    let decoded: Transaction
    try {
      decoded = decodeOwnedTransaction(bytes)
    } finally {
      bytes.fill(0)
    }
    if (!Object.keys(decoded.signatures).includes(account.publicAddress)) {
      throw new Error('Solana transaction does not require the selected signer')
    }
    const signer = await createKeyPairSignerFromPrivateKeyBytes(account.privateKey)
    const [signatureDictionary] = await signer.signTransactions([decoded as never])
    if (!signatureDictionary?.[address(account.publicAddress)]) throw new Error('Solana transaction signing failed')
    return getBase64EncodedWireTransaction({
      ...decoded,
      signatures: { ...decoded.signatures, ...signatureDictionary }
    } satisfies Transaction)
  }
}
