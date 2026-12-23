import { expect, it, vi } from 'vitest'
import type { Browser } from '../src/main/browser/browser.js'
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
  const history = {
    flush: vi.fn(async () => { calls.push('history saved') }),
    dispose: vi.fn(() => { calls.push('history timers stopped') })
  }
  const siteIcons = {
    flush: vi.fn(async () => { calls.push('site icons saved') }),
    dispose: vi.fn(() => { calls.push('site icons timers stopped') })
  }
  const shutdown = createRuntimeShutdown({
    browser: idleBrowser,
    workspaceStartup: { initialized: true },
    mcpRuntime: { server: { stop: () => new Promise<void>((resolve) => { stopServer = () => { calls.push('MCP stopped'); resolve() } }) } as never },
    walletRuntime: { service: null, broker: null } as never,
    bookmarksAndHistory: { bookmarks: idleStore, history, siteIcons } as never,
    agentServices: { auditReceipts: { stopAll: async () => undefined } } as never,
    undoOffers: { close: async () => undefined },
    credentialRuntime: { store: null } as never,
    browserSessionState: { sitePermissionStore: idleStore } as never,
    commercialLicenseRuntime: { store: idleStore } as never,
    settingsState: { mutationQueue: Promise.resolve() } as never,
    flushWindowState: async () => undefined,
    flushPanelWindowState: async () => undefined,
    flushBrowserProfile: async () => undefined
  })
  const done = shutdown.releaseRuntimeResources()
  await new Promise((resolve) => setImmediate(resolve))
  expect(calls).toEqual(['history saved', 'history timers stopped', 'site icons timers stopped'])
  stopServer()
  await done
  // The pages' icons are saved with the other stores.
  expect(calls).toEqual(['history saved', 'history timers stopped', 'site icons timers stopped', 'MCP stopped', 'history saved', 'site icons saved'])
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
    bookmarksAndHistory: { bookmarks: idleStore, history: idleStore, siteIcons: idleStore } as never,
    agentServices: { auditReceipts: { stopAll: async () => undefined } } as never,
    undoOffers: { close: async () => undefined },
    credentialRuntime: { store: null } as never,
    browserSessionState: { sitePermissionStore: idleStore } as never,
    commercialLicenseRuntime: { store: idleStore } as never,
    settingsState: { mutationQueue: Promise.resolve() } as never,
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
// saved, so the icons are saved only after both files, and a failed save of either is still logged.
it.each(['bookmarks', 'history'] as const)('saves the pages\' icons after the bookmarks and the history, the %s saved last', async (last) => {
  const saving: { bookmarks?: () => void; history?: (error: Error) => void } = {}
  // A bookmark removal lets go of its page's icon a few steps after its bookmarks are saved.
  let removalPublished = false
  const bookmarks = {
    flush: vi.fn(() => {
      const saved = new Promise<void>((resolve) => { saving.bookmarks = resolve })
      void (async () => {
        await saved
        await Promise.resolve()
        await Promise.resolve()
        removalPublished = true
      })()
      return saved
    })
  }
  const history = {
    flush: vi.fn<() => Promise<void>>()
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { saving.history = reject })),
    dispose: vi.fn()
  }
  const savedAfterRemoval: boolean[] = []
  const siteIcons = { flush: vi.fn(async () => { savedAfterRemoval.push(removalPublished) }), dispose: vi.fn() }
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const done = createRuntimeShutdown({
      browser: idleBrowser,
      workspaceStartup: { initialized: true },
      mcpRuntime: { server: null },
      walletRuntime: { service: null, broker: null } as never,
      bookmarksAndHistory: { bookmarks, history, siteIcons } as never,
      agentServices: { auditReceipts: { stopAll: async () => undefined } } as never,
      undoOffers: { close: async () => undefined },
      credentialRuntime: { store: null } as never,
      browserSessionState: { sitePermissionStore: idleStore } as never,
      commercialLicenseRuntime: { store: idleStore } as never,
      settingsState: { mutationQueue: Promise.resolve() } as never,
      flushWindowState: async () => undefined,
      flushPanelWindowState: async () => undefined,
      flushBrowserProfile: async () => undefined
    }).releaseRuntimeResources()
    await vi.waitFor(() => expect(saving.history && saving.bookmarks).toBeDefined())
    const saves = { bookmarks: () => saving.bookmarks!(), history: () => saving.history!(new Error('disk full')) }
    saves[last === 'bookmarks' ? 'history' : 'bookmarks']()
    // Long enough for the icons' save to start, had it waited for one file only.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(siteIcons.flush).not.toHaveBeenCalled()
    saves[last]()
    await done
    expect(savedAfterRemoval).toEqual([true])
    expect(logged).toHaveBeenCalledWith('[shutdown] Runtime cleanup failed:', new Error('disk full'))
  } finally {
    logged.mockRestore()
  }
})
