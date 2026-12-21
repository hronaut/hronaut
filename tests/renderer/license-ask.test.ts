import { effectScope, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { licenseAskReason, trialLeft, useLicenseAsk } from '../../src/renderer/src/features/settings/support/useLicenseAsk.js'
import type { CommercialLicenseState } from '../../src/shared/types.js'

const trial: CommercialLicenseState = {
  status: 'not-activated', active: false, secureStorageAvailable: true, accessAllowed: true,
  trialStatus: 'active', trialExpiresAt: '2026-10-21T00:00:00.000Z'
}
const trialEnded: CommercialLicenseState = { ...trial, accessAllowed: false, trialStatus: 'expired' }
const licensed: CommercialLicenseState = { ...trial, status: 'active', active: true, maskedKey: '••••-TEST' }

describe('licenseAskReason', () => {
  it('asks nothing before, during or without a started trial, nor with an active license', () => {
    expect(licenseAskReason({ ...trial, trialStatus: 'not-started', trialExpiresAt: undefined })).toBeNull()
    expect(licenseAskReason(trial)).toBeNull()
    expect(licenseAskReason(licensed)).toBeNull()
    // The renderer's placeholder before main sends the state.
    expect(licenseAskReason({ status: 'not-activated', active: false, secureStorageAvailable: false })).toBeNull()
  })

  it('asks once access has ended after a trial or a paid license', () => {
    expect(licenseAskReason(trialEnded)).toBe('trial-ended')
    expect(licenseAskReason({ ...licensed, status: 'expired', active: false, accessAllowed: false })).toBe('license-ended')
    // A paid grant that ended without a trial started still asks.
    expect(licenseAskReason({ status: 'expired', active: false, secureStorageAvailable: true, accessAllowed: false, trialStatus: 'not-started' })).toBe('license-ended')
  })
})

describe('trialLeft', () => {
  const at = (time: string): number => Date.parse(time)

  it('counts whole days, the last day as 1, and nothing after the end', () => {
    expect(trialLeft(trial, at('2026-10-11T00:00:00.000Z'))).toEqual({ days: 10, endsAt: trial.trialExpiresAt })
    expect(trialLeft(trial, at('2026-10-19T12:00:00.000Z'))?.days).toBe(2)
    expect(trialLeft(trial, at('2026-10-20T23:59:00.000Z'))?.days).toBe(1)
    expect(trialLeft(trial, at('2026-10-21T00:00:00.000Z'))).toBeNull()
  })

  it('says nothing before the trial, after it or with an active license', () => {
    const now = at('2026-10-15T00:00:00.000Z')
    expect(trialLeft({ ...trial, trialStatus: 'not-started', trialExpiresAt: undefined }, now)).toBeNull()
    expect(trialLeft(trialEnded, now)).toBeNull()
    expect(trialLeft(licensed, now)).toBeNull()
  })
})

describe('useLicenseAsk', () => {
  it('counts the trial down as time passes, without a new state', () => {
    vi.useFakeTimers({ now: Date.parse('2026-10-18T22:30:00.000Z') })
    try {
      const scope = effectScope()
      const ask = scope.run(() => useLicenseAsk(ref<CommercialLicenseState>(trial)))!
      expect(ask.trialLeft.value?.days).toBe(3)
      vi.advanceTimersByTime(2 * 60 * 60 * 1_000)
      expect(ask.trialLeft.value?.days).toBe(2)
      scope.stop()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the card until Not now, then the red reminder, and asks again when the reason changes', async () => {
    const scope = effectScope()
    const state = ref<CommercialLicenseState>(trial)
    const ask = scope.run(() => useLicenseAsk(state))!
    expect(ask.cardReason.value).toBeNull()
    expect(ask.reminderShown.value).toBe(false)

    state.value = trialEnded
    expect(ask.cardReason.value).toBe('trial-ended')
    expect(ask.reminderShown.value).toBe(false)

    ask.dismiss()
    expect(ask.cardReason.value).toBeNull()
    expect(ask.reminderShown.value).toBe(true)

    // A new state with the same reason keeps the card closed.
    state.value = { ...trialEnded }
    await nextTick()
    expect(ask.cardReason.value).toBeNull()

    state.value = licensed
    await nextTick()
    expect(ask.cardReason.value).toBeNull()
    expect(ask.reminderShown.value).toBe(false)

    state.value = { ...licensed, status: 'expired', active: false, accessAllowed: false }
    await nextTick()
    expect(ask.cardReason.value).toBe('license-ended')
    expect(ask.reminderShown.value).toBe(false)
    scope.stop()
  })

  it('keeps the card closed when access stays ended for another reason', async () => {
    const scope = effectScope()
    const state = ref<CommercialLicenseState>({ ...licensed, status: 'expired', active: false, accessAllowed: false, trialStatus: 'expired' })
    const ask = scope.run(() => useLicenseAsk(state))!
    expect(ask.cardReason.value).toBe('license-ended')
    ask.dismiss()

    // Deactivating the lapsed license, which may finish after Not now, leaves the ended trial.
    state.value = trialEnded
    await nextTick()
    // The card opened again over the newer Not now.
    expect(ask.cardReason.value).toBeNull()
    expect(ask.reminderShown.value).toBe(true)
    scope.stop()
  })
})
