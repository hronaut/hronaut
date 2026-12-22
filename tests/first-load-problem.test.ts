import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Browser } from '../src/main/browser/browser.js'
import { FIRST_LOAD_PROBLEM_WAIT_MS, firstLoadProblem } from '../src/main/browser/new-tabs/first-load-problem.js'

afterEach(() => vi.useRealTimers())

function openedTab() {
  const webContents = Object.assign(new EventEmitter(), { isDestroyed: () => false })
  const tab: { webContents: typeof webContents; pageProblem?: unknown } = { webContents }
  const browser = { tabs: new Map([['tab', tab]]) } as unknown as Browser
  return { browser, tab, webContents }
}

describe('firstLoadProblem', () => {
  it('tells the problem of an address that failed', async () => {
    const { browser, tab, webContents } = openedTab()
    const problem = firstLoadProblem(browser, 'tab')
    tab.pageProblem = { kind: 'load-error', errorDescription: 'ERR_CONNECTION_REFUSED' }
    webContents.emit('did-stop-loading')
    await expect(problem).resolves.toMatchObject({ errorDescription: 'ERR_CONNECTION_REFUSED' })
    expect(webContents.eventNames()).toEqual([])
  })

  it('answers as soon as the page opened', async () => {
    const { browser, webContents } = openedTab()
    const problem = firstLoadProblem(browser, 'tab')
    webContents.emit('did-navigate')
    await expect(problem).resolves.toBeUndefined()
  })

  it('does not hold the call for a slow page', async () => {
    vi.useFakeTimers()
    const { browser, webContents } = openedTab()
    const problem = firstLoadProblem(browser, 'tab')
    await vi.advanceTimersByTimeAsync(FIRST_LOAD_PROBLEM_WAIT_MS)
    await expect(problem).resolves.toBeUndefined()
    expect(webContents.eventNames()).toEqual([])
  })
})
