import { describe, expect, it } from 'vitest'
import { recoverMessageAddress } from 'viem'
import { TronWeb } from 'tronweb'
import {
  deriveWalletAccount,
  generateWalletRecovery,
  signWalletMessage,
  signWalletTransaction
} from '../src/main/wallet/signer/accounts.js'
import { validateWatchOnlyWalletAddress } from '../src/main/wallet/watch-only-address.js'
import type { WalletChainFamily, WalletDescriptor } from '../src/shared/wallet.js'

const mnemonic = Buffer.from('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about')

const ADDRESSES: Record<WalletChainFamily, string> = {
  evm: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94',
  solana: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk',
  tron: 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH'
}
const secret = () => ({ format: 'mnemonic' as const, material: Buffer.from(mnemonic) })
const wallet = (chainFamily: WalletChainFamily): WalletDescriptor => ({
  id: 'wallet-1', name: 'Wallet', kind: 'managed', chainFamily, publicAddress: ADDRESSES[chainFamily],
  network: { id: '1', name: 'Local', environment: 'local', rpcUrl: 'http://127.0.0.1:8545' },
  capabilities: ['read', 'sign', 'send'], workspaceIds: [], policyIds: [], recoveryConfirmed: true,
  createdAt: '2026-12-23T12:00:00.000Z', updatedAt: '2026-12-23T12:00:00.000Z'
})

describe('wallet chain accounts', () => {
  it.each(['evm', 'solana', 'tron'] as const)('generates a chain-specific %s recovery phrase and valid address', async (chainFamily) => {
    const generated = await generateWalletRecovery(chainFamily)
    try {
      expect(generated.secret.format).toBe('mnemonic')
      expect(generated.secret.material.toString('utf8').trim().split(/\s+/)).toHaveLength(12)
      expect(validateWatchOnlyWalletAddress(chainFamily, generated.publicAddress)).toBe(true)
      const derived = await deriveWalletAccount(chainFamily, generated.secret)
      expect(derived.publicAddress).toBe(generated.publicAddress)
    } finally {
      generated.secret.material.fill(0)
    }
  })

  it('uses separate standard derivation paths for EVM, Solana, and Tron', async () => {
    const accounts = await Promise.all((['evm', 'solana', 'tron'] as const).map(async (chainFamily) => {
      const account = await deriveWalletAccount(chainFamily, { format: 'mnemonic', material: mnemonic })
      return [chainFamily, account.publicAddress] as const
    }))

    expect(Object.fromEntries(accounts)).toEqual(ADDRESSES)
  })

  it.each([
    ['evm', '0x0000000000000000000000000000000000000001', true],
    ['evm', '0x1234', false],
    ['solana', 'HAgk14JpMQLgt6rVgv1BHPVxCV7zjTVBqBo5uR4J4qfJ', true],
    ['solana', 'not-solana', false],
    ['tron', 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', true],
    ['tron', '0x0000000000000000000000000000000000000001', false]
  ] as const)('validates %s watch-only address %s', (chainFamily, address, expected) => {
    expect(validateWatchOnlyWalletAddress(chainFamily, address)).toBe(expected)
  })

  it('imports raw private keys and derives the same public accounts', async () => {
    for (const chainFamily of ['evm', 'solana', 'tron'] as const) {
      const fromMnemonic = await deriveWalletAccount(chainFamily, { format: 'mnemonic', material: mnemonic })
      const fromPrivateKey = await deriveWalletAccount(chainFamily, {
        format: 'private-key',
        material: fromMnemonic.privateKey
      })
      expect(fromPrivateKey.publicAddress).toBe(fromMnemonic.publicAddress)
      fromMnemonic.privateKey.fill(0)
      fromPrivateKey.privateKey.fill(0)
    }
  })

  it.each(['evm', 'solana', 'tron'] as const)('sanitizes invalid %s secret errors', async (chainFamily) => {
    const marker = 'do-not-echo-secret'
    await expect(deriveWalletAccount(chainFamily, {
      format: 'private-key',
      material: Buffer.from(marker)
    })).rejects.toThrow('Invalid wallet recovery material')
    await deriveWalletAccount(chainFamily, {
      format: 'private-key',
      material: Buffer.from(marker)
    }).catch((error: Error) => expect(error.message).not.toContain(marker))
  })

  it('signs EVM messages with the expected account', async () => {
    const signature = await signWalletMessage(wallet('evm'), secret(), { kind: 'message', message: Buffer.from('hello wallet') })
    await expect(recoverMessageAddress({ message: { raw: '0x68656c6c6f2077616c6c6574' }, signature: signature as `0x${string}` }))
      .resolves.toBe(ADDRESSES.evm)
  })

  it('signs Solana messages with an Ed25519 signature', async () => {
    const signature = await signWalletMessage(wallet('solana'), secret(), { kind: 'message', message: Buffer.from('hello wallet') })
    expect(Buffer.from(signature, 'base64')).toHaveLength(64)
  })

  it('signs Tron messages recoverable to the expected account', async () => {
    const signature = await signWalletMessage(wallet('tron'), secret(), { kind: 'message', message: Buffer.from('hello wallet') })
    const tron = new TronWeb({ fullHost: 'http://127.0.0.1:9090' })
    await expect(tron.trx.verifyMessageV2(Buffer.from('hello wallet'), signature)).resolves.toBe(ADDRESSES.tron)
  })

  it('refuses to sign when the wallet’s address does not match its secret, and overwrites the secret and message', async () => {
    const used = secret()
    const message = Buffer.from('hello')
    await expect(signWalletMessage(
      { ...wallet('evm'), publicAddress: '0x0000000000000000000000000000000000000001' }, used, { kind: 'message', message }
    )).rejects.toThrow('Wallet signing account mismatch')
    expect(used.material.every((value) => value === 0)).toBe(true)
    expect(message.every((value) => value === 0)).toBe(true)
  })

  it.each([
    ['another chain', { chainFamily: 'tron' as const, signer: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94' }],
    ['another account', { chainFamily: 'evm' as const, signer: '0x0000000000000000000000000000000000000001' }]
  ])('refuses a transaction for %s', async (_name, transaction) => {
    await expect(signWalletTransaction(wallet('evm'), secret(), { ...transaction, networkId: '1', raw: {}, decoded: {} as never }))
      .rejects.toThrow('Transaction signer does not match the selected wallet')
  })

  it('does not accept an address for a different chain family', () => {
    const addresses: Record<WalletChainFamily, string> = {
      evm: '0x0000000000000000000000000000000000000001',
      solana: 'HAgk14JpMQLgt6rVgv1BHPVxCV7zjTVBqBo5uR4J4qfJ',
      tron: 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH'
    }
    expect(validateWatchOnlyWalletAddress('evm', addresses.tron)).toBe(false)
    expect(validateWatchOnlyWalletAddress('solana', addresses.evm)).toBe(false)
    expect(validateWatchOnlyWalletAddress('tron', addresses.solana)).toBe(false)
  })
})
