import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { WalletDescriptorSchema, type WalletDescriptor } from '../../shared/wallet.js'

// The wallet vault's file, as main and the signer process both read it. Only the signer can open what it encrypts.

export interface EncryptedWalletSecret {
  algorithm: 'xchacha20-poly1305'
  nonce: string
  ciphertext: string
}

export interface WalletArgon2Parameters {
  memoryKiB: number
  passes: number
  parallelism: number
}

export type PersistedWalletKeyProtection =
  | {
      mode: 'safe-storage'
      wrappedKey: string
    }
  | {
      mode: 'passphrase'
      salt: string
      parameters: WalletArgon2Parameters
      wrappedKey: EncryptedWalletSecret
    }

export interface PersistedWalletRecord {
  walletId: string
  encrypted: EncryptedWalletSecret
}

export interface PersistedWalletVault {
  version: 2
  keyProtection: PersistedWalletKeyProtection
  wallets: WalletDescriptor[]
  records: PersistedWalletRecord[]
  authority: EncryptedWalletSecret
}

const EncryptedSecretSchema = z.object({
  algorithm: z.literal('xchacha20-poly1305'),
  nonce: z.string().min(1).max(128),
  ciphertext: z.string().min(1).max(131_072)
}).strict()

const ArgonParametersSchema = z.object({
  memoryKiB: z.number().int().min(8 * 1024).max(1024 * 1024),
  passes: z.number().int().min(1).max(16),
  parallelism: z.number().int().min(1).max(16)
}).strict()

const KeyProtectionSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('safe-storage'), wrappedKey: z.string().min(1).max(65_536) }).strict(),
  z.object({
    mode: z.literal('passphrase'),
    salt: z.string().min(1).max(128),
    parameters: ArgonParametersSchema,
    wrappedKey: EncryptedSecretSchema
  }).strict()
])

export const MAX_VAULT_WALLETS = 10_000

const PersistedVaultBodySchema = z.object({
  keyProtection: KeyProtectionSchema,
  wallets: z.array(WalletDescriptorSchema).max(MAX_VAULT_WALLETS),
  records: z.array(z.object({
    walletId: z.string().min(1).max(128),
    encrypted: EncryptedSecretSchema
  }).strict()).max(MAX_VAULT_WALLETS)
}).strict()

const PersistedVaultSchema = PersistedVaultBodySchema.extend({
  version: z.literal(2),
  authority: EncryptedSecretSchema
}).strict()

/** Reads a vault file's text, checking its shape and that every managed wallet has exactly one encrypted secret. */
export function parseWalletVault(text: string): PersistedWalletVault {
  try {
    const document: PersistedWalletVault = PersistedVaultSchema.parse(JSON.parse(text))
    const wallets = new Map(document.wallets.map((wallet) => [wallet.id, wallet]))
    const recordIds = new Set(document.records.map((record) => record.walletId))
    if (
      wallets.size !== document.wallets.length
      || recordIds.size !== document.records.length
      || document.records.some(({ walletId }) => (wallets.get(walletId)?.kind ?? 'watch-only') === 'watch-only')
      || document.wallets.some((wallet) => wallet.kind !== 'watch-only' && !recordIds.has(wallet.id))
    ) throw new Error('Wallet vault records do not match its wallets')
    return document
  } catch {
    throw new Error('Wallet vault file is invalid')
  }
}

/** What main may know of a vault before it is unlocked: how its key is protected and which wallets it lists. */
export async function readWalletVaultOutline(path: string): Promise<{
  mode: PersistedWalletKeyProtection['mode']
  wallets: WalletDescriptor[]
}> {
  // A file that cannot be read, such as one without permission, is not a sign of
  // tampering, so only its content can fail the integrity check.
  const document = parseWalletVault(await readFile(path, 'utf8'))
  return { mode: document.keyProtection.mode, wallets: document.wallets }
}
