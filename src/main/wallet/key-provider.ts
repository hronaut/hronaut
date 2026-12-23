import { encryptsWithKeyringKey } from '../keyring-key.js'

export type WalletSafeStorageBackend =
  | 'basic_text'
  | 'gnome_libsecret'
  | 'kwallet'
  | 'kwallet5'
  | 'kwallet6'
  | 'unknown'

export interface WalletSafeStorage {
  isEncryptionAvailable(): boolean
  isAsyncEncryptionAvailable(): Promise<boolean>
  getSelectedStorageBackend(): WalletSafeStorageBackend
  encryptStringAsync(plainText: string): Promise<Buffer>
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

export type WalletVaultProtection =
  | { mode: 'safe-storage'; backend: 'keychain' | 'dpapi' | 'gnome_libsecret' | 'kwallet' | 'kwallet5' | 'kwallet6' }
  | { mode: 'passphrase-required'; backend: 'basic_text' | 'unknown' | 'unavailable' }
  | { mode: 'managed-wallets-disabled'; backend: 'error' | 'unavailable' }

const SECURE_LINUX_BACKENDS = new Set<WalletSafeStorageBackend>([
  'gnome_libsecret',
  'kwallet',
  'kwallet5',
  'kwallet6'
])

export async function resolveWalletVaultProtection(
  platform: NodeJS.Platform,
  safeStorage: WalletSafeStorage,
  warn: (message: string) => void = () => undefined
): Promise<WalletVaultProtection> {
  try {
    if (!await safeStorage.isAsyncEncryptionAvailable()) {
      return platform === 'linux'
        ? { mode: 'passphrase-required', backend: 'unavailable' }
        : { mode: 'managed-wallets-disabled', backend: 'unavailable' }
    }
    if (platform === 'darwin') return { mode: 'safe-storage', backend: 'keychain' }
    if (platform === 'win32') return { mode: 'safe-storage', backend: 'dpapi' }
    if (platform !== 'linux') return { mode: 'managed-wallets-disabled', backend: 'unavailable' }

    const backend = safeStorage.getSelectedStorageBackend()
    if (SECURE_LINUX_BACKENDS.has(backend)) {
      // No keyring answered as Hronaut started: a vault key wrapped now would be protected by a key every Chromium has.
      if (!await encryptsWithKeyringKey(safeStorage, platform)) return { mode: 'passphrase-required', backend: 'unavailable' }
      return { mode: 'safe-storage', backend: backend as 'gnome_libsecret' | 'kwallet' | 'kwallet5' | 'kwallet6' }
    }
    if (backend === 'basic_text' || backend === 'unknown') {
      return { mode: 'passphrase-required', backend }
    }
    return { mode: 'passphrase-required', backend: 'unknown' }
  } catch {
    warn('Wallet secure-storage detection failed')
    return { mode: 'managed-wallets-disabled', backend: 'error' }
  }
}
