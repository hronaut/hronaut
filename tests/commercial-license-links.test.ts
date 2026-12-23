import { describe, expect, it, vi } from 'vitest'
import {
  COMMERCIAL_LICENSE_API_BASE_URL,
  COMMERCIAL_LICENSE_PURCHASE_URL,
  commercialLicensePurchaseHandler,
  TRIAL_FEEDBACK_URL,
  trialFeedbackHandler
} from '../src/main/license/commercial-license-links.js'

describe('commercial license purchase links', () => {
  it('uses canonical production URLs without redirecting license POST requests', () => {
    expect(COMMERCIAL_LICENSE_PURCHASE_URL).toBe('https://hronaut.dev/#pricing')
    expect(COMMERCIAL_LICENSE_API_BASE_URL).toBe('https://hronaut.dev/api/creem-license')
  })

  it('opens the fixed storefront in the system browser', async () => {
    const openExternal = vi.fn(async () => undefined)
    const handler = commercialLicensePurchaseHandler(openExternal)

    await handler()

    expect(openExternal).toHaveBeenCalledWith(COMMERCIAL_LICENSE_PURCHASE_URL)
  })

  it('opens the fixed trial question page', async () => {
    expect(TRIAL_FEEDBACK_URL).toBe('https://hronaut.dev/go/desktop-trial-feedback')
    const openExternal = vi.fn(async () => undefined)
    await trialFeedbackHandler(openExternal)()
    expect(openExternal).toHaveBeenCalledWith(TRIAL_FEEDBACK_URL)
  })
})
