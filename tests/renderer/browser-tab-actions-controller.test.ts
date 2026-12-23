import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useBrowserTabActionsController } from '../../src/renderer/src/features/tabs/useBrowserTabActionsController.js'
import type { BrowserState, BrowserTabState, NewTabOptions } from '../../src/shared/types.js'

function tab(overrides: Partial<BrowserTabState> = {}): BrowserTabState {
  return {
    id: 'active',
    title: 'Active page',
    url: 'https://example.test/',
    loading: false,
    navigationGeneration: 0,
    canGoBack: false,
    canGoForward: false,
    active: true,
    pinned: false,
    sleeping: false,
    humanInteractionLocked: false,
    preserveDiagnosticLogs: false,
    zoomPercent: 100,
    audible: false,
    muted: false,
    devToolsOpen: false,
    ...overrides
  }
}

function browserState(active: BrowserTabState = tab()): BrowserState {
  return {
    revision: 1,
    tabs: [active],
    closedTabs: [],
    activeTabId: active.id,
    allHumanInteractionLocked: false,
    mcpUrl: 'http://127.0.0.1:47812/mcp',
    profilePath: '/tmp/profile',
    mcpTabGroups: [],
    savedTabGroups: []
  }
}

function deferred<Value>() {
  let reject!: (error: unknown) => void
  const promise = new Promise<Value>((_resolve, fail) => {
    reject = fail
  })
  return { promise, reject }
}

function createHarness() {
  const active = tab()
  const state = ref(browserState(active))
  const activeTab = ref<BrowserTabState | undefined>(active)
  const home = ref(false)
  const browser = {
    closeTab: vi.fn(async (_tabId: string) => state.value),
    navigate: vi.fn(async (_options: { url: string; tabId?: string }) => state.value),
    newTab: vi.fn(async (_options?: NewTabOptions) => state.value),
    reload: vi.fn(async (_tabId?: string) => state.value),
    proceedPastCertificateError: vi.fn(async (_tabId: string) => state.value),
    reorderTab: vi.fn(async (_tabId: string, _targetTabId: string, _placement: 'before' | 'after') => state.value),
    reorderTabs: vi.fn(async (_tabIds: readonly string[], _targetTabId: string, _placement: 'before' | 'after') => state.value),
    selectTab: vi.fn(async (_tabId: string) => state.value),
    setAllTabsMuted: vi.fn(async (_muted: boolean) => state.value),
    setAllHumanInteractionLocked: vi.fn(async (_locked: boolean) => state.value),
    setTabHumanInteractionLocked: vi.fn(async (_tabId: string, _locked: boolean) => state.value),
    setTabAgentPaused: vi.fn(async (_tabId: string, _paused: boolean, _options?: { takeOver?: boolean }) => state.value),
    setTabPageLifecycle: vi.fn(async (_tabId: string, _lifecycle: 'active' | 'frozen') => state.value),
    setTabMuted: vi.fn(async (_tabId: string, _muted: boolean) => state.value),
    showWorkspaceContextMenu: vi.fn(async (_groupId: string) => undefined),
    toggleDevTools: vi.fn(async (_tabId?: string) => true),
    showDevToolsConsole: vi.fn(async (_tabId?: string) => true)
  }
  const syncState = vi.fn(async (operation: Promise<BrowserState> | BrowserState, _guess?: (state: BrowserState) => BrowserState) => {
    state.value = await operation
  })
  const onSelectError = vi.fn()
  const onNavigateError = vi.fn()
  const beforeToggleDeveloperTools = vi.fn()
  const controller = useBrowserTabActionsController({
    state,
    activeTab,
    isHome: () => home.value,
    browser,
    syncState,
    beforeToggleDeveloperTools,
    onSelectError,
    onNavigateError
  })
  return {
    state,
    activeTab,
    home,
    browser,
    syncState,
    beforeToggleDeveloperTools,
    onSelectError,
    onNavigateError,
    controller
  }
}

describe('browser tab actions controller', () => {
  it('opens an address in a new tab of the shown tab\'s workspace, in front or behind, and reports a failure', async () => {
    const harness = createHarness()
    harness.activeTab.value = tab({ mcpGroupId: 'client-a' })

    await harness.controller.openAddressInNewTab('https://next.test/', false)
    await harness.controller.openAddressInNewTab('https://later.test/', true)
    expect(harness.browser.newTab.mock.calls).toEqual([
      [{ url: 'https://next.test/', active: true, focus: true, mcpGroupId: 'client-a' }],
      [{ url: 'https://later.test/', active: false, focus: false, mcpGroupId: 'client-a' }]
    ])

    // With no tab shown, main picks the workspace, as for Ctrl/Cmd+T.
    harness.activeTab.value = undefined
    await harness.controller.openAddressInNewTab('https://home.test/', false)
    expect(harness.browser.newTab).toHaveBeenLastCalledWith({ url: 'https://home.test/', active: true, focus: true, mcpGroupId: undefined })

    const failure = new Error('tab limit')
    harness.browser.newTab.mockRejectedValueOnce(failure)
    await expect(harness.controller.openAddressInNewTab('https://full.test/', false)).resolves.toBeUndefined()
    expect(harness.onNavigateError).toHaveBeenCalledWith(failure)

    harness.controller.dispose()
    await harness.controller.openAddressInNewTab('https://gone.test/', false)
    expect(harness.browser.newTab).toHaveBeenCalledTimes(4)
  })

  it('contains selection and navigation failures at their action-specific boundaries', async () => {
    const harness = createHarness()
    const selectionFailure = new Error('selection failed')
    const navigationFailure = new Error('navigation failed')
    harness.browser.selectTab.mockRejectedValueOnce(selectionFailure)
    harness.browser.navigate.mockRejectedValueOnce(navigationFailure)

    await expect(harness.controller.selectBrowserTab('other')).resolves.toBe(false)
    await expect(harness.controller.navigateAddress('https://next.test/')).resolves.toBeUndefined()

    expect(harness.onSelectError).toHaveBeenCalledWith(selectionFailure)
    expect(harness.onNavigateError).toHaveBeenCalledWith(navigationFailure)
  })

  it('ignores a superseded navigation failure while preserving the newest failure', async () => {
    const harness = createHarness()
    let rejectFirstNavigation: ((error: Error) => void) | undefined
    let resolveSecondNavigation: ((state: BrowserState) => void) | undefined
    const firstNavigation = new Promise<BrowserState>((_resolve, reject) => {
      rejectFirstNavigation = reject
    })
    const secondNavigation = new Promise<BrowserState>((resolve) => {
      resolveSecondNavigation = resolve
    })
    harness.browser.navigate
      .mockReturnValueOnce(firstNavigation)
      .mockReturnValueOnce(secondNavigation)

    const superseded = harness.controller.navigateAddress('https://slow.test/')
    const newest = harness.controller.navigateAddress('https://fast.test/')
    resolveSecondNavigation?.(harness.state.value)
    await newest
    rejectFirstNavigation?.(new Error('ERR_ABORTED'))
    await superseded

    expect(harness.onNavigateError).not.toHaveBeenCalled()

    const newestFailure = new Error('ERR_CONNECTION_REFUSED')
    harness.browser.navigate.mockRejectedValueOnce(newestFailure)
    await harness.controller.navigateAddress('https://failed.test/')
    expect(harness.onNavigateError).toHaveBeenCalledOnce()
    expect(harness.onNavigateError).toHaveBeenCalledWith(newestFailure)
  })

  it.each(['before', 'after'])('preserves the latest failure when an older request settles %s it after an intervening success', async (order) => {
    const harness = createHarness()
    const oldest = deferred<BrowserState>()
    const latest = deferred<BrowserState>()
    harness.browser.navigate
      .mockReturnValueOnce(oldest.promise)
      .mockResolvedValueOnce(harness.state.value)
      .mockReturnValueOnce(latest.promise)

    const oldNavigation = harness.controller.navigateAddress('https://old.test/')
    await harness.controller.navigateAddress('https://successful.test/')
    const latestNavigation = harness.controller.navigateAddress('https://latest.test/')
    const latestFailure = new Error('latest navigation failed')

    if (order === 'before') {
      oldest.reject(new Error('superseded navigation failed'))
      await oldNavigation
      expect(harness.onNavigateError).not.toHaveBeenCalled()
    }
    latest.reject(latestFailure)
    await latestNavigation
    if (order === 'after') {
      oldest.reject(new Error('superseded navigation failed'))
      await oldNavigation
    }
    expect(harness.onNavigateError.mock.calls).toEqual([[latestFailure]])
  })

  it('ignores a delayed navigation failure after disposal', async () => {
    const harness = createHarness()
    const pending = deferred<BrowserState>()
    harness.browser.navigate.mockReturnValueOnce(pending.promise)

    const navigation = harness.controller.navigateAddress('https://slow.test/')
    const dispose = (harness.controller as typeof harness.controller & { dispose?: () => void }).dispose
    dispose?.()
    pending.reject(new Error('late navigation failure'))
    await navigation

    expect(dispose).toBeTypeOf('function')
    expect(harness.onNavigateError).not.toHaveBeenCalled()
  })

  it('targets the current tab for navigation and page-problem retry', async () => {
    const harness = createHarness()
    await harness.controller.navigateAddress('https://next.test/')
    await harness.controller.retryPageProblem('active')
    expect(harness.browser.navigate).toHaveBeenCalledWith({ url: 'https://next.test/', tabId: 'active' })
    expect(harness.browser.reload).not.toHaveBeenCalled()

    harness.activeTab.value = tab({ pageProblem: {
      kind: 'load-error',
      title: 'Unavailable',
      message: 'Try again',
      url: 'https://example.test/'
    } })
    await harness.controller.retryPageProblem('active')
    expect(harness.browser.reload).toHaveBeenCalledWith('active')
  })

  // The split view's pane that is not active showed no problem and had no Try again of its own.
  it('tries again, or opens anyway, the page of the split view\'s other pane, and only one with that problem', async () => {
    const harness = createHarness()
    const other = tab({ id: 'other', active: false, pageProblem: {
      kind: 'load-error',
      title: 'Your connection is not private',
      message: 'Someone might be trying to steal your information from staging.example.',
      url: 'https://staging.example/',
      certificate: { host: 'staging.example', canProceed: true }
    } })
    harness.state.value = { ...harness.state.value, tabs: [harness.activeTab.value!, other] }
    await harness.controller.retryPageProblem('other')
    expect(harness.browser.reload).toHaveBeenCalledExactlyOnceWith('other')
    await harness.controller.proceedPastPageCertificateError('other')
    expect(harness.browser.proceedPastCertificateError).toHaveBeenCalledExactlyOnceWith('other')
    // The active tab has no problem, and a tab that is gone has nothing to try again.
    await harness.controller.retryPageProblem('active')
    await harness.controller.retryPageProblem('gone')
    await harness.controller.proceedPastPageCertificateError('active')
    expect(harness.browser.reload).toHaveBeenCalledOnce()
    expect(harness.browser.proceedPastCertificateError).toHaveBeenCalledOnce()
  })

  it('asks main to open the shown page anyway only when the certificate its tab refused allows it', async () => {
    const harness = createHarness()
    const refused = (canProceed: boolean) => tab({ pageProblem: {
      kind: 'load-error',
      title: 'Your connection is not private',
      message: 'Someone might be trying to steal your information from staging.example.',
      url: 'https://staging.example/',
      certificate: { host: 'staging.example', canProceed }
    } })
    await harness.controller.proceedPastPageCertificateError('active')
    harness.activeTab.value = refused(false)
    await harness.controller.proceedPastPageCertificateError('active')
    expect(harness.browser.proceedPastCertificateError).not.toHaveBeenCalled()
    harness.activeTab.value = refused(true)
    await harness.controller.proceedPastPageCertificateError('active')
    expect(harness.browser.proceedPastCertificateError).toHaveBeenCalledExactlyOnceWith('active')
    expect(harness.syncState).toHaveBeenCalled()
    // A failure is reported as a navigation's.
    const failure = new Error('Tab not found')
    harness.browser.proceedPastCertificateError.mockRejectedValueOnce(failure)
    await harness.controller.proceedPastPageCertificateError('active')
    expect(harness.onNavigateError).toHaveBeenCalledExactlyOnceWith(failure)
  })

  it('keeps tab close available while preserving page interaction guards', async () => {
    const harness = createHarness()
    harness.state.value = { ...harness.state.value, allHumanInteractionLocked: true }
    await harness.controller.closeTab('active')
    await harness.controller.toggleTabHumanInteraction()
    expect(harness.browser.closeTab).toHaveBeenCalledWith('active')
    expect(harness.browser.setTabHumanInteractionLocked).toHaveBeenCalledWith('active', false)

    harness.state.value = { ...harness.state.value, allHumanInteractionLocked: false }
    harness.home.value = true
    await harness.controller.toggleTabHumanInteraction()
    expect(harness.browser.setTabHumanInteractionLocked).toHaveBeenCalledTimes(1)
  })

  it('delegates workspace, ordering, mute, and interaction mutations with inverted state', async () => {
    const harness = createHarness()
    const mutedTab = tab({ muted: true })
    harness.state.value = browserState(mutedTab)
    harness.activeTab.value = mutedTab
    await harness.controller.showWorkspaceContextMenu('workspace')
    await harness.controller.reorderTab({ tabId: 'first', targetTabId: 'second', placement: 'after' })
    // A drag of selected tabs moves them all.
    await harness.controller.reorderTab({ tabId: 'first', targetTabId: 'third', placement: 'before', tabIds: ['first', 'second'] })
    await harness.controller.toggleTabMuted(mutedTab)
    await harness.controller.toggleAllTabsMuted()
    await harness.controller.toggleTabHumanInteraction()
    await harness.controller.toggleAllHumanInteraction()

    expect(harness.browser.showWorkspaceContextMenu).toHaveBeenCalledWith('workspace')
    expect(harness.browser.reorderTab).toHaveBeenCalledExactlyOnceWith('first', 'second', 'after')
    expect(harness.browser.reorderTabs).toHaveBeenCalledExactlyOnceWith(['first', 'second'], 'third', 'before')
    expect(harness.browser.setTabMuted).toHaveBeenCalledWith('active', false)
    expect(harness.browser.setAllTabsMuted).toHaveBeenCalledWith(true)
    expect(harness.browser.setTabHumanInteractionLocked).toHaveBeenCalledWith('active', true)
    expect(harness.browser.setAllHumanInteractionLocked).toHaveBeenCalledWith(true)
  })

  // The shell shows these at once, before main answers; main's state replaces the guess once the action settles.
  it('hands the store a guess of what selecting, moving and muting a tab will do', async () => {
    const harness = createHarness()
    const first = tab({ id: 'first' })
    const second = tab({ id: 'second', active: false })
    const third = tab({ id: 'third', active: false })
    const before: BrowserState = { ...browserState(first), tabs: [first, second, third] }
    harness.state.value = before
    const guessed = () => {
      const guess = harness.syncState.mock.lastCall?.[1]
      expect(guess).toBeTypeOf('function')
      return guess!(before)
    }

    await harness.controller.selectBrowserTab('second')
    expect(guessed().activeTabId).toBe('second')
    harness.state.value = before
    await harness.controller.reorderTab({ tabId: 'first', targetTabId: 'third', placement: 'after' })
    expect(guessed().tabs.map((candidate) => candidate.id)).toEqual(['second', 'third', 'first'])
    harness.state.value = before
    await harness.controller.reorderTab({ tabId: 'first', targetTabId: 'third', placement: 'after', tabIds: ['first', 'second'] })
    expect(guessed().tabs.map((candidate) => candidate.id)).toEqual(['third', 'first', 'second'])
    harness.state.value = before
    await harness.controller.toggleTabMuted(second)
    expect(harness.browser.setTabMuted).toHaveBeenCalledWith('second', true)
    expect(guessed().tabs[1].muted).toBe(true)
  })

  it('serializes global audio toggles against mixed and then authoritative tab state', async () => {
    const harness = createHarness()
    harness.state.value = {
      ...harness.state.value,
      tabs: [tab({ id: 'first', muted: true }), tab({ id: 'second', active: false, muted: false })]
    }
    harness.browser.setAllTabsMuted.mockImplementation(async (muted) => ({
      ...harness.state.value,
      allTabsMuted: muted,
      tabs: harness.state.value.tabs.map((candidate) => ({ ...candidate, muted }))
    }))

    await Promise.all([
      harness.controller.toggleAllTabsMuted(),
      harness.controller.toggleAllTabsMuted()
    ])

    expect(harness.browser.setAllTabsMuted.mock.calls.map(([muted]) => muted)).toEqual([true, false])
    expect(harness.state.value.tabs.every((candidate) => !candidate.muted)).toBe(true)
  })

  it('serializes a per-tab toggle behind a simultaneous global audio change', async () => {
    const harness = createHarness()
    const first = tab({ id: 'first' })
    const second = tab({ id: 'second', active: false })
    harness.state.value = { ...harness.state.value, tabs: [first, second] }
    harness.browser.setAllTabsMuted.mockImplementation(async (muted) => ({
      ...harness.state.value,
      allTabsMuted: muted,
      tabs: harness.state.value.tabs.map((candidate) => ({ ...candidate, muted }))
    }))
    harness.browser.setTabMuted.mockImplementation(async (tabId, muted) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map((candidate) => candidate.id === tabId ? { ...candidate, muted } : candidate)
    }))

    await Promise.all([
      harness.controller.toggleAllTabsMuted(),
      harness.controller.toggleTabMuted(first)
    ])

    expect(harness.browser.setAllTabsMuted).toHaveBeenCalledWith(true)
    expect(harness.browser.setTabMuted).toHaveBeenCalledWith('first', false)
    expect(harness.state.value.tabs).toEqual([
      expect.objectContaining({ id: 'first', muted: false }),
      expect.objectContaining({ id: 'second', muted: true })
    ])
  })

  it('serializes rapid mute toggles against the latest authoritative tab state', async () => {
    const harness = createHarness()
    harness.browser.setTabMuted.mockImplementation(async (tabId, muted) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map((candidate) => candidate.id === tabId ? { ...candidate, muted } : candidate)
    }))

    await Promise.all([
      harness.controller.toggleTabMuted(tab()),
      harness.controller.toggleTabMuted(tab())
    ])

    expect(harness.browser.setTabMuted.mock.calls.map(([, muted]) => muted)).toEqual([true, false])
    expect(harness.state.value.tabs[0]?.muted).toBe(false)
  })

  it('serializes rapid Live/Frozen clicks using the completed operation state', async () => {
    const harness = createHarness()
    harness.browser.setTabPageLifecycle.mockImplementation(async (id, pageLifecycleState) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map(candidate => candidate.id === id ? { ...candidate, pageLifecycleState } : candidate)
    }))
    const stale = tab()
    await Promise.all([
      harness.controller.togglePageLifecycle(stale),
      harness.controller.togglePageLifecycle(stale)
    ])
    expect(harness.browser.setTabPageLifecycle.mock.calls).toEqual([['active', 'frozen'], ['active', 'active']])
    expect(harness.state.value.tabs[0]?.pageLifecycleState).toBe('active')
    expect(harness.browser.setTabAgentPaused).not.toHaveBeenCalled()
  })

  it('serializes agent toggles independently from page execution', async () => {
    const harness = createHarness()
    harness.browser.setTabAgentPaused.mockImplementation(async (id, agentPaused) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map(candidate => candidate.id === id ? { ...candidate, agentPaused } : candidate)
    }))
    await Promise.all([
      harness.controller.toggleTabAgentPaused(tab()),
      harness.controller.toggleTabAgentPaused(tab())
    ])
    expect(harness.browser.setTabAgentPaused.mock.calls).toEqual([['active', true], ['active', false]])
    expect(harness.browser.setTabPageLifecycle).not.toHaveBeenCalled()
    harness.state.value.agentControlLocked = true
    await harness.controller.toggleTabAgentPaused(tab())
    expect(harness.browser.setTabAgentPaused).toHaveBeenCalledTimes(2)
  })

  it('tells whether a pause took effect from main\'s answer, not the shell\'s copy of the state', async () => {
    const harness = createHarness()
    harness.browser.setTabAgentPaused.mockImplementation(async (id, agentPaused) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map(candidate => candidate.id === id ? { ...candidate, agentPaused } : candidate)
    }))
    // A newer state, such as a page's title, landed meanwhile and the pause's own state was set aside.
    harness.syncState.mockImplementation(async () => undefined)
    expect(await harness.controller.setTabAgentPaused('active', true)).toBe(true)
    expect(harness.state.value.tabs[0]?.agentPaused).not.toBe(true)
    // Main's answer still shows the tab running.
    harness.browser.setTabAgentPaused.mockImplementation(async () => harness.state.value)
    expect(await harness.controller.setTabAgentPaused('active', true)).toBe(false)
    // A failed call rejects, as before.
    harness.browser.setTabAgentPaused.mockImplementation(async () => { throw new Error('Tab not found') })
    await expect(harness.controller.setTabAgentPaused('active', true)).rejects.toThrow('Tab not found')
    // Already in that state, or locked.
    harness.state.value.tabs = harness.state.value.tabs.map(candidate => ({ ...candidate, agentPaused: true }))
    expect(await harness.controller.setTabAgentPaused('active', true)).toBe(true)
    // Main's answer no longer has the tab, so it was not resumed either.
    harness.browser.setTabAgentPaused.mockImplementation(async () => ({ ...harness.state.value, tabs: [] }))
    expect(await harness.controller.setTabAgentPaused('active', false)).toBe(false)
    harness.state.value.agentControlLocked = true
    expect(await harness.controller.setTabAgentPaused('active', false)).toBe(false)
  })

  it('takes a tab over even when its agents were already paused, and only once', async () => {
    const harness = createHarness()
    harness.browser.setTabAgentPaused.mockImplementation(async (id: string, agentPaused: boolean, options?: { takeOver?: boolean }) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map(candidate => candidate.id === id
        ? { ...candidate, agentPaused, ...(options?.takeOver ? { takenOverAt: 1 } : {}) }
        : candidate)
    }))
    expect(await harness.controller.setTabAgentPaused('active', true)).toBe(true)
    expect(await harness.controller.setTabAgentPaused('active', true, { takeOver: true })).toBe(true)
    expect(await harness.controller.setTabAgentPaused('active', true, { takeOver: true })).toBe(true)
    expect(harness.browser.setTabAgentPaused.mock.calls).toEqual([['active', true], ['active', true, { takeOver: true }]])
    // A resume never carries the take-over option.
    expect(await harness.controller.setTabAgentPaused('active', false, { takeOver: true })).toBe(true)
    expect(harness.browser.setTabAgentPaused.mock.calls.at(-1)).toEqual(['active', false])
  })

  it('drops queued page and agent toggles after disposal or tab closure', async () => {
    for (const removed of ['controller', 'tab']) {
      const harness = createHarness()
      const operations = [harness.controller.togglePageLifecycle(tab()), harness.controller.toggleTabAgentPaused(tab())]
      if (removed === 'controller') harness.controller.dispose()
      else harness.state.value.tabs = []
      await Promise.all(operations)
      expect(harness.browser.setTabPageLifecycle).not.toHaveBeenCalled()
      expect(harness.browser.setTabAgentPaused).not.toHaveBeenCalled()
    }
  })

  it('keeps a toggle queue usable after an earlier mutation is rejected', async () => {
    const harness = createHarness()
    const failure = new Error('mute unavailable')
    harness.browser.setTabMuted
      .mockRejectedValueOnce(failure)
      .mockImplementationOnce(async (tabId, muted) => ({
        ...harness.state.value,
        tabs: harness.state.value.tabs.map((candidate) => candidate.id === tabId ? { ...candidate, muted } : candidate)
      }))

    const first = harness.controller.toggleTabMuted(tab())
    const second = harness.controller.toggleTabMuted(tab())

    await expect(first).rejects.toBe(failure)
    await expect(second).resolves.toBeUndefined()
    expect(harness.browser.setTabMuted.mock.calls.map(([, muted]) => muted)).toEqual([true, true])
    expect(harness.state.value.tabs[0]?.muted).toBe(true)
  })

  it('serializes rapid per-tab and global interaction-lock toggles', async () => {
    const harness = createHarness()
    harness.browser.setTabHumanInteractionLocked.mockImplementation(async (tabId, locked) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map((candidate) => candidate.id === tabId
        ? { ...candidate, humanInteractionLocked: locked }
        : candidate)
    }))
    harness.browser.setAllHumanInteractionLocked.mockImplementation(async (locked) => ({
      ...harness.state.value,
      allHumanInteractionLocked: locked
    }))

    await Promise.all([
      harness.controller.toggleTabHumanInteraction(),
      harness.controller.toggleTabHumanInteraction()
    ])
    await Promise.all([
      harness.controller.toggleAllHumanInteraction(),
      harness.controller.toggleAllHumanInteraction()
    ])

    expect(harness.browser.setTabHumanInteractionLocked.mock.calls.map(([, locked]) => locked)).toEqual([true, false])
    expect(harness.browser.setAllHumanInteractionLocked.mock.calls.map(([locked]) => locked)).toEqual([true, false])
    expect(harness.state.value.tabs[0]?.humanInteractionLocked).toBe(false)
    expect(harness.state.value.allHumanInteractionLocked).toBe(false)
  })

  it('applies a tab unlock after a simultaneous global lock commits', async () => {
    const harness = createHarness()
    harness.state.value.tabs.push(tab({ id: 'other', active: false }))
    harness.browser.setAllHumanInteractionLocked.mockImplementation(async locked => ({
      ...harness.state.value,
      allHumanInteractionLocked: locked,
      tabs: harness.state.value.tabs.map(candidate => ({ ...candidate, humanInteractionInputLocked: locked }))
    }))
    harness.browser.setTabHumanInteractionLocked.mockImplementation(async (id, locked) => ({
      ...harness.state.value,
      tabs: harness.state.value.tabs.map(candidate => candidate.id === id
        ? { ...candidate, humanInteractionInputLocked: locked } : candidate)
    }))

    await Promise.all([
      harness.controller.toggleAllHumanInteraction(),
      harness.controller.toggleTabHumanInteraction()
    ])

    expect(harness.browser.setTabHumanInteractionLocked).toHaveBeenCalledWith('active', false)
    expect(harness.state.value.allHumanInteractionLocked).toBe(true)
    expect(harness.state.value.tabs.map(candidate => candidate.humanInteractionInputLocked)).toEqual([false, true])
  })

  it('waits for a pending tab lock before dispatching the later global lock', async () => {
    const harness = createHarness()
    let finish!: (value: BrowserState) => void
    harness.browser.setTabHumanInteractionLocked.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = harness.controller.toggleTabHumanInteraction()
    const second = harness.controller.toggleAllHumanInteraction()
    // Advance queue admission while the native per-tab operation is unresolved.
    await Promise.resolve()
    await Promise.resolve()
    expect(harness.browser.setTabHumanInteractionLocked).toHaveBeenCalledOnce()
    expect(harness.browser.setAllHumanInteractionLocked).not.toHaveBeenCalled()
    finish(harness.state.value)
    await Promise.all([first, second])
    expect(harness.browser.setAllHumanInteractionLocked).toHaveBeenCalledWith(true)
  })

  it('owns guarded Developer Tools toggles and shell cleanup outside App.vue', async () => {
    const harness = createHarness()

    harness.home.value = true
    await harness.controller.toggleDeveloperTools()
    harness.home.value = false
    harness.activeTab.value = tab({ humanInteractionLocked: true })
    harness.state.value.tabs = [harness.activeTab.value]
    await harness.controller.toggleDeveloperTools()
    expect(harness.browser.toggleDevTools).not.toHaveBeenCalled()
    expect(harness.beforeToggleDeveloperTools).not.toHaveBeenCalled()

    harness.activeTab.value = tab()
    harness.state.value.tabs = [harness.activeTab.value]
    await harness.controller.toggleDeveloperTools()
    expect(harness.beforeToggleDeveloperTools).toHaveBeenCalledOnce()
    expect(harness.browser.toggleDevTools).toHaveBeenCalledWith('active')
  })

  it('opens the Console of Developer Tools as the toggle opens them, not on Home or a locked tab', async () => {
    const harness = createHarness()
    harness.home.value = true
    await harness.controller.showDeveloperToolsConsole()
    harness.home.value = false
    harness.activeTab.value = tab({ humanInteractionInputLocked: true })
    harness.state.value.tabs = [harness.activeTab.value]
    await harness.controller.showDeveloperToolsConsole()
    expect(harness.browser.showDevToolsConsole).not.toHaveBeenCalled()
    expect(harness.beforeToggleDeveloperTools).not.toHaveBeenCalled()

    harness.activeTab.value = tab()
    harness.state.value.tabs = [harness.activeTab.value]
    await harness.controller.showDeveloperToolsConsole()
    expect(harness.beforeToggleDeveloperTools).toHaveBeenCalledOnce()
    expect(harness.browser.showDevToolsConsole).toHaveBeenCalledWith('active')
    expect(harness.browser.toggleDevTools).not.toHaveBeenCalled()
  })

  it('allows Developer Tools for an effective per-tab global-lock exception', async () => {
    const harness = createHarness()
    harness.state.value.allHumanInteractionLocked = true
    harness.activeTab.value = tab({ humanInteractionLocked: true, humanInteractionInputLocked: false })
    harness.state.value.tabs = [harness.activeTab.value]
    await harness.controller.toggleDeveloperTools()
    expect(harness.beforeToggleDeveloperTools).toHaveBeenCalledOnce()
    expect(harness.browser.toggleDevTools).toHaveBeenCalledWith('active')
  })

  it('blocks Developer Tools when effective input is locked despite unlocked preferences', async () => {
    const harness = createHarness()
    harness.activeTab.value = tab({ humanInteractionInputLocked: true })
    harness.state.value.tabs = [harness.activeTab.value]
    await harness.controller.toggleDeveloperTools()
    expect(harness.beforeToggleDeveloperTools).not.toHaveBeenCalled()
    expect(harness.browser.toggleDevTools).not.toHaveBeenCalled()
  })

  it('preserves panels when an earlier input lock blocks queued Developer Tools', async () => {
    const harness = createHarness()
    harness.browser.setAllHumanInteractionLocked.mockImplementation(async locked => ({
      ...harness.state.value,
      allHumanInteractionLocked: locked,
      tabs: harness.state.value.tabs.map(candidate => ({ ...candidate, humanInteractionInputLocked: locked }))
    }))
    await Promise.all([
      harness.controller.toggleAllHumanInteraction(),
      harness.controller.toggleDeveloperTools()
    ])
    expect(harness.state.value.allHumanInteractionLocked).toBe(true)
    expect(harness.beforeToggleDeveloperTools).not.toHaveBeenCalled()
    expect(harness.browser.toggleDevTools).not.toHaveBeenCalled()
  })

  it('allows queued Developer Tools after an earlier input unlock commits', async () => {
    const harness = createHarness()
    harness.state.value.allHumanInteractionLocked = true
    harness.browser.setAllHumanInteractionLocked.mockImplementation(async locked => ({
      ...harness.state.value,
      allHumanInteractionLocked: locked
    }))
    await Promise.all([
      harness.controller.toggleAllHumanInteraction(),
      harness.controller.toggleDeveloperTools()
    ])
    expect(harness.browser.toggleDevTools).toHaveBeenCalledWith('active')
    expect(harness.beforeToggleDeveloperTools).toHaveBeenCalledOnce()
  })

  it('does not close panels for queued Developer Tools after tab closure or disposal', async () => {
    for (const removed of ['tab', 'controller']) {
      const harness = createHarness()
      const operation = harness.controller.toggleDeveloperTools()
      if (removed === 'tab') harness.state.value.tabs = []
      else harness.controller.dispose()
      await operation
      expect(harness.beforeToggleDeveloperTools).not.toHaveBeenCalled()
      expect(harness.browser.toggleDevTools).not.toHaveBeenCalled()
    }
  })

  it('preserves shell panels when global interaction lock blocks Developer Tools', async () => {
    const harness = createHarness()
    harness.state.value = { ...harness.state.value, allHumanInteractionLocked: true }

    await harness.controller.toggleDeveloperTools()

    expect(harness.beforeToggleDeveloperTools).not.toHaveBeenCalled()
    expect(harness.browser.toggleDevTools).not.toHaveBeenCalled()
  })
})

describe('pending tab control feedback', () => {
  it('stays pending across queued tab and global locks until both settle', async () => {
    const harness = createHarness()
    let finishFirst!: (state: BrowserState) => void
    let finishSecond!: (state: BrowserState) => void
    harness.browser.setTabHumanInteractionLocked.mockReturnValueOnce(new Promise(resolve => { finishFirst = resolve }))
    harness.browser.setAllHumanInteractionLocked.mockReturnValueOnce(new Promise(resolve => { finishSecond = resolve }))
    const first = harness.controller.toggleTabHumanInteraction()
    const second = harness.controller.toggleAllHumanInteraction()
    expect(harness.controller.isTogglePending('interaction')).toBe(true)
    expect(harness.controller.isTogglePending('audio')).toBe(false)
    await vi.waitFor(() => expect(harness.browser.setTabHumanInteractionLocked).toHaveBeenCalledOnce())
    finishFirst(harness.state.value)
    await first
    expect(harness.controller.isTogglePending('interaction')).toBe(true)
    await vi.waitFor(() => expect(harness.browser.setAllHumanInteractionLocked).toHaveBeenCalledOnce())
    finishSecond(harness.state.value)
    await second
    expect(harness.controller.isTogglePending('interaction')).toBe(false)
  })

  it('clears pending feedback on rejection without claiming the toggle succeeded', async () => {
    const harness = createHarness()
    const pending = deferred<BrowserState>()
    harness.browser.setTabHumanInteractionLocked.mockReturnValueOnce(pending.promise)
    const operation = harness.controller.toggleTabHumanInteraction()
    const rejected = expect(operation).rejects.toThrow('Unable to lock')
    expect(harness.controller.isTogglePending('interaction')).toBe(true)
    pending.reject(new Error('Unable to lock'))
    await rejected
    expect(harness.controller.isTogglePending('interaction')).toBe(false)
    expect(harness.state.value.tabs[0]?.humanInteractionLocked).toBe(false)
  })

  it('clears pending feedback when disposed while an operation is running', async () => {
    const harness = createHarness()
    let finish!: (state: BrowserState) => void
    harness.browser.setTabMuted.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const operation = harness.controller.toggleTabMuted(tab())
    await vi.waitFor(() => expect(harness.browser.setTabMuted).toHaveBeenCalledOnce())
    expect(harness.controller.isTogglePending('audio')).toBe(true)
    harness.controller.dispose()
    expect(harness.controller.isTogglePending('audio')).toBe(false)
    finish(harness.state.value)
    await operation
    expect(harness.controller.isTogglePending('audio')).toBe(false)
  })
})
