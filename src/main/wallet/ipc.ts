import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import {
  WalletChainFamilySchema, WalletCreateInputSchema, WalletImportDetailsSchema, WalletPolicySchema,
  WalletSecretFormatSchema, WalletUpdateInputSchema, WalletWatchOnlyInputSchema,
  type WalletCreateInput, type WalletDescriptor, type WalletProviderRequest, type WalletServiceStatus
} from '../../shared/wallet.js'
import type { WalletBroker } from './broker.js'
import type { WalletBrokerContext } from './broker/broker-types.js'
import type { WalletService } from './service.js'
import type { WalletSecretPort } from './signer-rpc.js'
import { LocalizedError } from '../localized-error.js'
import { WALLETS_IPC } from '../../shared/ipc/wallets.js'
import { WALLET_PROVIDER_IPC } from '../../shared/ipc/wallet-provider.js'

type WalletIpcService = Pick<WalletService,
  'list' | 'setupPassphrase' | 'unlock' | 'prepareImport' | 'confirmImport' |
  'cancelImport' | 'addWatchOnly' | 'auditHistory'
> & {
  policies: Pick<WalletService['policies'], 'list'>
  permissions: Pick<WalletService['permissions'], 'list'>
}
type WalletIpcBroker = Pick<WalletBroker,
  'providerRequest' | 'lock' | 'updateWallet' | 'removeWallet' | 'setPolicy' |
  'removePolicy' | 'revokePermission' | 'listPending' | 'approve' | 'reject'
>

interface WalletIpcHost {
  assertMainShellSender: SenderCheck
  isMainShellSender(event: IpcMainEvent): boolean
  assertWalletPageSender(event: IpcMainInvokeEvent): WalletBrokerContext
  service(): WalletIpcService | null
  broker(): WalletIpcBroker | null
  status(): WalletServiceStatus
  generateWallet(input: WalletCreateInput, phraseId: string, phrase: WalletSecretPort): Promise<WalletDescriptor>
}

function walletIdentifier(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() !== value || value.length < 1 || value.length > 128) {
    throw new TypeError(`Invalid ${label}`)
  }
  return value
}

/** Services are looked up per request; the recovery confirmation stays with the main window. */
export function registerWalletIpc(ipcMain: Pick<TypedIpcMain, 'handle' | 'on'>, host: WalletIpcHost): void {
  const requireWalletService = (): WalletIpcService => {
    const service = host.service()
    if (!service) throw new LocalizedError('appErrors.wallet.serviceUnavailable')
    return service
  }
  const requireWalletBroker = (): WalletIpcBroker => {
    const broker = host.broker()
    // The broker exists whenever the service does, so a person reads that the wallet service is unavailable.
    if (!broker) throw new LocalizedError('appErrors.wallet.serviceUnavailable', undefined, { message: 'Wallet broker is unavailable' })
    return broker
  }
  /** The ports the main window sent for secrets, each until the call that names it, which the window sends next. */
  const secretPorts = new Map<string, WalletSecretPort>()
  /** Gives a call the port it names to pass on to the signer, and closes main's end of it after. */
  const withSecretPort = async <Result>(id: unknown, use: (port: WalletSecretPort, id: string) => Promise<Result>): Promise<Result> => {
    const portId = walletIdentifier(id, 'wallet secret identifier')
    const port = secretPorts.get(portId)
    secretPorts.delete(portId)
    if (!port) throw new Error('Wallet secret is unavailable')
    try {
      return await use(port, portId)
    } finally {
      port.close()
    }
  }
  ipcMain.on(WALLETS_IPC.secretPort, host.isMainShellSender, (event, id: unknown) => {
    const [port] = event.ports
    if (port) secretPorts.set(walletIdentifier(id, 'wallet secret identifier'), port)
  })
  // The broker parses the request itself, so a website's malformed one gets the broker's sanitized error.
  ipcMain.handle(WALLET_PROVIDER_IPC.request, (event) => { host.assertWalletPageSender(event) }, (event, input: unknown) => (
    requireWalletBroker().providerRequest(host.assertWalletPageSender(event), input as WalletProviderRequest)
  ))
  ipcMain.handle(WALLETS_IPC.status, host.assertMainShellSender, () => {
    return host.status()
  })
  ipcMain.handle(WALLETS_IPC.list, host.assertMainShellSender, () => {
    return host.service()?.list() ?? []
  })
  ipcMain.handle(WALLETS_IPC.setupPassphrase, host.assertMainShellSender, (_event, passphraseId: unknown) => {
    return withSecretPort(passphraseId, (passphrase) => requireWalletService().setupPassphrase(passphrase))
  })
  ipcMain.handle(WALLETS_IPC.unlock, host.assertMainShellSender, (_event, passphraseId: unknown) => {
    return withSecretPort(passphraseId, (passphrase) => requireWalletService().unlock(passphrase))
  })
  ipcMain.handle(WALLETS_IPC.lock, host.assertMainShellSender, async () => {
    return requireWalletBroker().lock()
  })
  ipcMain.handle(WALLETS_IPC.generate, host.assertMainShellSender, (_event, input: unknown, phraseId: unknown) => {
    return withSecretPort(phraseId, async (phrase, id) => host.generateWallet(WalletCreateInputSchema.parse(input), id, phrase))
  })
  ipcMain.handle(WALLETS_IPC.prepareImport, host.assertMainShellSender, (_event, chainFamily: unknown, format: unknown, materialId: unknown) => {
    return withSecretPort(materialId, async (material) => requireWalletService().prepareImport(
      WalletChainFamilySchema.parse(chainFamily),
      WalletSecretFormatSchema.parse(format),
      material
    ))
  })
  ipcMain.handle(WALLETS_IPC.confirmImport, host.assertMainShellSender, (_event, token: unknown, details: unknown) => {
    return requireWalletService().confirmImport(walletIdentifier(token, 'wallet import token'), WalletImportDetailsSchema.parse(details))
  })
  ipcMain.handle(WALLETS_IPC.cancelImport, host.assertMainShellSender, (_event, token: unknown) => {
    return requireWalletService().cancelImport(walletIdentifier(token, 'wallet import token'))
  })
  ipcMain.handle(WALLETS_IPC.addWatchOnly, host.assertMainShellSender, (_event, input: unknown) => {
    return requireWalletService().addWatchOnly(WalletWatchOnlyInputSchema.parse(input))
  })
  ipcMain.handle(WALLETS_IPC.update, host.assertMainShellSender, (_event, walletId: unknown, changes: unknown) => {
    return requireWalletBroker().updateWallet(walletIdentifier(walletId, 'wallet identifier'), WalletUpdateInputSchema.parse(changes))
  })
  ipcMain.handle(WALLETS_IPC.remove, host.assertMainShellSender, (_event, walletId: unknown) => {
    return requireWalletBroker().removeWallet(walletIdentifier(walletId, 'wallet identifier'))
  })
  ipcMain.handle(WALLETS_IPC.listPolicies, host.assertMainShellSender, (_event, walletId?: unknown) => {
    return host.service()?.policies.list(walletId === undefined ? undefined : walletIdentifier(walletId, 'wallet identifier')) ?? []
  })
  ipcMain.handle(WALLETS_IPC.setPolicy, host.assertMainShellSender, (_event, input: unknown) => {
    return requireWalletBroker().setPolicy(WalletPolicySchema.parse(input))
  })
  ipcMain.handle(WALLETS_IPC.removePolicy, host.assertMainShellSender, (_event, policyId: unknown) => {
    return requireWalletBroker().removePolicy(walletIdentifier(policyId, 'wallet policy identifier'))
  })
  ipcMain.handle(WALLETS_IPC.listPermissions, host.assertMainShellSender, () => {
    return host.service()?.permissions.list() ?? []
  })
  ipcMain.handle(WALLETS_IPC.revokePermission, host.assertMainShellSender, (_event, permissionId: unknown) => {
    return requireWalletBroker().revokePermission(walletIdentifier(permissionId, 'wallet permission identifier'))
  })
  ipcMain.handle(WALLETS_IPC.listRequests, host.assertMainShellSender, () => {
    return host.broker()?.listPending() ?? []
  })
  ipcMain.handle(WALLETS_IPC.approveRequest, host.assertMainShellSender, (_event, requestId: unknown) => {
    return requireWalletBroker().approve(walletIdentifier(requestId, 'wallet request identifier'))
  })
  ipcMain.handle(WALLETS_IPC.rejectRequest, host.assertMainShellSender, (_event, requestId: unknown) => {
    return requireWalletBroker().reject(walletIdentifier(requestId, 'wallet request identifier'))
  })
  ipcMain.handle(WALLETS_IPC.auditHistory, host.assertMainShellSender, () => {
    return host.service()?.auditHistory() ?? []
  })
}
