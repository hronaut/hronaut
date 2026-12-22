import type { WalletService } from '../service.js'
import type { WalletBrokerOptions } from './broker-types.js'

/** The longest delay a timer takes; a later expiry is checked again when it is over. */
const MAX_TIMEOUT_MS = 2_147_483_647

/** Runs `expired` when the next permission a person gave runs out; returns how to cancel it, or null when none does. */
export function atNextPermissionExpiry(
  service: WalletService,
  currentTime: Date,
  scheduler: WalletBrokerOptions['permissionExpiryScheduler'],
  expired: () => void
): (() => void) | null {
  const now = currentTime.getTime()
  const nextExpiry = service.permissions.list().reduce((earliest, permission) => {
    const expiresAt = Date.parse(permission.expiresAt)
    return expiresAt > now && expiresAt < earliest ? expiresAt : earliest
  }, Number.POSITIVE_INFINITY)
  if (!Number.isFinite(nextExpiry)) return null
  const delay = Math.min(MAX_TIMEOUT_MS, Math.max(0, nextExpiry - now))
  if (scheduler) return scheduler(expired, delay)
  const timer = setTimeout(expired, delay)
  timer.unref()
  return () => clearTimeout(timer)
}
