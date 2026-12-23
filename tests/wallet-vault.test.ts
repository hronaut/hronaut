import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { WalletSafeStorage } from '../src/main/wallet/key-provider.js'
import { PassphraseWalletKeyWrapper, SafeStorageWalletKeyWrapper } from '../src/main/wallet/signer/key-wrappers.js'
import { encryptWalletAuthorityState, generateWalletDataEncryptionKey } from '../src/main/wallet/signer/crypto.js'
import { WalletVault } from '../src/main/wallet/signer/vault.js'
import { WalletWatchOnlyStore } from '../src/main/wallet/watch-only-store.js'
import { WalletDescriptorSchema, type WalletDescriptor } from '../src/shared/wallet.js'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

async function vaultPath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'hronaut-wallet-vault-test-'))
  temporaryDirectories.push(directory)
  return join(directory, 'profile', 'wallet-vault.json')
}

function descriptor(overrides: Partial<WalletDescriptor> = {}): WalletDescriptor {
  return {
    id: 'wallet-1',
    name: 'EVM test wallet',
    kind: 'managed',
    chainFamily: 'evm',
    publicAddress: '0x0000000000000000000000000000000000000001',
    network: { id: '31337', name: 'Anvil', environment: 'local', rpcUrl: 'http://127.0.0.1:8545' },
    capabilities: ['read', 'sign', 'send'],
    workspaceIds: ['workspace-1'],
    policyIds: [],
    recoveryConfirmed: true,
    createdAt: '2026-08-28T12:00:00.000Z',
    updatedAt: '2026-08-28T12:00:00.000Z',
    ...overrides
  }
}

function fakeSafeStorage(): WalletSafeStorage {
  return {
    isEncryptionAvailable: () => true,
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptStringAsync: async (value) => Buffer.from(`os:${value}`, 'utf8'),
    decryptStringAsync: async (value) => ({
      result: value.toString('utf8').replace(/^os:/, ''),
      shouldReEncrypt: false
    })
  }
}

describe('WalletVault', () => {
  // Real 10,000-record encryption and disk round trips can exceed the default
  // five-second unit timeout on shared CI runners.
  it('keeps the authenticated vault readable when concurrent additions reach capacity', async () => {
    const path = await vaultPath()
    const wrapper = new SafeStorageWalletKeyWrapper(fakeSafeStorage())
    const key = generateWalletDataEncryptionKey()
    const wallets = Array.from({ length: 9_999 }, (_, index) => WalletDescriptorSchema.parse(descriptor({
      id: `watch-${index}`, kind: 'watch-only', capabilities: ['read']
    }))).sort((left, right) => left.id.localeCompare(right.id))
    try {
      const keyProtection = await wrapper.wrap(key)
      const records: never[] = []
      const metadata = Buffer.from(JSON.stringify({ schemaVersion: 2, keyProtection, wallets, records }))
      const authority = encryptWalletAuthorityState(key, Buffer.from('{}'), metadata)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, JSON.stringify({ version: 2, keyProtection, wallets, records, authority }))
    } finally {
      key.fill(0)
    }
    const vault = new WalletVault(path, wrapper)
    await expect(vault.load()).resolves.toHaveLength(9_999)
    const last = descriptor({ id: 'last-managed' })
    const overflow = descriptor({ id: 'overflow-managed' })
    const material = Buffer.from('capacity-test-signing-material')
    const secret = { format: 'private-key' as const, material }
    const restored = new WalletVault(path, wrapper)
    try {
      const results = await Promise.allSettled([vault.add(last, secret), vault.add(overflow, secret)])
      expect(results[0]).toMatchObject({ status: 'fulfilled', value: last })
      expect(results[1]).toMatchObject({ status: 'rejected', reason: new Error('Wallet vault limit reached (10000)') })
      const saved = await readFile(path, 'utf8')
      await expect(vault.add(overflow, secret)).rejects.toThrow('Wallet vault limit reached')
      expect(await readFile(path, 'utf8')).toBe(saved)
      expect(vault.list()).toHaveLength(10_000)
      expect(vault.list().some(wallet => wallet.id === overflow.id)).toBe(false)
      await expect(restored.load()).resolves.toHaveLength(10_000)
      const recovered = await restored.secret(last.id)
      try {
        expect(recovered.material).toEqual(material)
      } finally {
        recovered.material.fill(0)
      }
      await restored.remove(last.id)
      await expect(restored.add(overflow, secret)).resolves.toEqual(overflow)
      await expect(restored.load()).resolves.toHaveLength(10_000)
    } finally {
      material.fill(0)
      vault.lock()
      restored.lock()
    }
  }, 15_000)

  it('does not populate decrypted state when initialization is cancelled by a newer lock', async () => {
    const path = await vaultPath()
    const safeStorage = fakeSafeStorage()
    const encrypt = safeStorage.encryptStringAsync
    let releaseEncryption: () => void = () => undefined
    const encryptionGate = new Promise<void>((resolve) => { releaseEncryption = resolve })
    safeStorage.encryptStringAsync = async (value) => {
      await encryptionGate
      return encrypt(value)
    }
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(safeStorage))

    const initializing = vault.initialize()
    vault.lock()
    releaseEncryption()

    await expect(initializing).rejects.toThrow('Wallet vault initialization was cancelled')
    expect(vault.isLocked()).toBe(true)
  })

  it('atomically persists encrypted managed records and exposes descriptors only', async () => {
    const path = await vaultPath()
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(fakeSafeStorage()))
    await vault.initialize()
    const secret = Buffer.from('test private key material', 'utf8')

    await vault.add(descriptor(), { format: 'private-key', material: secret })

    const persisted = await readFile(path, 'utf8')
    expect(persisted).not.toContain(secret.toString('utf8'))
    expect(vault.list()).toEqual([descriptor()])
    const decrypted = await vault.secret('wallet-1')
    expect(decrypted).toEqual({ format: 'private-key', material: secret })
    decrypted.material.fill(0)
    secret.fill(0)

    const restored = new WalletVault(path, new SafeStorageWalletKeyWrapper(fakeSafeStorage()))
    await restored.load()
    expect(restored.list()).toEqual([descriptor()])
    const restoredSecret = await restored.secret('wallet-1')
    expect(restoredSecret.format).toBe('private-key')
    expect(restoredSecret.material.toString('utf8')).toBe('test private key material')
    restoredSecret.material.fill(0)
  })

  it('supports imported mnemonic, dedicated agent, and watch-only records', async () => {
    const path = await vaultPath()
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(fakeSafeStorage()))
    await vault.initialize()
    await vault.add(descriptor({ id: 'imported', kind: 'imported' }), {
      format: 'mnemonic', material: Buffer.from('test mnemonic phrase')
    })
    await vault.add(descriptor({ id: 'agent', kind: 'agent', name: 'Agent wallet' }), {
      format: 'private-key', material: Buffer.from('agent secret')
    })
    await vault.add(descriptor({
      id: 'watch',
      kind: 'watch-only',
      name: 'Watch',
      capabilities: ['read'],
      recoveryConfirmed: true
    }))

    expect(vault.list().map((wallet) => wallet.id)).toEqual(['agent', 'imported', 'watch'])
    await expect(vault.secret('watch')).rejects.toThrow('Watch-only wallets do not contain signing material')
  })

  it('keeps watch-only functionality while locked and clears decrypted signing access', async () => {
    const path = await vaultPath()
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(fakeSafeStorage()))
    await vault.initialize()
    await vault.add(descriptor(), { format: 'private-key', material: Buffer.from('secret') })
    await vault.add(descriptor({ id: 'watch', kind: 'watch-only', capabilities: ['read'] }))

    vault.lock()

    expect(vault.list()).toHaveLength(2)
    expect(vault.list().find((entry) => entry.id === 'watch')).toBeDefined()
    await expect(vault.secret('wallet-1')).rejects.toThrow('Wallet vault is locked')
  })

  it('keeps a newer lock authoritative while an asynchronous unlock is pending', async () => {
    const path = await vaultPath()
    const safeStorage = fakeSafeStorage()
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(safeStorage))
    await vault.initialize()
    await vault.add(descriptor(), { format: 'private-key', material: Buffer.from('secret') })
    vault.lock()

    const decrypt = safeStorage.decryptStringAsync
    let releaseDecryption: () => void = () => undefined
    const decryptionGate = new Promise<void>((resolve) => { releaseDecryption = resolve })
    safeStorage.decryptStringAsync = async (value) => {
      await decryptionGate
      return decrypt(value)
    }
    const unlocking = vault.unlock()
    vault.lock()
    releaseDecryption()

    await expect(unlocking).rejects.toThrow('Wallet vault unlock was cancelled')
    expect(vault.isLocked()).toBe(true)
    await expect(vault.secret('wallet-1')).rejects.toThrow('Wallet vault is locked')
  })

  it('unlocks a passphrase-protected vault and rejects an incorrect passphrase with a sanitized error', async () => {
    const path = await vaultPath()
    const wrapper = new PassphraseWalletKeyWrapper({ memoryKiB: 8 * 1024, passes: 2, parallelism: 1 })
    const vault = new WalletVault(path, wrapper)
    const passphrase = Buffer.from('vault test passphrase')
    await vault.initialize(passphrase)
    await vault.add(descriptor(), { format: 'private-key', material: Buffer.from('secret') })
    vault.lock()

    const restored = new WalletVault(path, wrapper)
    await restored.load()
    await expect(restored.unlock(Buffer.from('wrong passphrase'))).rejects.toThrow('Wallet vault unlock failed')
    await restored.unlock(passphrase)
    const secret = await restored.secret('wallet-1')
    expect(secret.material.toString('utf8')).toBe('secret')
    secret.material.fill(0)
    passphrase.fill(0)
  })

  it('rejects corrupted and substituted encrypted records', async () => {
    const path = await vaultPath()
    const wrapper = new SafeStorageWalletKeyWrapper(fakeSafeStorage())
    const vault = new WalletVault(path, wrapper)
    await vault.initialize()
    await vault.add(descriptor(), { format: 'private-key', material: Buffer.from('first secret') })
    await vault.add(descriptor({ id: 'wallet-2', publicAddress: '0x0000000000000000000000000000000000000002' }), {
      format: 'private-key', material: Buffer.from('second secret')
    })
    const persisted = JSON.parse(await readFile(path, 'utf8')) as {
      records: Array<{ walletId: string; encrypted: { ciphertext: string } }>
    }
    const [first, second] = persisted.records
    first!.encrypted.ciphertext = second!.encrypted.ciphertext
    await writeFile(path, `${JSON.stringify(persisted, null, 2)}\n`, 'utf8')

    const restored = new WalletVault(path, wrapper)
    await expect(restored.load()).rejects.toThrow('Wallet vault authentication failed')
    expect(restored.isLocked()).toBe(true)
  })

  it('does not unlock a passphrase vault until every encrypted record authenticates', async () => {
    const path = await vaultPath()
    const wrapper = new PassphraseWalletKeyWrapper({ memoryKiB: 8 * 1024, passes: 2, parallelism: 1 })
    const passphrase = Buffer.from('vault test passphrase')
    const created = new WalletVault(path, wrapper)
    await created.initialize(passphrase)
    await created.add(descriptor(), { format: 'private-key', material: Buffer.from('secret') })
    created.lock()

    const persisted = JSON.parse(await readFile(path, 'utf8')) as {
      records: Array<{ encrypted: { ciphertext: string } }>
    }
    persisted.records[0]!.encrypted.ciphertext = 'AAAA'
    await writeFile(path, `${JSON.stringify(persisted, null, 2)}\n`, 'utf8')

    const restored = new WalletVault(path, wrapper)
    await restored.load()
    await expect(restored.unlock(passphrase)).rejects.toThrow('Wallet vault authentication failed')
    expect(restored.isLocked()).toBe(true)
    passphrase.fill(0)
  })

  it('rotates the data-encryption key without changing descriptors or plaintext', async () => {
    const path = await vaultPath()
    const wrapper = new SafeStorageWalletKeyWrapper(fakeSafeStorage())
    const vault = new WalletVault(path, wrapper)
    await vault.initialize()
    await vault.add(descriptor(), { format: 'private-key', material: Buffer.from('secret') })
    const before = await readFile(path, 'utf8')

    await vault.rotateDataEncryptionKey()

    const after = await readFile(path, 'utf8')
    expect(after).not.toBe(before)
    expect(vault.list()).toEqual([descriptor()])
    const secret = await vault.secret('wallet-1')
    expect(secret.material.toString('utf8')).toBe('secret')
    secret.material.fill(0)
  })

  it.each([0, 1])('rejects obsolete wallet envelopes without migration (version=%s)', async version => {
    const path = await vaultPath()
    const wrapper = new SafeStorageWalletKeyWrapper(fakeSafeStorage())
    const created = new WalletVault(path, wrapper)
    await created.initialize()
    await created.add(descriptor(), { format: 'private-key', material: Buffer.from('migration secret') })
    const legacy = JSON.parse(await readFile(path, 'utf8')) as { version: number; authority?: unknown }
    legacy.version = version
    delete legacy.authority
    await writeFile(path, `${JSON.stringify(legacy, null, 2)}\n`, 'utf8')

    const restored = new WalletVault(path, wrapper)
    await expect(restored.load()).rejects.toThrow('Wallet vault file is invalid')
    expect(restored.list()).toEqual([])
    expect(restored.isLocked()).toBe(true)
    expect(JSON.parse(await readFile(path, 'utf8')).version).toBe(version)
  })

  it('rewraps the data key after operating-system key rotation', async () => {
    const path = await vaultPath()
    let encryptions = 0
    const storage = fakeSafeStorage()
    storage.encryptStringAsync = async (value) => {
      encryptions += 1
      return Buffer.from(`os:${value}`, 'utf8')
    }
    let requiresReEncryption = true
    storage.decryptStringAsync = async (value) => {
      const shouldReEncrypt = requiresReEncryption
      requiresReEncryption = false
      return {
        result: value.toString('utf8').replace(/^os:/, ''),
        shouldReEncrypt
      }
    }
    const wrapper = new SafeStorageWalletKeyWrapper(storage)
    const created = new WalletVault(path, wrapper)
    await created.initialize()
    created.lock()

    const restored = new WalletVault(path, wrapper)
    await restored.load()

    expect(encryptions).toBe(2)
  })

  it('refuses duplicate wallet ids and signing material for watch-only records', async () => {
    const path = await vaultPath()
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(fakeSafeStorage()))
    await vault.initialize()
    await expect(vault.add(descriptor())).rejects.toThrow('Managed wallets require signing material')
    await vault.add(descriptor({ kind: 'watch-only', capabilities: ['read'] }))
    await expect(vault.add(descriptor({ kind: 'watch-only', capabilities: ['read'] })))
      .rejects.toThrow('Wallet already exists')
    await expect(vault.add(descriptor({ id: 'watch-secret', kind: 'watch-only', capabilities: ['read'] }), {
      format: 'private-key', material: Buffer.from('must reject')
    })).rejects.toThrow('Watch-only wallets must not contain signing material')
  })

  it('updates only mutable descriptor fields and atomically removes encrypted records', async () => {
    const path = await vaultPath()
    const vault = new WalletVault(path, new SafeStorageWalletKeyWrapper(fakeSafeStorage()))
    await vault.initialize()
    await vault.add(descriptor(), { format: 'private-key', material: Buffer.alloc(32, 7) })

    const updated = await vault.updateDescriptor('wallet-1', (wallet) => ({
      ...wallet,
      name: 'Renamed',
      workspaceIds: ['workspace-2'],
      recoveryConfirmed: true,
      updatedAt: '2026-08-28T12:30:00.000Z'
    }))
    expect(updated).toMatchObject({ name: 'Renamed', workspaceIds: ['workspace-2'], recoveryConfirmed: true })
    const retainedSecret = await vault.secret('wallet-1')
    expect(retainedSecret.material).toEqual(Buffer.alloc(32, 7))
    retainedSecret.material.fill(0)
    await expect(vault.updateDescriptor('wallet-1', (wallet) => ({
      ...wallet, publicAddress: '0x2222222222222222222222222222222222222222'
    }))).rejects.toThrow('Wallet public address cannot be changed')

    await expect(vault.remove('wallet-1')).resolves.toBe(true)
    await expect(vault.remove('wallet-1')).resolves.toBe(false)
    await expect(vault.secret('wallet-1')).rejects.toThrow('Wallet not found')
  })
})

describe('WalletWatchOnlyStore', () => {
  // Like the managed-vault capacity case, this exercises real 10,000-record
  // parsing and disk round trips that can exceed five seconds on shared CI.
  it('keeps the persisted store loadable when concurrent additions reach its capacity', async () => {
    const path = await vaultPath()
    const wallets = Array.from({ length: 9_999 }, (_, index) => descriptor({
      id: `watch-${index}`, kind: 'watch-only', capabilities: ['read']
    }))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, JSON.stringify({ version: 1, wallets }))
    const store = new WalletWatchOnlyStore(path)
    await store.load()
    const last = descriptor({ id: 'last', kind: 'watch-only', capabilities: ['read'] })
    const overflow = descriptor({ ...last, id: 'overflow' })
    const results = await Promise.allSettled([store.add(last), store.add(overflow)])
    expect(results[0]).toMatchObject({ status: 'fulfilled', value: last })
    expect(results[1]).toMatchObject({ status: 'rejected', reason: new Error('Watch-only wallet limit reached (10000)') })
    expect(store.list()).toHaveLength(10_000)
    expect(store.list().some(wallet => wallet.id === overflow.id)).toBe(false)
    const saved = await readFile(path, 'utf8')
    await expect(store.add(overflow)).rejects.toThrow('Watch-only wallet limit reached')
    expect(await readFile(path, 'utf8')).toBe(saved)
    const restored = new WalletWatchOnlyStore(path)
    await expect(restored.load()).resolves.toHaveLength(10_000)
    await restored.remove(last.id)
    await expect(restored.add(overflow)).resolves.toEqual(overflow)
    const reloaded = new WalletWatchOnlyStore(path)
    await expect(reloaded.load()).resolves.toHaveLength(10_000)
    expect(reloaded.list().some(wallet => wallet.id === overflow.id)).toBe(true)
  }, 15_000)

  it('preserves public read-only wallets without requiring a managed vault backend', async () => {
    const path = await vaultPath()
    const store = new WalletWatchOnlyStore(path)
    await store.load()
    const watchOnly = descriptor({ kind: 'watch-only', capabilities: ['read'] })

    await store.add(watchOnly)
    const restored = new WalletWatchOnlyStore(path)
    await expect(restored.load()).resolves.toEqual([watchOnly])
    await expect(restored.update('wallet-1', (wallet) => ({ ...wallet, name: 'Public account' })))
      .resolves.toMatchObject({ name: 'Public account' })
    await expect(restored.remove('wallet-1')).resolves.toBe(true)
    await expect(restored.remove('wallet-1')).resolves.toBe(false)
  })

  it('rejects secret-bearing or signing-capable records', async () => {
    const store = new WalletWatchOnlyStore(await vaultPath())
    await store.load()
    await expect(store.add(descriptor())).rejects.toThrow('Only watch-only wallets may use this store')
    await expect(store.add(descriptor({ kind: 'watch-only', capabilities: ['read', 'sign'] }))).rejects.toThrow()
  })
})
