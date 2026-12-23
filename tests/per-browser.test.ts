import { expect, it, vi } from 'vitest'
import type { Browser } from '../src/main/browser/browser.js'
import { perBrowser } from '../src/main/browser/per-browser.js'

it('makes a feature\'s state for a browser as it is first asked for, and keeps one for each browser', () => {
  const create = vi.fn((browser: Browser) => ({ browser, count: 0 }))
  const stateOf = perBrowser(create)
  expect(create).not.toHaveBeenCalled()
  const first = {} as Browser
  const second = {} as Browser
  stateOf(first).count += 1
  expect(stateOf(first)).toEqual({ browser: first, count: 1 })
  expect(stateOf(second)).toEqual({ browser: second, count: 0 })
  expect(create).toHaveBeenCalledTimes(2)
})
