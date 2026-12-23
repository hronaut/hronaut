import type { HronautWalletsApi } from '../../shared/types.js'
import type {
  WalletCreateInput,
  WalletDescriptor,
  WalletImportDetails,
  WalletPolicy,
  WalletSecretFormat,
  WalletUpdateInput,
  WalletWatchOnlyInput
} from '../../shared/wallet.js'
import { WALLETS_IPC } from '../../shared/ipc/wallets.js'
import { invoke, sendPort, subscribe } from './ipc.js'

type RecoveryPhraseListener = Parameters<HronautWalletsApi['onRecoveryPhrase']>[0]
const recoveryPhraseListeners = new Set<RecoveryPhraseListener>()

/**
 * Makes a call that names, by ID, a channel whose other end main passes on to the signer process, so what goes over it
 * never reaches main. Main gets the port before the call, as a window's messages arrive in order.
 */
async function withSecretPort<Result>(use: (port: MessagePort, id: string) => Promise<Result>): Promise<Result> {
  const { port1, port2 } = new MessageChannel()
  const id = crypto.randomUUID()
  sendPort(WALLETS_IPC.secretPort, port2, id)
  try {
    return await use(port1, id)
  } finally {
    port1.close()
  }
}

/** Makes a call whose secret, what the person typed, goes to the signer process alone. */
function withSecret<Result>(secret: string, call: (id: string) => Promise<Result>): Promise<Result> {
  return withSecretPort((port, id) => {
    port.postMessage(new TextEncoder().encode(secret))
    return call(id)
  })
}

function publishRecoveryPhrase(...phrase: Parameters<RecoveryPhraseListener>): void {
  for (const listener of recoveryPhraseListeners) listener(...phrase)
}

/** Generates a wallet whose recovery phrase the signer process sends here, for the dialog main asks to show it. */
function generate(input: WalletCreateInput): Promise<WalletDescriptor> {
  return withSecretPort(async (port, id) => {
    port.onmessage = ({ data }) => publishRecoveryPhrase(id, String(data))
    try {
      return await invoke(WALLETS_IPC.generate, input, id)
    } finally {
      publishRecoveryPhrase(id, null)
    }
  })
}

/** window.hronautWallets: the agent wallets, which main answers for the main window only. */
export const walletsApi: HronautWalletsApi = {
  status: () => invoke(WALLETS_IPC.status),
  list: () => invoke(WALLETS_IPC.list),
  setupPassphrase: (passphrase: string) => withSecret(passphrase, (id) => invoke(WALLETS_IPC.setupPassphrase, id)),
  unlock: (passphrase: string) => withSecret(passphrase, (id) => invoke(WALLETS_IPC.unlock, id)),
  lock: () => invoke(WALLETS_IPC.lock),
  generate,
  onRecoveryPhrase: (listener) => {
    recoveryPhraseListeners.add(listener)
    return () => { recoveryPhraseListeners.delete(listener) }
  },
  prepareImport: (chainFamily: WalletDescriptor['chainFamily'], format: WalletSecretFormat, recoveryMaterial: string) =>
    withSecret(recoveryMaterial, (id) => invoke(WALLETS_IPC.prepareImport, chainFamily, format, id)),
  confirmImport: (token: string, details: WalletImportDetails) => invoke(WALLETS_IPC.confirmImport, token, details),
  cancelImport: (token: string) => invoke(WALLETS_IPC.cancelImport, token),
  addWatchOnly: (input: WalletWatchOnlyInput) => invoke(WALLETS_IPC.addWatchOnly, input),
  update: (walletId: string, changes: WalletUpdateInput) => invoke(WALLETS_IPC.update, walletId, changes),
  remove: (walletId: string) => invoke(WALLETS_IPC.remove, walletId),
  listPolicies: (walletId?: string) => invoke(WALLETS_IPC.listPolicies, walletId),
  setPolicy: (policy: WalletPolicy) => invoke(WALLETS_IPC.setPolicy, policy),
  removePolicy: (policyId: string) => invoke(WALLETS_IPC.removePolicy, policyId),
  listPermissions: () => invoke(WALLETS_IPC.listPermissions),
  revokePermission: (permissionId: string) => invoke(WALLETS_IPC.revokePermission, permissionId),
  listRequests: () => invoke(WALLETS_IPC.listRequests),
  approveRequest: (requestId: string) => invoke(WALLETS_IPC.approveRequest, requestId),
  rejectRequest: (requestId: string) => invoke(WALLETS_IPC.rejectRequest, requestId),
  auditHistory: () => invoke(WALLETS_IPC.auditHistory),
  onChanged: (listener) => subscribe(WALLETS_IPC.changed, (wallets) => listener(wallets)),
  onStatusChanged: (listener) => subscribe(WALLETS_IPC.statusChanged, (status) => listener(status)),
  onRequestsChanged: (listener) => subscribe(WALLETS_IPC.requestsChanged, (requests) => listener(requests))
}
