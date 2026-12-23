import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useNetworkRequestConditions } from '../../src/renderer/src/features/network/modules/useNetworkRequestConditions.js'

const UNCONFIRMED = 'Native request-condition application is not confirmed.'

function panel() {
  const browser = { addNetworkRoute: vi.fn(), listNetworkRoutes: vi.fn(), getState: vi.fn() }
  const options = {
    browser,
    activeTab: ref({ id: 'tab-1', url: 'https://app.test/' }),
    translate: (key: string) => key,
    syncState: vi.fn()
  } as unknown as Parameters<typeof useNetworkRequestConditions>[0]
  return { browser, conditions: useNetworkRequestConditions(options, { currentGeneration: () => 1, isCurrent: () => true }) }
}

describe('request condition errors in the Network panel', () => {
  it('keeps why an add failed when the state it left arrives afterwards', async () => {
    const { browser, conditions } = panel()
    browser.addNetworkRoute.mockRejectedValue(new Error('Chromium refused the pattern'))
    browser.listNetworkRoutes.mockRejectedValue(new Error(UNCONFIRMED))
    await conditions.addRouteFromDraft()
    await conditions.refreshRoutes(true)
    expect(browser.listNetworkRoutes).toHaveBeenCalledOnce()
    expect(conditions.routeError.value).toBe('Chromium refused the pattern')
  })

  it('drops an error from reading the list once a later read works', async () => {
    const { browser, conditions } = panel()
    browser.listNetworkRoutes.mockRejectedValueOnce(new Error(UNCONFIRMED)).mockResolvedValueOnce([])
    await conditions.refreshRoutes(true)
    expect(conditions.routeError.value).toBe(UNCONFIRMED)
    await conditions.refreshRoutes(true)
    expect(conditions.routeError.value).toBe('')
    expect(conditions.routeState.value).toBe('ready')
  })

  it('reads the list as usual when the person refreshes after a failed add', async () => {
    const { browser, conditions } = panel()
    browser.addNetworkRoute.mockRejectedValue(new Error('Chromium refused the pattern'))
    browser.listNetworkRoutes.mockResolvedValue([])
    await conditions.addRouteFromDraft()
    await conditions.refreshRoutes()
    expect(conditions.routeError.value).toBe('')
    expect(conditions.routeState.value).toBe('ready')
  })
})
