import { generateMnemonic, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'
import type { WalletChainFamily, WalletDescriptor } from '../../../shared/wallet.js'
import type { WalletNormalizedTransaction } from '../adapters/types.js'
import type { WalletMessageSigningInput } from '../signer-protocol.js'
import type { ChainSigner, DerivedWalletAccount } from './chain-signer.js'
import type { WalletSecret } from './vault.js'

/** Loads a chain's libraries, tens of megabytes together, only once a wallet of that chain needs them. */
async function chainSigner(chainFamily: WalletChainFamily): Promise<ChainSigner> {
  if (chainFamily === 'evm') return (await import('./evm-signer.js')).evmSigner
  if (chainFamily === 'solana') return (await import('./solana-signer.js')).solanaSigner
  return (await import('./tron-signer.js')).tronSigner
}

function normalizedMnemonic(material: Uint8Array): string {
  const mnemonic = Buffer.from(material).toString('utf8').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!validateMnemonic(mnemonic, wordlist)) throw new Error('Invalid wallet recovery material')
  return mnemonic
}

function parsePrivateKey(chain: ChainSigner, material: Uint8Array): Buffer {
  if (material.length === 32) return Buffer.from(material)
  const text = Buffer.from(material).toString('utf8').trim()
  const hex = text.replace(/^0x/i, '')
  const privateKey = /^[a-f0-9]{64}$/i.test(hex) ? Buffer.from(hex, 'hex') : chain.parsePrivateKey(text)
  if (!privateKey) throw new Error('Invalid wallet recovery material')
  return privateKey
}

export async function deriveWalletAccount(
  chainFamily: WalletChainFamily,
  secret: { format: WalletSecret['format']; material: Uint8Array }
): Promise<DerivedWalletAccount> {
  const chain = await chainSigner(chainFamily)
  let privateKey: Buffer | undefined
  try {
    if (secret.format === 'mnemonic') return await chain.fromMnemonic(normalizedMnemonic(secret.material))
    privateKey = parsePrivateKey(chain, secret.material)
    return { publicAddress: await chain.addressOf(privateKey), privateKey }
  } catch {
    privateKey?.fill(0)
    throw new Error('Invalid wallet recovery material')
  }
}

export async function generateWalletRecovery(chainFamily: WalletChainFamily): Promise<{ publicAddress: string; secret: WalletSecret }> {
  const material = Buffer.from(generateMnemonic(wordlist, 128), 'utf8')
  const derived = await deriveWalletAccount(chainFamily, { format: 'mnemonic', material })
  derived.privateKey.fill(0)
  return { publicAddress: derived.publicAddress, secret: { format: 'mnemonic', material } }
}

/** Derives the wallet's key for one signature and overwrites it and the secret afterwards. */
async function withWalletKey(
  wallet: WalletDescriptor,
  secret: WalletSecret,
  sign: (chain: ChainSigner, account: DerivedWalletAccount) => Promise<string>
): Promise<string> {
  let account: DerivedWalletAccount | undefined
  try {
    const chain = await chainSigner(wallet.chainFamily)
    account = await deriveWalletAccount(wallet.chainFamily, secret)
    if (!chain.sameAddress(account.publicAddress, wallet.publicAddress)) throw new Error('Wallet signing account mismatch')
    return await sign(chain, account)
  } finally {
    account?.privateKey.fill(0)
    secret.material.fill(0)
  }
}

export async function signWalletMessage(
  wallet: WalletDescriptor,
  secret: WalletSecret,
  input: WalletMessageSigningInput
): Promise<string> {
  try {
    return await withWalletKey(wallet, secret, (chain, account) => chain.signMessage(account.privateKey, input))
  } finally {
    if (input.kind === 'message') input.message.fill(0)
  }
}

export function signWalletTransaction(
  wallet: WalletDescriptor,
  secret: WalletSecret,
  transaction: WalletNormalizedTransaction
): Promise<string> {
  return withWalletKey(wallet, secret, async (chain, account) => {
    if (transaction.chainFamily !== wallet.chainFamily || !chain.sameAddress(transaction.signer, wallet.publicAddress)) {
      throw new Error('Transaction signer does not match the selected wallet')
    }
    return chain.signTransaction(account, transaction)
  })
}
