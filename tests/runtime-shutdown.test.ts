import { expect, it, vi } from 'vitest'
import type { Browser } from '../src/main/browser/browser.js'
import { DelayedSave, fileQueue } from '../src/main/file-saves.js'
import { createRuntimeShutdown } from '../src/main/runtime-shutdown.js'

// What the shutdown does to the fake browser below runs on its stubs.
vi.mock('../src/main/browser/quit-flush/quit-flush.js', () => ({
  drainWorkspaceOperations: (browser: { drain: () => Promise<void> }) => browser.drain(),
  flushBrowserForQuit: (browser: { save: () => Promise<void> }) => browser.save(),
  flushWorkspaceProfiles: (browser: { saveProfiles: () => Promise<void> }) => browser.saveProfiles()
}))
vi.mock('../src/main/browser/browser-lifecycle/destroy-browser.js', () => ({ destroyBrowser: (browser: { destroy: () => void }) => browser.destroy() }))
vi.mock('../src/main/browser/tab-labels/tab-labels.js', () => ({ stopTabLabelEdits: () => undefined }))

const idleStore = { flush: async () => undefined, dispose: () => undefined }
const idleBrowser = {
  save: async () => undefined, saveProfiles: async () => undefined, drain: async () => undefined, destroy: () => undefined
} as unknown as Browser

// The browsing history saves its visits once a second. Quitting saved the visits of that last second only after the
// MCP listener, agents' receipts, Undo, workspace operations and wallets had stopped, which can last until the exit is
// forced, so they could be lost.

it('saves the visits of the last second as soon as shutdown starts, and those recorded meanwhile at the end', async () => {
  const calls: string[] = []
  let stopServer!: () => void
  const meanwhile = new DelayedSave({ save: async () => { calls.push('visits meanwhile saved') }, delayMs: 60_000, onError: () => undefined })
  const history = {
    flush: vi.fn(async () => { calls.push('history saved') }),
    dispose: vi.fn(() => { calls.push('history timers stopped') })
  }
  const siteIcons = {
    dispose: vi.fn(() => { calls.push('site icons timers stopped') })
  }
  const shutdown = createRuntimeShutdown({
    browser: idleBrowser,
    workspaceStartup: { initialized: true },
    mcpRuntime: { server: { stop: () => new Promise<void>((resolve) => { stopServer = () => { calls.push('MCP stopped'); resolve() } }) } as never },
    walletRuntime: { service: null, broker: null } as never,
    bookmarksAndHistory: { history, siteIcons } as never,
    agentServices: { auditReceipts: { stopAll: async () => undefined } } as never,
    undoOffers: { close: async () => undefined },
    flushWindowState: async () => undefined,
    flushPanelWindowState: async () => undefined,
    flushBrowserProfile: async () => undefined
  })
  const done = shutdown.releaseRuntimeResources()
  await new Promise((resolve) => setImmediate(resolve))
  expect(calls).toEqual(['history saved', 'history timers stopped', 'site icons timers stopped'])
  meanwhile.request()
  stopServer()
  await done
  expect(calls).toEqual(['history saved', 'history timers stopped', 'site icons timers stopped', 'MCP stopped', 'visits meanwhile saved'])
})

// Tabs are saved a quarter of a second after a change and their history every five, but quitting saved them only after
// the same steps, of which waiting for workspace operations alone can take eight of the ten seconds before the exit.
it('saves the tabs and the windows\' places before it waits for workspace operations, and again after', async () => {
  const calls: string[] = []
  let operationsEnd!: () => void
  const browser = {
    save: async () => { calls.push('tabs saved') },
    saveProfiles: async () => { calls.push('profiles saved') },
    drain: () => new Promise<void>((resolve) => { operationsEnd = () => { calls.push('operations ended'); resolve() } }),
    destroy: () => { calls.push('browser closed') }
  } as unknown as Browser
  const workspaceStartup = { initialized: true }
  const shutdown = createRuntimeShutdown({
    browser,
    workspaceStartup,
    mcpRuntime: { server: null },
    walletRuntime: { service: null, broker: null } as never,
    bookmarksAndHistory: { history: idleStore, siteIcons: idleStore } as never,
    agentServices: { auditReceipts: { stopAll: async () => undefined } } as never,
    undoOffers: { close: async () => undefined },
    flushWindowState: async () => { calls.push('window saved') },
    flushPanelWindowState: async () => { calls.push('panel saved') },
    flushBrowserProfile: async () => undefined
  })
  const done = shutdown.releaseRuntimeResources()
  await vi.waitFor(() => expect(operationsEnd).toBeDefined())
  expect(calls).toEqual(['tabs saved', 'window saved', 'panel saved'])
  operationsEnd()
  await done
  expect(calls.slice(3)).toEqual(['operations ended', 'tabs saved', 'profiles saved', 'window saved', 'panel saved', 'browser closed'])
  expect(workspaceStartup.initialized).toBe(false)
})

// A clear of the history or a bookmark removal that ends as Hronaut quits lets go of its pages' icons once its file is
// saved, so files changed by a save that ends meanwhile are saved too, and a failed save is logged. No store is named to
// the shutdown: a new one is waited for as soon as it saves through the shared queue.
it('saves every file with changes, also those another file\'s save changes, and logs the ones that fail', async () => {
  const calls: string[] = []
  let bookmarksWritten!: () => void
  const icons = new DelayedSave({ save: async () => { calls.push('icons saved') }, delayMs: 60_000, onError: () => undefined })
  const visits = new DelayedSave({ save: async () => { throw new Error('disk full') }, delayMs: 60_000, onError: () => undefined })
  void fileQueue().run(() => new Promise<void>((resolve) => { bookmarksWritten = resolve })).then(async () => {
    calls.push('bookmarks saved')
    await Promise.resolve()
    await Promise.resolve()
    icons.request()
  })
  icons.stop()
  visits.request()
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const done = createRuntimeShutdown({
      browser: { ...idleBrowser, destroy: () => { calls.push('browser closed') } } as unknown as Browser,
      workspaceStartup: { initialized: true },
      mcpRuntime: { server: null },
      walletRuntime: { service: null, broker: null } as never,
      bookmarksAndHistory: { history: idleStore, siteIcons: idleStore } as never,
      agentServices: { auditReceipts: { stopAll: async () => undefined } } as never,
      undoOffers: { close: async () => undefined },
      flushWindowState: async () => undefined,
      flushPanelWindowState: async () => undefined,
      flushBrowserProfile: async () => undefined
    }).releaseRuntimeResources()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(calls).toEqual([])
    bookmarksWritten()
    await done
    expect(calls).toEqual(['bookmarks saved', 'icons saved', 'browser closed'])
    expect(logged).toHaveBeenCalledWith('[shutdown] Runtime cleanup failed:', new Error('disk full'))
  } finally {
    logged.mockRestore()
    visits.cancel()
  }
})
