import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WalletSafeStorage } from '../src/main/wallet/key-provider.js'
import { WalletService } from '../src/main/wallet/service.js'
import type { WalletSignerProcess } from '../src/main/wallet/signer-client.js'
import { connectWalletSignerRpc, type WalletSignerPort } from '../src/main/wallet/signer-rpc.js'
import type { WalletChainFamily, WalletNetwork } from '../src/shared/wallet.js'
import { startInProcessSigner, type InProcessSigner } from './helpers/in-process-signer.js'
import { generateWallet, secretChannel, secretPort } from './helpers/wallet-secrets.js'

const PHRASE = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'
const network: WalletNetwork = { id: '31337', name: 'Local', environment: 'local', rpcUrl: 'http://127.0.0.1:8545' }
const details = {
  name: 'Imported', network, workspaceIds: ['workspace-1'], availableInAllWorkspaces: false, dedicatedAgent: false
}

const newWallet = { ...details, chainFamily: 'evm' as const }

const directories: string[] = []
const services: WalletService[] = []
afterEach(async () => {
  for (const service of services.splice(0)) service.dispose()
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

async function directory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'hronaut-wallet-signer-test-'))
  directories.push(path)
  return path
}

function storage(overrides: Partial<WalletSafeStorage> = {}): WalletSafeStorage {
  return {
    isEncryptionAvailable: () => true,
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptStringAsync: async (value) => Buffer.from(`safe:${value}`),
    decryptStringAsync: async (value) => ({ result: value.toString().replace(/^safe:/, ''), shouldReEncrypt: false }),
    ...overrides
  }
}

/** A started service, the signers it started and every message between them and main. */
async function start(path: string, safeStorage = storage()) {
  const signers: InProcessSigner[] = []
  const messages: unknown[] = []
  const onSignerStopped = vi.fn()
  const service = new WalletService({
    directory: path, platform: 'linux', safeStorage, onSignerStopped,
    startSigner: (): WalletSignerProcess => {
      const signer = startInProcessSigner()
      signers.push(signer)
      const onMessage = signer.onMessage
      signer.onMessage = (listener) => onMessage((message) => {
        messages.push(message)
        listener(message)
      })
      const { postMessage } = signer
      signer.postMessage = (message, port) => {
        messages.push(message)
        postMessage(message, port)
      }
      return signer
    }
  })
  services.push(service)
  await service.initialize()
  return { service, signers, messages, onSignerStopped }
}

async function importWallet(service: WalletService, chainFamily: WalletChainFamily = 'evm') {
  const prepared = await service.prepareImport(chainFamily, 'mnemonic', secretPort(PHRASE))
  return service.confirmImport(prepared.token, details)
}

/** Signs as an approved request does, past the approval itself. */
async function sign(service: WalletService, walletId: string): Promise<string> {
  const signer = service['signer']!
  return signer.signMessage({ walletId, input: { kind: 'message', message: Buffer.from('hello') } })
}

describe('the wallet signer process', () => {
  it('is not started while a profile has no wallet, and then for as long as it has one', async () => {
    const path = await directory()
    const first = await start(path)
    expect(first.service.status()).toMatchObject({ managedWallets: 'ready' })
    expect(first.signers).toHaveLength(0)

    const [one, two] = await Promise.all([
      generateWallet(first.service, newWallet), generateWallet(first.service, { ...newWallet, name: 'Second' })
    ])
    expect(first.signers).toHaveLength(1)
    await first.service.remove(one.wallet.id)
    first.service.dispose()
    expect(first.signers[0]!.killed).toBe(true)

    const second = await start(path)
    expect(second.signers).toHaveLength(1)
    expect(second.service.list().map((wallet) => wallet.id)).toEqual([two.wallet.id])
    await second.service.remove(two.wallet.id)

    const third = await start(path)
    expect(third.service.status()).toMatchObject({ managedWallets: 'ready' })
    expect(third.signers).toHaveLength(0)
  })

  it('starts for a watch-only wallet, whose site access the vault keeps', async () => {
    const path = await directory()
    const { service, signers } = await start(path)
    const wallet = await service.addWatchOnly({
      name: 'Watched', chainFamily: 'evm', network, workspaceIds: ['workspace-1'], availableInAllWorkspaces: false,
      publicAddress: '0x0000000000000000000000000000000000000001'
    })
    expect(signers).toHaveLength(1)
    await service.permissions.grant({
      walletId: wallet.id, workspaceId: 'workspace-1', origin: 'https://dapp.example', account: wallet.publicAddress,
      chainFamily: 'evm', networkId: network.id, capabilities: ['read'], expiresAt: '2099-01-01T00:00:00.000Z'
    })
    const restored = await start(path)
    expect(restored.service.permissions.list()).toHaveLength(1)
  })

  it('exchanges no imported secret, private key or new recovery phrase with main', async () => {
    const { service, messages } = await start(await directory())
    const imported = await importWallet(service)
    const generated = await generateWallet(service, newWallet)
    await service.confirmRecovery(generated.wallet.id)
    await sign(service, imported.id)
    await sign(service, generated.wallet.id)
    const text = JSON.stringify(messages, (_key, value: unknown) => (
      value instanceof Uint8Array ? Buffer.from(value).toString('latin1') : value
    ))
    expect(text).not.toContain('abandon')
    // The private key of the phrase's first account, m/44'/60'/0'/0/0.
    expect(text.toLowerCase()).not.toContain('1ab42cc412b618bdea3a599e3c9bae199ebf030895b039e9db1e30dafb12b727')
    expect(generated.recoveryMaterial.split(' ')).toHaveLength(12)
    expect(text).not.toContain(generated.recoveryMaterial)
  })

  it('takes a passphrase from the window alone, and none that is cut short by a window that closes', async () => {
    const path = await directory()
    const { service, messages } = await start(path, storage({ getSelectedStorageBackend: () => 'basic_text' }))
    const [window, signer] = secretChannel()
    window.close()
    await expect(service.setupPassphrase(signer)).rejects.toThrow('The window closed')
    expect(service.status().managedWallets).toBe('passphrase-setup-required')
    await service.setupPassphrase(secretPort('correct horse battery staple'))
    const wallet = await importWallet(service)
    service.lock()
    await expect(service.unlock(secretPort('another horse battery staple'))).rejects.toThrow('unlock failed')
    await service.unlock(secretPort('correct horse battery staple'))
    await expect(sign(service, wallet.id)).resolves.toMatch(/^0x/)
    const text = JSON.stringify(messages, (_key, value: unknown) => (
      value instanceof Uint8Array ? Buffer.from(value).toString('latin1') : value
    ))
    expect(text).not.toContain('horse battery staple')
  })

  it('refuses by itself to sign with a wallet whose recovery phrase is not confirmed', async () => {
    const { service } = await start(await directory())
    const { wallet } = await generateWallet(service, newWallet)
    await expect(sign(service, wallet.id)).rejects.toThrow('recovery material must be confirmed')
  })

  it('locks the wallets when it stops, fails what waits for it, and starts again to unlock them', async () => {
    const { service, signers, onSignerStopped } = await start(await directory())
    const wallet = await importWallet(service)
    const waiting = sign(service, wallet.id)
    signers[0]!.crash()
    await expect(waiting).rejects.toThrow('locked')
    expect(onSignerStopped).toHaveBeenCalledOnce()
    expect(service.status()).toMatchObject({ managedWallets: 'locked' })
    expect(service.list()).toEqual([wallet])
    await expect(generateWallet(service, newWallet)).rejects.toThrow('locked')

    await service.unlock(secretPort(''))
    expect(signers).toHaveLength(2)
    expect(service.status()).toMatchObject({ managedWallets: 'ready' })
    await expect(sign(service, wallet.id)).resolves.toMatch(/^0x/)
  })

  it('answers two unlocks asked for at once, with the vault read once', async () => {
    const path = await directory()
    const { service, signers } = await start(path)
    const wallet = await importWallet(service)
    signers[0]!.crash()
    await vi.waitFor(() => expect(service.status().managedWallets).toBe('locked'))
    await Promise.all([service.unlock(secretPort('')), service.unlock(secretPort(''))])
    expect(signers).toHaveLength(2)
    expect(await sign(service, wallet.id)).toMatch(/^0x/)
    service.lock()
    await expect(sign(service, wallet.id)).rejects.toThrow()
  })

  it('stays locked when it is locked while secure storage still answers an unlock', async () => {
    let answer: (() => void) | undefined
    const plain = storage()
    let hold = false
    const { service } = await start(await directory(), storage({
      decryptStringAsync: async (value) => {
        if (hold) await new Promise<void>((resolve) => { answer = resolve })
        return plain.decryptStringAsync(value)
      }
    }))
    const wallet = await importWallet(service)
    service.lock()
    hold = true
    const unlocking = service.unlock(secretPort(''))
    await vi.waitFor(() => expect(answer).toBeDefined())
    service.lock()
    answer!()
    await expect(unlocking).rejects.toThrow('cancelled')
    expect(service.status()).toMatchObject({ managedWallets: 'locked' })
    await expect((async () => sign(service, wallet.id))()).rejects.toThrow('locked')

    hold = false
    await service.unlock(secretPort(''))
    await expect(sign(service, wallet.id)).resolves.toMatch(/^0x/)
  })

  it('forgets a prepared import once it is cancelled or the wallets are locked', async () => {
    const { service } = await start(await directory())
    await importWallet(service)
    const signer = service['signer']!
    const cancelled = await service.prepareImport('evm', 'mnemonic', secretPort(PHRASE))
    expect(service.cancelImport(cancelled.token)).toBe(true)
    const locked = await service.prepareImport('evm', 'mnemonic', secretPort(PHRASE))
    service.lock()
    await service.unlock(secretPort(''))
    const wallet = { ...service.list()[0]!, id: 'another' }
    for (const { token } of [cancelled, locked]) {
      await expect(signer.addImport(token, wallet)).rejects.toThrow('not waiting for confirmation')
      await expect(service.confirmImport(token, details)).rejects.toThrow('expired')
    }
  })

  it('refuses an import described with another address than its secret has', async () => {
    const path = await directory()
    const { service } = await start(path)
    const wallet = await importWallet(service)
    const prepared = await service.prepareImport('evm', 'mnemonic', secretPort(PHRASE))
    await expect(service['signer']!.addImport(prepared.token, {
      ...wallet, id: 'another', publicAddress: '0x0000000000000000000000000000000000000001'
    })).rejects.toThrow('does not match its recovery material')
    expect(await readFile(join(path, 'vault.json'), 'utf8')).not.toContain('another')
  })
})

describe('the wallet signer’s messages', () => {
  it('answer only the operations offered, not what every object has', async () => {
    const listeners: Array<(message: unknown) => void> = []
    const answers: unknown[] = []
    const port: WalletSignerPort = { postMessage: (message) => { answers.push(message) }, onMessage: (listener) => { listeners.push(listener) } }
    connectWalletSignerRpc(port, { known: async () => 'yes' }, (failure) => new Error(failure.message))
    for (const [id, operation] of ['known', 'constructor', 'toString', '__proto__'].entries()) listeners[0]!({ type: 'call', id, operation, input: null })
    await vi.waitFor(() => expect(answers).toHaveLength(4))
    const failure = { message: 'Unknown wallet signer operation' }
    expect(answers).toEqual(expect.arrayContaining([
      { type: 'result', id: 0, value: 'yes' }, ...[1, 2, 3].map((id) => ({ type: 'failure', id, failure }))
    ]))
  })
})
