import type { WalletDescriptor } from '../../../shared/wallet.js'
import type { WalletSafeStorage } from '../key-provider.js'
import type { WalletSignerOperations, WalletVaultLocation } from '../signer-protocol.js'
import { deriveWalletAccount, generateWalletRecovery, signWalletMessage, signWalletTransaction } from './accounts.js'
import { PassphraseWalletKeyWrapper, SafeStorageWalletKeyWrapper } from './key-wrappers.js'
import { WalletVault, type WalletSecret } from './vault.js'
import { DEFAULT_WALLET_ARGON2_PARAMETERS } from './crypto.js'

interface WalletSignerDependencies {
  safeStorage: Pick<WalletSafeStorage, 'encryptStringAsync' | 'decryptStringAsync'>
  /** A test passes its own. */
  signTransaction?: typeof signWalletTransaction
}

/**
 * The signer process's side of the protocol: the vault, imports waiting for the person's confirmation, and signing.
 * Main decides what may be signed; this holds the keys and signs only with a wallet whose recovery is confirmed.
 */
export function createWalletSigner({ safeStorage, signTransaction = signWalletTransaction }: WalletSignerDependencies): WalletSignerOperations {
  let vault: WalletVault | undefined
  let lockGeneration = 0
  let openings: Promise<unknown> = Promise.resolve()
  const imports = new Map<string, WalletSecret & Pick<WalletDescriptor, 'chainFamily' | 'publicAddress'>>()

  const newVault = ({ path, mode }: WalletVaultLocation): WalletVault => new WalletVault(path, mode === 'passphrase'
    ? new PassphraseWalletKeyWrapper(DEFAULT_WALLET_ARGON2_PARAMETERS)
    : new SafeStorageWalletKeyWrapper(safeStorage))

  const openVault = (): WalletVault => {
    if (!vault || vault.isLocked()) throw new Error('Wallet vault is locked')
    return vault
  }

  /**
   * Runs what leaves the vault unlocked once the opening before it is done, so none finds a vault half loaded.
   * A lock asked for since the call wins over it.
   */
  const unlocking = <Result>(open: () => Promise<Result>): Promise<Result> => {
    const generation = lockGeneration
    const opening = openings.then(async () => {
      if (generation === lockGeneration) {
        const opened = await open()
        if (generation === lockGeneration) return opened
        vault?.lock()
      }
      throw new Error('Wallet vault unlock was cancelled')
    })
    openings = opening.catch(() => undefined)
    return opening
  }

  const discardImport = (token: string): void => {
    imports.get(token)?.material.fill(0)
    imports.delete(token)
  }

  const secretToSign = async (walletId: string): Promise<{ wallet: WalletDescriptor; secret: WalletSecret }> => {
    const opened = openVault()
    const wallet = opened.list().find((entry) => entry.id === walletId)
    if (!wallet) throw new Error('Wallet not found')
    if (!wallet.recoveryConfirmed) throw new Error('Wallet recovery material must be confirmed before signing')
    return { wallet, secret: await opened.secret(walletId) }
  }

  return {
    async initialize({ authority, passphrase, ...location }) {
      try {
        await unlocking(async () => {
          const created = newVault(location)
          vault = created
          try {
            await created.initialize(passphrase, authority)
          } catch (error) {
            vault = undefined
            throw error
          }
        })
      } finally {
        passphrase?.fill(0)
      }
    },
    async unlock({ passphrase, ...location }) {
      try {
        return await unlocking(async () => {
          const known = vault
          const opening = known ?? newVault(location)
          vault = opening
          try {
            // Loading a vault that secure storage protects unlocks it too.
            if (!known) await opening.load()
            if (opening.isLocked()) await opening.unlock(passphrase)
          } catch (error) {
            // The next unlock reads the file again.
            if (!known) vault = undefined
            throw error
          }
          return opening.list()
        })
      } finally {
        passphrase?.fill(0)
      }
    },
    async lock() {
      lockGeneration += 1
      vault?.lock()
      for (const token of [...imports.keys()]) discardImport(token)
    },
    async generate(draft) {
      const opened = openVault()
      const { publicAddress, secret } = await generateWalletRecovery(draft.chainFamily)
      try {
        const wallet = await opened.add({ ...draft, publicAddress }, secret)
        return { wallet, recoveryMaterial: secret.material.toString('utf8') }
      } finally {
        secret.material.fill(0)
      }
    },
    async prepareImport({ token, chainFamily, format, material }) {
      openVault()
      const generation = lockGeneration
      const secret = { format, material: Buffer.from(material) }
      material.fill(0)
      try {
        const { publicAddress, privateKey } = await deriveWalletAccount(chainFamily, secret)
        privateKey.fill(0)
        if (generation !== lockGeneration) throw new Error('Wallet vault is locked')
        imports.set(token, { ...secret, chainFamily, publicAddress })
        return { publicAddress }
      } catch (error) {
        secret.material.fill(0)
        throw error
      }
    },
    async addImport({ token, wallet }) {
      const pending = imports.get(token)
      if (!pending) throw new Error('Wallet import is not waiting for confirmation')
      imports.delete(token)
      try {
        if (pending.chainFamily !== wallet.chainFamily || pending.publicAddress !== wallet.publicAddress) {
          throw new Error('Wallet import does not match its recovery material')
        }
        return await openVault().add(wallet, { format: pending.format, material: pending.material })
      } finally {
        pending.material.fill(0)
      }
    },
    async discardImport(token) {
      discardImport(token)
    },
    replaceDescriptor: async (wallet) => openVault().updateDescriptor(wallet.id, () => wallet),
    remove: async (walletId) => openVault().remove(walletId),
    readAuthority: async () => openVault().readAuthorityState(),
    replaceAuthority: async (authority) => openVault().replaceEncryptedAuthorityState(authority),
    async signMessage({ walletId, input }) {
      const { wallet, secret } = await secretToSign(walletId)
      return signWalletMessage(wallet, secret, input)
    },
    async signTransaction({ walletId, transaction }) {
      const { wallet, secret } = await secretToSign(walletId)
      try {
        return await signTransaction(wallet, secret, transaction)
      } finally {
        secret.material.fill(0)
      }
    }
  }
}
