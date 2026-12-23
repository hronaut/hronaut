import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  assertWalletNetworkForChainFamily,
  isWalletTokenMethod,
  WalletCreateInputSchema,
  WalletImportDetailsSchema,
  WALLET_DISABLED_REASONS,
  WalletPolicySchema,
  WalletUpdateInputSchema,
  WalletWatchOnlyInputSchema,
  walletAllowsWorkspace,
  type WalletCreateInput,
  type WalletDescriptor,
  type WalletImportDetails,
  type WalletPolicy,
  type WalletSecretFormat,
  type WalletServiceStatus,
  type WalletUpdateInput,
  type WalletWatchOnlyInput
} from '../../shared/wallet.js'
import { WalletApprovalStore } from './approvals.js'
import { WalletAuditStore, type WalletAuditEntry } from './audit.js'
import { emptyWalletAuthorityState, encodeWalletAuthorityState, WalletAuthorityPersistence } from './authority-state.js'
import type { WalletNormalizedTransaction } from './adapters/types.js'
import { resolveWalletVaultProtection, type WalletSafeStorage, type WalletVaultProtection } from './key-provider.js'
import { WalletPermissionStore } from './permissions.js'
import { isMainnetAgentAutomationPolicy, isMainnetWebsiteSignInPolicy, isWalletNetworkEligibleForAutomation } from './policy.js'
import { WalletPolicyStore } from './policy-store.js'
import { WalletPolicyUsageStore } from './policy-usage.js'
import { WalletSignerClient, type WalletSignerProcess } from './signer-client.js'
import type { WalletMessageSigningInput } from './signer-protocol.js'
import { readWalletVaultOutline } from './vault-file.js'
import { validateWatchOnlyWalletAddress } from './watch-only-address.js'
import { WalletWatchOnlyStore } from './watch-only-store.js'
import { LocalizedError } from '../localized-error.js'

const IMPORT_CONFIRMATION_TTL_MS = 5 * 60_000

interface PendingImport {
  chainFamily: WalletDescriptor['chainFamily']
  publicAddress: string
  expiresAt: number
}

export interface WalletPreparedImport {
  token: string
  chainFamily: WalletDescriptor['chainFamily']
  publicAddress: string
  expiresAt: string
}

export interface WalletGeneratedResult {
  wallet: WalletDescriptor
  recoveryMaterial: string
}

declare const signingAuthorizationBrand: unique symbol
export type WalletSigningAuthorization = object & { readonly [signingAuthorizationBrand]: true }

interface SigningAuthorizationRecord {
  walletId: string
  requestId: string
  approvalHash: string
  expiresAt: number
  vaultEpoch: number
}

export interface WalletServiceOptions {
  directory: string
  platform: NodeJS.Platform
  safeStorage: WalletSafeStorage
  /** Starts the process that holds the wallets' keys. */
  startSigner: () => WalletSignerProcess
  /** That process ended on its own, which locked the wallets. */
  onSignerStopped?: () => void
  now?: () => Date
  onChanged?: (wallets: WalletDescriptor[]) => void
  onStatusChanged?: (status: WalletServiceStatus) => void
  warn?: (message: string) => void
}

function cloneWallet(wallet: WalletDescriptor): WalletDescriptor {
  return structuredClone(wallet)
}

function uniqueWorkspaceIds(values: readonly string[]): string[] {
  return [...new Set(values)]
}

export class WalletService {
  readonly approvals: WalletApprovalStore
  readonly audit: WalletAuditStore
  readonly authority: WalletAuthorityPersistence
  readonly permissions: WalletPermissionStore
  readonly policies: WalletPolicyStore
  readonly policyUsage: WalletPolicyUsageStore
  readonly watchOnly: WalletWatchOnlyStore
  private readonly vaultPath: string
  private signer: WalletSignerClient | undefined
  private opening: Promise<void> | undefined
  private protection: WalletVaultProtection | undefined
  private statusValue: WalletServiceStatus = {
    managedWallets: 'disabled', backend: 'uninitialized', watchOnlyAvailable: true, reason: WALLET_DISABLED_REASONS.notInitialized
  }
  private readonly imports = new Map<string, PendingImport>()
  private readonly importExpiryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private signingAuthorizations = new WeakMap<object, SigningAuthorizationRecord>()
  private vaultEpoch = 0

  constructor(private readonly options: WalletServiceOptions) {
    this.vaultPath = join(options.directory, 'vault.json')
    this.approvals = new WalletApprovalStore(join(options.directory, 'requests.json'))
    this.audit = new WalletAuditStore(join(options.directory, 'audit.jsonl'))
    this.authority = new WalletAuthorityPersistence(() => {
      if (!this.signer) throw new LocalizedError('appErrors.wallet.vaultUnavailable')
      return this.signer
    })
    this.permissions = new WalletPermissionStore(this.authority)
    this.policies = new WalletPolicyStore(this.authority)
    this.policyUsage = new WalletPolicyUsageStore(this.authority)
    this.watchOnly = new WalletWatchOnlyStore(join(options.directory, 'watch-only.json'))
  }

  async initialize(): Promise<void> {
    await mkdir(this.options.directory, { recursive: true, mode: 0o700 })
    const storeResults = await Promise.allSettled([
      this.watchOnly.load(), this.approvals.load(this.now()), this.audit.verify()
    ])
    const failedStore = storeResults.find((result) => result.status === 'rejected')
    if (failedStore?.status === 'rejected') throw failedStore.reason

    const outline = existsSync(this.vaultPath) ? await readWalletVaultOutline(this.vaultPath) : undefined
    const persistedProtection = outline?.mode
    const wallets = outline?.wallets ?? []
    const detectedProtection = await resolveWalletVaultProtection(
      this.options.platform,
      this.options.safeStorage,
      this.options.warn
    )
    if (persistedProtection === 'passphrase') {
      this.protection = { mode: 'passphrase-required', backend: 'unknown' }
      this.signer = this.signerFor('passphrase', wallets)
      this.statusValue = { managedWallets: 'locked', backend: 'passphrase', watchOnlyAvailable: true }
    } else if (persistedProtection === 'safe-storage' && detectedProtection.mode !== 'safe-storage') {
      this.protection = detectedProtection
      this.statusValue = {
        managedWallets: 'disabled', backend: detectedProtection.backend, watchOnlyAvailable: true,
        reason: WALLET_DISABLED_REASONS.secureStorageUnavailable
      }
    } else if (detectedProtection.mode === 'safe-storage') {
      this.protection = detectedProtection
      this.signer = this.signerFor('safe-storage', wallets)
      // Without a wallet there is no key to hold and no permission to read, so the signer starts with the first one.
      if (wallets.length || this.watchOnly.list().length) await this.openVault()
      this.statusValue = { managedWallets: 'ready', backend: detectedProtection.backend, watchOnlyAvailable: true }
    } else if (detectedProtection.mode === 'passphrase-required') {
      this.protection = detectedProtection
      this.signer = this.signerFor('passphrase', [])
      this.statusValue = { managedWallets: 'passphrase-setup-required', backend: detectedProtection.backend, watchOnlyAvailable: true }
    } else {
      this.protection = detectedProtection
      this.statusValue = {
        managedWallets: 'disabled', backend: detectedProtection.backend, watchOnlyAvailable: true,
        reason: WALLET_DISABLED_REASONS.noBackend
      }
    }
    this.publish()
  }

  status(): WalletServiceStatus {
    return structuredClone(this.statusValue)
  }

  list(): WalletDescriptor[] {
    return [...(this.signer?.list() ?? []), ...this.watchOnly.list()]
      .map(cloneWallet)
      .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id))
  }

  async setupPassphrase(passphrase: string): Promise<WalletServiceStatus> {
    if (this.statusValue.managedWallets !== 'passphrase-setup-required' || !this.signer) throw new LocalizedError('appErrors.wallet.passphraseSetupUnavailable')
    const bytes = this.passphraseBytes(passphrase)
    try {
      await this.openVault(bytes)
      this.statusValue = { managedWallets: 'ready', backend: this.statusValue.backend, watchOnlyAvailable: true }
      await this.audit.append('vault-configured', { protection: 'argon2id-passphrase' }, this.now().toISOString())
      this.publish()
      return this.status()
    } finally {
      bytes.fill(0)
    }
  }

  async unlock(passphrase: string): Promise<WalletServiceStatus> {
    if (this.statusValue.managedWallets !== 'locked' || !this.signer) throw new LocalizedError('appErrors.wallet.vaultNotLocked')
    const bytes = this.protection?.mode === 'passphrase-required'
      ? this.passphraseBytes(passphrase)
      : undefined
    try {
      await this.openVault(bytes)
      this.statusValue = { managedWallets: 'ready', backend: this.statusValue.backend, watchOnlyAvailable: true }
      this.publish()
      return this.status()
    } finally {
      bytes?.fill(0)
    }
  }

  lock(): void {
    this.vaultEpoch += 1
    this.signer?.lock()
    this.signingAuthorizations = new WeakMap()
    this.clearAuthorityStores()
    if (this.signer && this.statusValue.managedWallets === 'ready' && existsSync(this.vaultPath)) {
      this.statusValue = { managedWallets: 'locked', backend: this.statusValue.backend, watchOnlyAvailable: true }
    }
    this.clearPendingImports()
    this.publish()
  }

  async generate(input: WalletCreateInput): Promise<WalletGeneratedResult> {
    const validated = WalletCreateInputSchema.parse(input)
    assertWalletNetworkForChainFamily(validated.chainFamily, validated.network)
    const signer = await this.readySigner()
    const now = this.now().toISOString()
    const { wallet, recoveryMaterial } = await signer.generate({
      id: randomUUID(), name: validated.name, kind: validated.dedicatedAgent ? 'agent' : 'managed',
      chainFamily: validated.chainFamily, network: validated.network,
      capabilities: ['read', 'sign', 'send'], workspaceIds: uniqueWorkspaceIds(validated.workspaceIds), policyIds: [],
      ...(validated.availableInAllWorkspaces ? { availableInAllWorkspaces: true } : {}),
      recoveryConfirmed: false, createdAt: now, updatedAt: now
    })
    await this.audit.append('wallet-created', {
      walletId: wallet.id, kind: wallet.kind, chainFamily: wallet.chainFamily, publicAddress: wallet.publicAddress
    }, now)
    this.publish()
    return { wallet, recoveryMaterial }
  }

  async confirmRecovery(walletId: string): Promise<WalletDescriptor> {
    const signer = await this.readySigner()
    const now = this.now().toISOString()
    const wallet = await signer.updateDescriptor(walletId, (descriptor) => ({ ...descriptor, recoveryConfirmed: true, updatedAt: now }))
    await this.audit.append('wallet-recovery-confirmed', { walletId }, now)
    this.publish()
    return wallet
  }

  async prepareImport(chainFamily: WalletDescriptor['chainFamily'], format: WalletSecretFormat, recoveryMaterial: string): Promise<WalletPreparedImport> {
    const signer = await this.readySigner()
    if (!recoveryMaterial || recoveryMaterial.length > 65_536) throw new LocalizedError('appErrors.wallet.recoveryMaterialInvalid')
    const material = Buffer.from(recoveryMaterial, 'utf8')
    const token = randomUUID()
    try {
      const { publicAddress } = await signer.prepareImport({ token, chainFamily, format, material })
      const expiresAt = this.now().getTime() + IMPORT_CONFIRMATION_TTL_MS
      this.imports.set(token, { chainFamily, publicAddress, expiresAt })
      const expiryTimer = setTimeout(() => this.removePendingImport(token), IMPORT_CONFIRMATION_TTL_MS)
      expiryTimer.unref()
      this.importExpiryTimers.set(token, expiryTimer)
      return { token, chainFamily, publicAddress, expiresAt: new Date(expiresAt).toISOString() }
    } catch {
      throw new LocalizedError('appErrors.wallet.recoveryMaterialMismatch')
    } finally {
      material.fill(0)
      this.expireImports()
    }
  }

  async confirmImport(token: string, details: WalletImportDetails): Promise<WalletDescriptor> {
    const signer = await this.readySigner()
    this.expireImports()
    const pending = this.imports.get(token)
    if (!pending) throw new LocalizedError('appErrors.wallet.importExpired')
    const input = WalletImportDetailsSchema.parse(details)
    assertWalletNetworkForChainFamily(pending.chainFamily, input.network)
    const now = this.now().toISOString()
    const wallet: WalletDescriptor = {
      id: randomUUID(), name: input.name, kind: input.dedicatedAgent ? 'agent' : 'imported',
      chainFamily: pending.chainFamily, publicAddress: pending.publicAddress, network: input.network,
      capabilities: ['read', 'sign', 'send'], workspaceIds: uniqueWorkspaceIds(input.workspaceIds), policyIds: [],
      ...(input.availableInAllWorkspaces ? { availableInAllWorkspaces: true } : {}),
      recoveryConfirmed: true, createdAt: now, updatedAt: now
    }
    this.takePendingImport(token)
    await signer.addImport(token, wallet)
    await this.audit.append('wallet-imported', {
      walletId: wallet.id, kind: wallet.kind, chainFamily: wallet.chainFamily, publicAddress: wallet.publicAddress
    }, now)
    this.publish()
    return cloneWallet(wallet)
  }

  cancelImport(token: string): boolean {
    return this.removePendingImport(token)
  }

  async addWatchOnly(input: WalletWatchOnlyInput): Promise<WalletDescriptor> {
    const validated = WalletWatchOnlyInputSchema.parse(input)
    assertWalletNetworkForChainFamily(validated.chainFamily, validated.network)
    if (!validateWatchOnlyWalletAddress(validated.chainFamily, validated.publicAddress)) throw new LocalizedError('appErrors.wallet.watchOnlyAddressInvalid')
    // Which sites may read the account is kept in the vault, while one is ready.
    if (this.statusValue.managedWallets === 'ready') await this.readySigner()
    const now = this.now().toISOString()
    const wallet = await this.watchOnly.add({
      id: randomUUID(), name: validated.name, kind: 'watch-only', chainFamily: validated.chainFamily,
      publicAddress: validated.publicAddress, network: validated.network, capabilities: ['read'],
      workspaceIds: uniqueWorkspaceIds(validated.workspaceIds), policyIds: [], recoveryConfirmed: true,
      ...(validated.availableInAllWorkspaces ? { availableInAllWorkspaces: true } : {}),
      createdAt: now, updatedAt: now
    })
    await this.audit.append('wallet-created', {
      walletId: wallet.id, kind: wallet.kind, chainFamily: wallet.chainFamily, publicAddress: wallet.publicAddress
    }, now)
    this.publish()
    return wallet
  }

  async update(walletId: string, changes: WalletUpdateInput): Promise<WalletDescriptor> {
    const validatedChanges = WalletUpdateInputSchema.parse(changes)
    const current = this.requireWallet(walletId)
    const name = validatedChanges.name === undefined ? current.name : validatedChanges.name
    const rpcUrl = validatedChanges.rpcUrl === undefined ? current.network.rpcUrl : validatedChanges.rpcUrl
    const rpcChanged = rpcUrl !== current.network.rpcUrl
    const workspaceIds = validatedChanges.workspaceIds === undefined
      ? current.workspaceIds
      : uniqueWorkspaceIds(validatedChanges.workspaceIds)
    const availableInAllWorkspaces = validatedChanges.availableInAllWorkspaces
      ?? current.availableInAllWorkspaces
      ?? false
    const nextScope = { workspaceIds, availableInAllWorkspaces }
    const outOfScopeWorkspaceIds = new Set([
      ...current.workspaceIds,
      ...this.approvals.list()
        .filter((record) => record.request.walletId === walletId)
        .map((record) => record.request.workspaceId),
      ...this.permissions.list()
        .filter((permission) => permission.walletId === walletId)
        .map((permission) => permission.workspaceId),
      ...this.policies.list(walletId).map((policy) => policy.workspaceId)
    ].filter((workspaceId) => !walletAllowsWorkspace(nextScope, workspaceId)))
    const detachedPolicyIds = this.policies.list(walletId)
      .filter((policy) => outOfScopeWorkspaceIds.has(policy.workspaceId))
      .map((policy) => policy.id)
    let removedPolicyCount = detachedPolicyIds.length
    const detachedActive = this.approvals.list().find((request) => (
      request.request.walletId === walletId
      && outOfScopeWorkspaceIds.has(request.request.workspaceId)
      && ['signing', 'submitted'].includes(request.status)
    ))
    if (detachedActive) throw new LocalizedError('appErrors.wallet.detachedRequestActive')
    if (rpcChanged) {
      const active = this.approvals.list().find((request) => (
        request.request.walletId === walletId && ['signing', 'submitted'].includes(request.status)
      ))
      if (active) throw new LocalizedError('appErrors.wallet.requestActive')
      await this.approvals.cancelForWallet(walletId)
      const policyIds = this.policies.list(walletId).map((policy) => policy.id)
      removedPolicyCount = policyIds.length
      for (const policyId of policyIds) await this.removePolicy(policyId)
    } else {
      for (const workspaceId of outOfScopeWorkspaceIds) {
        await this.approvals.cancelForWalletWorkspace(walletId, workspaceId)
      }
      for (const policyId of detachedPolicyIds) await this.removePolicy(policyId)
    }
    for (const workspaceId of outOfScopeWorkspaceIds) {
      await this.permissions.revokeForWalletWorkspace(walletId, workspaceId)
    }
    const now = this.now().toISOString()
    const updater = (wallet: WalletDescriptor): WalletDescriptor => {
      const { availableInAllWorkspaces: _previousScope, ...rest } = wallet
      return {
        ...rest,
        name,
        workspaceIds,
        ...(availableInAllWorkspaces ? { availableInAllWorkspaces: true } : {}),
        network: { ...wallet.network, rpcUrl },
        updatedAt: now
      }
    }
    const updated = current.kind === 'watch-only'
      ? await this.watchOnly.update(walletId, updater)
      : await (await this.readySigner()).updateDescriptor(walletId, updater)
    await this.audit.append('wallet-updated', { walletId, name, workspaceIds, availableInAllWorkspaces }, now)
    if (rpcChanged) {
      await this.audit.append('wallet-rpc-updated', {
        walletId,
        chainFamily: current.chainFamily,
        networkId: current.network.id,
        removedPolicyCount
      }, now)
    }
    this.publish()
    return updated
  }

  async remove(walletId: string): Promise<boolean> {
    const wallet = this.requireWallet(walletId)
    const active = this.approvals.list().find((request) => request.request.walletId === walletId && ['signing', 'submitted'].includes(request.status))
    if (active) throw new LocalizedError('appErrors.wallet.requestActive')
    await this.approvals.cancelForWallet(walletId)
    await this.permissions.revokeForWallet(walletId)
    const policyIds = this.policies.list(walletId).map((policy) => policy.id)
    await this.policies.removeForWallet(walletId)
    await Promise.all(policyIds.map((policyId) => this.policyUsage.remove(policyId)))
    const removed = wallet.kind === 'watch-only'
      ? await this.watchOnly.remove(walletId)
      : await (await this.readySigner()).remove(walletId)
    if (removed) {
      await this.audit.append('wallet-removed', { walletId, chainFamily: wallet.chainFamily, publicAddress: wallet.publicAddress }, this.now().toISOString())
      this.publish()
    }
    return removed
  }

  async setPolicy(input: WalletPolicy): Promise<WalletPolicy> {
    const candidate = WalletPolicySchema.parse(input)
    if (Date.parse(candidate.expiresAt) <= this.now().getTime()) {
      throw new LocalizedError('appErrors.walletPolicy.expiryPast')
    }
    const wallet = this.requireWallet(candidate.walletId)
    if (candidate.mode === 'bounded-auto' && !wallet.capabilities.includes('sign')) {
      throw new LocalizedError('appErrors.walletPolicy.signingUnsupported')
    }
    if (!walletAllowsWorkspace(wallet, candidate.workspaceId)) throw new LocalizedError('appErrors.walletPolicy.workspaceDetached')
    if (!candidate.networkIds.includes(wallet.network.id)) throw new LocalizedError('appErrors.walletPolicy.networkMissing')
    const websiteSignIn = candidate.allowWebsiteSignIn === true
    if (websiteSignIn || candidate.allowMainnetWebsiteSignIn) {
      if (candidate.mode !== 'bounded-auto') throw new LocalizedError('appErrors.walletPolicy.signInNeedsBounded')
      if (!websiteSignIn) throw new LocalizedError('appErrors.walletPolicy.mainnetSignInNeedsSignIn')
      if (wallet.chainFamily !== 'evm') throw new LocalizedError('appErrors.walletPolicy.signInEvmOnly')
      if (candidate.origins.length === 0) throw new LocalizedError('appErrors.walletPolicy.signInNeedsOrigin')
    }
    const websiteTypedData = candidate.allowWebsiteTypedData === true
    if (websiteTypedData || candidate.allowMainnetWebsiteTypedData) {
      if (!websiteTypedData) throw new LocalizedError('appErrors.walletPolicy.mainnetTypedDataNeedsTypedData')
      if (!websiteSignIn) throw new LocalizedError('appErrors.walletPolicy.typedDataNeedsSignIn')
      if (wallet.kind !== 'agent') throw new LocalizedError('appErrors.walletPolicy.typedDataNeedsAgent')
      if (wallet.network.environment === 'mainnet') {
        if (!candidate.allowMainnetWebsiteTypedData) {
          throw new LocalizedError('appErrors.walletPolicy.mainnetTypedDataNeedsSwitch')
        }
      } else if (candidate.allowMainnetWebsiteTypedData) {
        throw new LocalizedError('appErrors.walletPolicy.mainnetTypedDataMainnetOnly')
      }
    }
    if (candidate.mode === 'bounded-auto') {
      if (candidate.allowAnyTokenContract && candidate.contracts?.length) {
        throw new LocalizedError('appErrors.walletPolicy.anyTokenWithContract')
      }
      if (candidate.methods.some(isWalletTokenMethod) && !candidate.contracts?.length && candidate.allowAnyTokenContract !== true) {
        throw new LocalizedError('appErrors.walletPolicy.tokenMethodNeedsContract')
      }
      if (wallet.network.environment === 'mainnet') {
        if (wallet.chainFamily !== 'evm' || wallet.kind !== 'agent') {
          throw new LocalizedError('appErrors.walletPolicy.mainnetBypassNeedsAgent')
        }
        if ((candidate.contracts?.length ?? 0) > 1) throw new LocalizedError('appErrors.walletPolicy.mainnetBypassOneContract')
        if ((candidate.allowMainnetAgentAutomation || !websiteSignIn) && !isMainnetAgentAutomationPolicy(candidate, this.now())) {
          throw new LocalizedError('appErrors.walletPolicy.mainnetBypassLimits')
        }
        if (websiteSignIn) {
          if (!isMainnetWebsiteSignInPolicy(candidate, this.now())) {
            throw new LocalizedError('appErrors.walletPolicy.mainnetSignInLimits')
          }
          if (!candidate.allowMainnetAgentAutomation
            && (candidate.destinations.length > 0 || candidate.methods.length > 0
              || (candidate.contracts?.length ?? 0) > 0 || candidate.allowAnyTokenContract === true)) {
            throw new LocalizedError('appErrors.walletPolicy.mainnetSignInNoTransactions')
          }
        }
      } else {
        if (candidate.allowMainnetAgentAutomation) {
          throw new LocalizedError('appErrors.walletPolicy.bypassMainnetOnly')
        }
        if (candidate.allowMainnetWebsiteSignIn) {
          throw new LocalizedError('appErrors.walletPolicy.mainnetSignInMainnetOnly')
        }
        if (!isWalletNetworkEligibleForAutomation(wallet)) {
          throw new LocalizedError('appErrors.walletPolicy.networkIneligible')
        }
      }
    }
    const previousPolicy = this.policies.list().find((entry) => entry.id === candidate.id)
    if (previousPolicy && previousPolicy.walletId !== candidate.walletId) {
      throw new LocalizedError('appErrors.walletPolicy.identityMoved')
    }
    const policy = await this.policies.set(candidate)
    try {
      if (!wallet.policyIds.includes(policy.id)) {
        const current = this.requireWallet(wallet.id)
        const now = this.now().toISOString()
        const updater = (descriptor: WalletDescriptor): WalletDescriptor => ({
          ...descriptor,
          policyIds: [...new Set([...descriptor.policyIds, policy.id])],
          updatedAt: now
        })
        if (current.kind === 'watch-only') await this.watchOnly.update(wallet.id, updater)
        else await (await this.readySigner()).updateDescriptor(wallet.id, updater)
      }
    } catch (descriptorError) {
      try {
        if (previousPolicy) await this.policies.set(previousPolicy)
        else await this.policies.remove(policy.id)
      } catch (rollbackError) {
        throw new LocalizedError('appErrors.walletPolicy.saveRollbackFailed', undefined, {
          cause: new AggregateError([descriptorError, rollbackError])
        })
      }
      throw descriptorError
    }
    await this.audit.append('policy-updated', {
      policyId: policy.id, walletId: policy.walletId, workspaceId: policy.workspaceId, mode: policy.mode
    }, this.now().toISOString())
    this.publish()
    return policy
  }

  async removePolicy(policyId: string): Promise<boolean> {
    const policy = this.policies.list().find((entry) => entry.id === policyId)
    if (!policy) return false
    const wallet = this.list().find((entry) => entry.id === policy.walletId)
    const descriptorNeedsUpdate = Boolean(wallet?.policyIds.includes(policyId))
    let descriptorUpdated = false
    let removed = false
    try {
      if (wallet && descriptorNeedsUpdate) {
        const now = this.now().toISOString()
        const updater = (descriptor: WalletDescriptor): WalletDescriptor => ({
          ...descriptor,
          policyIds: descriptor.policyIds.filter((id) => id !== policyId),
          updatedAt: now
        })
        if (wallet.kind === 'watch-only') await this.watchOnly.update(wallet.id, updater)
        else await (await this.readySigner()).updateDescriptor(wallet.id, updater)
        descriptorUpdated = true
      }
      removed = await this.policies.remove(policyId)
      if (!removed) throw new LocalizedError('appErrors.walletPolicy.removedDuringRemoval')
      await this.policyUsage.remove(policyId)
    } catch (removalError) {
      const rollbackErrors: unknown[] = []
      if (removed) {
        try {
          await this.policies.set(policy)
        } catch (error) {
          rollbackErrors.push(error)
        }
      }
      if (wallet && descriptorUpdated) {
        const updater = (descriptor: WalletDescriptor): WalletDescriptor => ({
          ...descriptor,
          policyIds: [...new Set([...descriptor.policyIds, policyId])],
          updatedAt: wallet.updatedAt
        })
        try {
          if (wallet.kind === 'watch-only') await this.watchOnly.update(wallet.id, updater)
          else await (await this.readySigner()).updateDescriptor(wallet.id, updater)
        } catch (error) {
          rollbackErrors.push(error)
        }
      }
      if (rollbackErrors.length) {
        throw new LocalizedError('appErrors.walletPolicy.removeRollbackFailed', undefined, {
          cause: new AggregateError([removalError, ...rollbackErrors])
        })
      }
      throw removalError
    }
    if (removed) await this.audit.append('policy-removed', { policyId, walletId: policy.walletId }, this.now().toISOString())
    this.publish()
    return removed
  }

  async auditHistory(): Promise<WalletAuditEntry[]> {
    return this.audit.verify()
  }

  authorizeSigning(requestId: string): WalletSigningAuthorization {
    const record = this.approvals.get(requestId)
    if (!record) throw new Error('Wallet request not found')
    this.approvals.assertApprovedRequest(record.id, record.request)
    const wallet = this.requireWallet(record.request.walletId)
    if (
      wallet.kind === 'watch-only'
      || wallet.chainFamily !== record.request.chainFamily
      || wallet.network.id !== record.request.networkId
      || !walletAllowsWorkspace(wallet, record.request.workspaceId)
    ) throw new Error('Wallet signing authority no longer matches the wallet')
    if (!record.approvalHash) throw new Error('Wallet request is not approved')
    if (!this.permissions.allows({
      walletId: wallet.id,
      workspaceId: record.request.workspaceId,
      origin: record.request.topLevelOrigin,
      account: wallet.publicAddress,
      chainFamily: wallet.chainFamily,
      networkId: wallet.network.id,
      requester: record.request.requester,
      capability: 'read'
    }, this.now())) throw new Error('Wallet account access was revoked before signing')
    const token = Object.freeze({}) as WalletSigningAuthorization
    this.signingAuthorizations.set(token, {
      walletId: wallet.id,
      requestId: record.id,
      approvalHash: record.approvalHash,
      expiresAt: Date.parse(record.request.expiresAt),
      vaultEpoch: this.vaultEpoch
    })
    return token
  }

  signMessage(walletId: string, authorization: WalletSigningAuthorization, input: WalletMessageSigningInput): Promise<string> {
    return this.signAuthorized(walletId, authorization, (signer) => signer.signMessage({ walletId, input }))
  }

  signTransaction(
    walletId: string, authorization: WalletSigningAuthorization, transaction: WalletNormalizedTransaction
  ): Promise<string> {
    return this.signAuthorized(walletId, authorization, (signer) => signer.signTransaction({ walletId, transaction }))
  }

  cancelForNavigation(tabId: string, generation: number): void {
    void this.approvals.cancelForNavigation(tabId, generation)
  }

  cancelForTab(tabId: string): void {
    void this.approvals.cancelForTab(tabId)
  }

  cancelForWorkspace(workspaceId: string): void {
    void Promise.all([this.approvals.cancelForWorkspace(workspaceId), this.permissions.revokeForWorkspace(workspaceId)])
  }

  dispose(): void {
    this.lock()
    this.signer?.dispose()
  }

  /** Has the signer sign once what the person or a policy approved, unless the vault is locked before it answers. */
  private async signAuthorized(
    walletId: string,
    authorization: WalletSigningAuthorization,
    sign: (signer: WalletSignerClient) => Promise<string>
  ): Promise<string> {
    const authority = this.signingAuthorizations.get(authorization)
    if (authority) this.signingAuthorizations.delete(authorization)
    if (!authority || authority.walletId !== walletId || authority.expiresAt <= this.now().getTime()) {
      throw new Error('Wallet signing authorization is invalid or expired')
    }
    const approval = this.approvals.get(authority.requestId)
    if (
      !approval
      || (approval.status !== 'approved' && approval.status !== 'signing')
      || approval.approvalHash !== authority.approvalHash
      || approval.request.walletId !== walletId
    ) throw new Error('Wallet signing authorization is no longer valid')
    const wallet = this.requireWallet(walletId)
    if (wallet.kind === 'watch-only') throw new Error('Watch-only wallets cannot sign')
    if (!wallet.recoveryConfirmed) throw new Error('Wallet recovery material must be confirmed before signing')
    const signature = await sign(await this.readySigner())
    if (authority.vaultEpoch !== this.vaultEpoch || this.statusValue.managedWallets !== 'ready') {
      throw new Error('Wallet signing was cancelled because the vault was locked')
    }
    return signature
  }

  private signerFor(mode: 'passphrase' | 'safe-storage', wallets: readonly WalletDescriptor[]): WalletSignerClient {
    return new WalletSignerClient({
      path: this.vaultPath, mode, wallets, safeStorage: this.options.safeStorage, start: this.options.startSigner,
      onStopped: () => {
        this.options.warn?.('The wallet signer stopped, so wallets are locked')
        this.lock()
        this.options.onSignerStopped?.()
      }
    })
  }

  /** Has the signer open the vault, or create it when there is none, and reads what it keeps for main. */
  private async openVault(passphrase?: Uint8Array): Promise<void> {
    const signer = this.signer!
    const epoch = this.vaultEpoch
    if (existsSync(this.vaultPath)) await signer.unlock(passphrase)
    else await signer.initialize(encodeWalletAuthorityState(emptyWalletAuthorityState()), passphrase)
    try {
      await this.loadAuthorityStores()
      if (epoch !== this.vaultEpoch) throw new Error('Wallet vault unlock was cancelled')
    } catch (error) {
      this.clearAuthorityStores()
      signer.lock()
      throw error
    }
  }

  private async loadAuthorityStores(): Promise<void> {
    const signer = this.signer
    if (!signer || signer.isLocked()) throw new Error('Wallet vault is unavailable or locked')
    const managedIds = new Set(signer.list().map((wallet) => wallet.id))
    if (this.watchOnly.list().some((wallet) => managedIds.has(wallet.id))) {
      throw new Error('Wallet identity authentication failed')
    }
    await this.authority.load()
    await Promise.all([this.permissions.load(), this.policies.load(), this.policyUsage.load()])
  }

  private clearAuthorityStores(): void {
    this.permissions.clear()
    this.policies.clear()
    this.policyUsage.clear()
    this.authority.clear()
  }

  /** The signer with its vault open, which a profile without wallets first opens here. */
  private async readySigner(): Promise<WalletSignerClient> {
    if (!this.signer || this.statusValue.managedWallets !== 'ready') throw new LocalizedError('appErrors.wallet.vaultLocked')
    if (this.signer.isLocked()) {
      this.opening ??= this.openVault().finally(() => { this.opening = undefined })
      await this.opening
    }
    return this.signer
  }

  private requireWallet(walletId: string): WalletDescriptor {
    const wallet = this.list().find((entry) => entry.id === walletId)
    if (!wallet) throw new LocalizedError('appErrors.wallet.notFound')
    return wallet
  }

  private passphraseBytes(passphrase: string): Buffer {
    if (typeof passphrase !== 'string' || passphrase.length < 12 || passphrase.length > 1024) throw new LocalizedError('appErrors.wallet.passphraseLength')
    return Buffer.from(passphrase, 'utf8')
  }

  private expireImports(): void {
    const now = this.now().getTime()
    for (const [token, pending] of this.imports) {
      if (pending.expiresAt > now) continue
      this.removePendingImport(token)
    }
  }

  private clearPendingImports(): void {
    for (const token of [...this.imports.keys()]) this.removePendingImport(token)
    for (const timer of this.importExpiryTimers.values()) clearTimeout(timer)
    this.importExpiryTimers.clear()
  }

  private removePendingImport(token: string): boolean {
    if (!this.takePendingImport(token)) return false
    this.signer?.discardImport(token)
    return true
  }

  private takePendingImport(token: string): PendingImport | undefined {
    const timer = this.importExpiryTimers.get(token)
    if (timer) clearTimeout(timer)
    this.importExpiryTimers.delete(token)
    const pending = this.imports.get(token)
    this.imports.delete(token)
    return pending
  }

  private now(): Date {
    return this.options.now?.() ?? new Date()
  }

  private publish(): void {
    this.options.onChanged?.(this.list())
    this.options.onStatusChanged?.(this.status())
  }
}
