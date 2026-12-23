import type { WalletSafeStorage } from '../key-provider.js'
import type { PersistedWalletKeyProtection, WalletArgon2Parameters } from '../vault-file.js'
import {
  decryptWalletDataKey,
  deriveWalletPassphraseKey,
  encryptWalletDataKey,
  generateWalletPassphraseSalt
} from './crypto.js'
import { WalletSignerError } from './signer-error.js'

export interface UnwrappedWalletDataKey {
  key: Buffer
  replacement?: PersistedWalletKeyProtection
}

export interface WalletKeyWrapper {
  readonly mode: PersistedWalletKeyProtection['mode']
  wrap(dataEncryptionKey: Uint8Array, passphrase?: Uint8Array): Promise<PersistedWalletKeyProtection>
  unwrap(protection: PersistedWalletKeyProtection, passphrase?: Uint8Array): Promise<UnwrappedWalletDataKey>
}

function decodeCanonicalBase64(value: string, expectedLength?: number): Buffer {
  if (!value || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('Wallet vault unlock failed')
  const decoded = Buffer.from(value, 'base64')
  if (decoded.toString('base64') !== value || (expectedLength !== undefined && decoded.length !== expectedLength)) {
    decoded.fill(0)
    throw new Error('Wallet vault unlock failed')
  }
  return decoded
}

export class SafeStorageWalletKeyWrapper implements WalletKeyWrapper {
  readonly mode = 'safe-storage' as const

  constructor(private readonly safeStorage: Pick<WalletSafeStorage, 'encryptStringAsync' | 'decryptStringAsync'>) {}

  async wrap(dataEncryptionKey: Uint8Array): Promise<PersistedWalletKeyProtection> {
    if (dataEncryptionKey.length !== 32) throw new TypeError('Wallet vault key must be 32 bytes')
    const encoded = Buffer.from(dataEncryptionKey).toString('base64')
    try {
      return {
        mode: this.mode,
        wrappedKey: (await this.safeStorage.encryptStringAsync(encoded)).toString('base64')
      }
    } catch {
      throw new Error('Wallet vault key wrapping failed')
    }
  }

  async unwrap(protection: PersistedWalletKeyProtection): Promise<UnwrappedWalletDataKey> {
    if (protection.mode !== this.mode) throw new Error('Wallet vault protection mode mismatch')
    let wrapped: Buffer | undefined
    try {
      wrapped = decodeCanonicalBase64(protection.wrappedKey)
      const decrypted = await this.safeStorage.decryptStringAsync(wrapped)
      const key = decodeCanonicalBase64(decrypted.result, 32)
      return {
        key,
        replacement: decrypted.shouldReEncrypt ? await this.wrap(key) : undefined
      }
    } catch {
      throw new WalletSignerError('appErrors.wallet.unlockFailed')
    } finally {
      wrapped?.fill(0)
    }
  }
}

export class PassphraseWalletKeyWrapper implements WalletKeyWrapper {
  readonly mode = 'passphrase' as const

  constructor(private readonly parameters: WalletArgon2Parameters) {}

  async wrap(dataEncryptionKey: Uint8Array, passphrase?: Uint8Array): Promise<PersistedWalletKeyProtection> {
    if (!passphrase?.length) throw new WalletSignerError('appErrors.wallet.passphraseRequired')
    const salt = generateWalletPassphraseSalt()
    const wrappingKey = await deriveWalletPassphraseKey(passphrase, salt, this.parameters)
    try {
      return {
        mode: this.mode,
        salt: salt.toString('base64'),
        parameters: { ...this.parameters },
        wrappedKey: encryptWalletDataKey(wrappingKey, dataEncryptionKey)
      }
    } finally {
      salt.fill(0)
      wrappingKey.fill(0)
    }
  }

  async unwrap(protection: PersistedWalletKeyProtection, passphrase?: Uint8Array): Promise<UnwrappedWalletDataKey> {
    if (protection.mode !== this.mode) throw new Error('Wallet vault protection mode mismatch')
    if (!passphrase?.length) throw new WalletSignerError('appErrors.wallet.passphraseRequired')
    let salt: Buffer | undefined
    let wrappingKey: Buffer | undefined
    try {
      salt = decodeCanonicalBase64(protection.salt, 16)
      wrappingKey = await deriveWalletPassphraseKey(passphrase, salt, protection.parameters)
      return { key: decryptWalletDataKey(wrappingKey, protection.wrappedKey) }
    } catch {
      throw new WalletSignerError('appErrors.wallet.unlockFailed')
    } finally {
      salt?.fill(0)
      wrappingKey?.fill(0)
    }
  }
}
