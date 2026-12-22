import type { WalletChainFamily, WalletProviderEvent, WalletRequester, WalletRequestSummary } from '../../../shared/wallet.js'
import type { WalletChainAdapter } from '../adapters/types.js'

export interface WalletBrokerContext {
  workspaceId: string
  tabId: string
  navigationGeneration: number
  topLevelOrigin: string
  requester: WalletRequester
  signal?: AbortSignal
}

export interface WalletBrokerOptions {
  assertAgentAccess?: () => void
  adapters?: Partial<Record<WalletChainFamily, WalletChainAdapter>>
  now?: () => Date
  requestTtlMs?: number
  requestExpiryScheduler?: (callback: () => void, delay: number) => () => void
  permissionExpiryScheduler?: (callback: () => void, delay: number) => () => void
  confirmationPollIntervalMs?: number
  shutdownDrainTimeoutMs?: number
  onPendingChanged?: (requests: WalletRequestSummary[]) => void
  onProviderEvent?: (tabId: string, event: WalletProviderEvent) => void
}

/** A wallet call a page made that failed, as an agent testing the page sees it. */
export interface WalletPageCallFailure {
  family: WalletChainFamily
  /** The method the page called, or `invalid` when it is not a plain method name. */
  method: string
  /** The error the page received, which never holds request parameters or the RPC URL. */
  error: string
  failedAt: string
}
