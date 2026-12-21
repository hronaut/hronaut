import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { CommercialLicenseState } from '../../../../../shared/types.js'

/** Why the license card under the toolbar asks for a license: a trial or a paid license has ended. */
export type LicenseAskReason = 'trial-ended' | 'license-ended'

/** Agent automation has ended after a trial or a paid license; during a trial Hronaut asks for nothing. */
export function licenseAskReason(state: CommercialLicenseState): LicenseAskReason | null {
  if (state.accessAllowed !== false) return null
  if (state.status !== 'not-activated') return 'license-ended'
  return state.trialStatus === 'expired' ? 'trial-ended' : null
}

const HOUR_MS = 60 * 60 * 1_000

/** How much of the trial is left, for the calm note in the top bar. */
export interface TrialLeft {
  /** Whole days, rounded up: the last day counts as 1. */
  days: number
  endsAt: string
}

/** Nothing before the trial starts, after it ends or with an active license. */
export function trialLeft(state: CommercialLicenseState, now: number): TrialLeft | null {
  if (state.active || state.trialStatus !== 'active' || !state.trialExpiresAt) return null
  const left = Date.parse(state.trialExpiresAt) - now
  return left > 0 ? { days: Math.ceil(left / (24 * HOUR_MS)), endsAt: state.trialExpiresAt } : null
}

/**
 * The license ask once agent access has ended: a card under the toolbar, at launch or as soon as access ends, and
 * after "Not now" a red "License needed" reminder in the top bar instead. The card comes back when the app starts
 * again, or when access returns and later ends again, such as a renewed license that lapses.
 */
export function useLicenseAsk(state: Readonly<Ref<CommercialLicenseState>>) {
  const reason = computed(() => licenseAskReason(state.value))
  const dismissed = ref(false)
  // Only access coming back ends the Not now: a change from one ended reason to another, such as deactivating a
  // lapsed license after the trial ended, does not reopen the card. Synchronous, so a Not now that lands before the
  // next render is not undone by the change that showed the card.
  watch(reason, (next) => { if (next === null) dismissed.value = false }, { flush: 'sync' })
  const cardReason = computed(() => dismissed.value ? null : reason.value)
  const reminderShown = computed(() => reason.value !== null && cardReason.value === null)

  // Main sends a new state only when the license changes, so the days are counted again as time passes.
  const now = ref(Date.now())
  const clock = setInterval(() => { now.value = Date.now() }, HOUR_MS)
  onScopeDispose(() => clearInterval(clock))
  watch(state, () => { now.value = Date.now() }, { flush: 'sync' })

  return {
    trialLeft: computed(() => trialLeft(state.value, now.value)),
    cardReason,
    reminderShown,
    dismiss: () => { dismissed.value = true }
  }
}
