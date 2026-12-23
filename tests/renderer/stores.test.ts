import { isReactive, nextTick, watch } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { BrowserState, RendererSettingsState } from '../../src/shared/types.js'
import { useBrowserStore } from '../../src/renderer/src/stores/browser.js'
import { useSettingsStore } from '../../src/renderer/src/stores/settings.js'

/** Main's readings so far: each state below is a later reading than those made before it. */
let readings = 0

function browserState(activeTabId: string | null = null): BrowserState {
  return {
    revision: ++readings,
    tabs: activeTabId
      ? [{
          id: activeTabId,
          title: 'Example',
          url: 'https://example.com/',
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
          devToolsOpen: false
        }]
      : [],
    closedTabs: [],
    activeTabId,
    allHumanInteractionLocked: false,
    mcpUrl: 'http://127.0.0.1:47812/mcp',
    profilePath: '/profile',
    mcpTabGroups: [],
    savedTabGroups: []
  }
}

function settingsState(locale: 'en-US' | 'uk-UA' = 'en-US'): RendererSettingsState {
  return {
    settings: {
      theme: 'system',
      interfaceScale: 1.1,
      tabPosition: 'top',
      useSystemTitleBar: false,
      searchEngine: 'google',
      siteSearches: [],
      hideInTray: true,
      launchAtStartup: false,
      launchMinimized: false,
      attentionSound: true,
      attentionSoundCue: 'warning',
      challengeDetectionEnabled: false,
      omitAgentUrlDetail: false,
      allowWebsiteFileSaving: false,
      sitePermissionsBlockedByDefault: [],
      secureDnsMode: 'automatic',
      secureDnsTemplate: '',
      followAgentActivity: false,
      showAgentCursor: true,
      pinAgentLiveStatus: false,
      mcpRemoteAccess: false,
      mcpAuthentication: false,
      mcpPort: 47_812,
      mcpToolSet: 'essentials',
      downloadDirectory: null,
      askWhereToSaveDownloads: false,
      saveDialogDirectory: null,
      memorySaverEnabled: true,
      memorySaverTimeoutMinutes: 60,
      graphicsAcceleration: true,
      checkForUpdatesOnStartup: true,
      languagePreference: locale,
      spellCheck: true,
      spellCheckLanguages: []
    },
    systemTheme: 'dark',
    systemLocale: locale,
    resolvedLocale: locale
  }
}

function deferred<Value>(): {
  promise: Promise<Value>
  resolve: (value: Value) => void
  reject: (error: unknown) => void
} {
  let resolve!: (value: Value) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function installBrowserApi(options: {
  getState: () => Promise<BrowserState>
  onStateChanged: (listener: (state: BrowserState) => void) => () => void
  selectTab?: (tabId: string) => Promise<BrowserState>
  stateDrawn?: () => void
}): void {
  Object.defineProperty(window, 'hronaut', { configurable: true, value: { stateDrawn: () => undefined, ...options } })
}

function installSettingsApi(options: {
  getRendererState: () => Promise<RendererSettingsState>
  onRendererStateChanged: (listener: (state: RendererSettingsState) => void) => () => void
  resetAppearance?: () => Promise<RendererSettingsState>
  resetGeneral?: () => Promise<RendererSettingsState>
  setLanguagePreference?: (preference: RendererSettingsState['settings']['languagePreference']) => Promise<RendererSettingsState>
}): void {
  Object.defineProperty(window, 'hronautSettings', { configurable: true, value: options })
}

describe('browser Pinia store lifecycle', () => {
  it('protects a newer IPC event from a stale initialization response and avoids duplicate subscriptions', async () => {
    const pending = deferred<BrowserState>()
    let listener: ((state: BrowserState) => void) | undefined
    const stale = browserState('stale-tab')
    const unsubscribe = vi.fn()
    const getState = vi.fn(() => pending.promise)
    const onStateChanged = vi.fn((next: (state: BrowserState) => void) => {
      listener = next
      return unsubscribe
    })
    installBrowserApi({ getState, onStateChanged })
    const store = useBrowserStore()

    const first = store.initialize()
    const second = store.initialize()
    expect(getState).toHaveBeenCalledTimes(1)
    expect(onStateChanged).toHaveBeenCalledTimes(1)
    listener?.(browserState('event-tab'))
    pending.resolve(stale)
    await Promise.all([first, second])

    expect(store.state.activeTabId).toBe('event-tab')
    expect(store.initialized).toBe(true)
    store.dispose()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('preserves a browser event delivered while the listener is being attached', async () => {
    const stale = browserState('stale-tab')
    installBrowserApi({
      getState: async () => stale,
      onStateChanged: (next) => {
        next(browserState('event-tab'))
        return vi.fn()
      }
    })
    const store = useBrowserStore()

    await store.initialize()

    expect(store.state.activeTabId).toBe('event-tab')
    store.dispose()
  })

  it('exposes initialization failure and retries with a fresh subscription', async () => {
    const failure = new Error('state unavailable')
    const getState = vi.fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(browserState('recovered'))
    const unsubscribers = [vi.fn(), vi.fn()]
    let subscriptionIndex = 0
    const onStateChanged = vi.fn((_listener: (state: BrowserState) => void) => unsubscribers[subscriptionIndex++] ?? vi.fn())
    installBrowserApi({ getState, onStateChanged })
    const store = useBrowserStore()

    await expect(store.initialize()).rejects.toBe(failure)
    expect(store.initialized).toBe(false)
    expect(store.initializationError).toBe(failure)
    expect(unsubscribers[0]).toHaveBeenCalledOnce()
    await store.initialize()
    expect(store.state.activeTabId).toBe('recovered')
    expect(onStateChanged).toHaveBeenCalledTimes(2)
  })

  it('settles a wait for the first browser state once a read succeeds, also after a failed one', async () => {
    const failure = new Error('state unavailable')
    const getState = vi.fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(browserState('recovered'))
    installBrowserApi({ getState, onStateChanged: () => vi.fn() })
    const store = useBrowserStore()
    let settled = false
    const waiting = store.whenInitialized().then(() => { settled = true })

    await expect(store.initialize()).rejects.toBe(failure)
    await Promise.resolve()
    expect(settled).toBe(false)
    await store.initialize()
    await waiting
    expect(store.state.activeTabId).toBe('recovered')
    // Once read, a wait settles at once.
    await expect(store.whenInitialized()).resolves.toBeUndefined()
    store.dispose()
  })

  it('keeps a leaked browser listener inert when failed initialization cleanup throws', async () => {
    const sourceError = new Error('state unavailable')
    const getState = vi.fn()
      .mockRejectedValueOnce(sourceError)
      .mockResolvedValueOnce(browserState('recovered'))
    const listeners: Array<(state: BrowserState) => void> = []
    const onStateChanged = vi.fn((listener: (state: BrowserState) => void) => {
      listeners.push(listener)
      if (listeners.length === 1) {
        return () => {
          throw new Error('browser listener already closed')
        }
      }
      return vi.fn()
    })
    installBrowserApi({ getState, onStateChanged })
    const store = useBrowserStore()

    await expect(store.initialize()).rejects.toThrow()
    expect(store.initializationError).toBe(sourceError)

    listeners[0]?.(browserState('stale-listener'))
    expect(store.state.activeTabId).toBeNull()

    await expect(store.initialize()).resolves.toBeUndefined()
    expect(store.state.activeTabId).toBe('recovered')
    expect(onStateChanged).toHaveBeenCalledTimes(2)
    store.dispose()
  })

  it('reports incomplete browser listener cleanup in the interface language', async () => {
    useSettingsStore().hydrate(settingsState('uk-UA'))
    const sourceError = new Error('state unavailable')
    const cleanupError = new Error('browser listener already closed')
    installBrowserApi({
      getState: vi.fn().mockRejectedValueOnce(sourceError),
      onStateChanged: vi.fn(() => () => { throw cleanupError })
    })
    const store = useBrowserStore()

    const failure = await store.initialize().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(AggregateError)
    expect((failure as AggregateError).message).toBe('Не вдалося ініціалізувати браузер, а слухачів його подій не вдалося повністю відключити.')
    expect((failure as AggregateError).errors).toEqual([sourceError, cleanupError])
  })

  it('delegates actions and does not apply events after disposal', async () => {
    let listener: ((state: BrowserState) => void) | undefined
    const selectTab = vi.fn(async (tabId: string) => browserState(tabId))
    installBrowserApi({
      getState: async () => browserState(),
      onStateChanged: (next) => {
        listener = next
        return vi.fn()
      },
      selectTab
    })
    const store = useBrowserStore()
    await store.initialize()
    await store.selectTab('selected')
    expect(selectTab).toHaveBeenCalledWith('selected')
    expect(store.activeTab?.id).toBe('selected')
    store.dispose()
    listener?.(browserState('ignored'))
    await nextTick()
    expect(store.state.activeTabId).toBe('selected')
  })

  it('does not let a delayed action response overwrite a newer browser event', async () => {
    const action = deferred<BrowserState>()
    let listener: ((state: BrowserState) => void) | undefined
    installBrowserApi({
      getState: async () => browserState('initial'),
      onStateChanged: (next) => {
        listener = next
        return vi.fn()
      }
    })
    const store = useBrowserStore()
    await store.initialize()

    const syncing = store.syncOperation(action.promise)
    const stale = browserState('stale-response')
    listener?.(browserState('newer-event'))
    action.resolve(stale)
    await syncing

    expect(store.state.activeTabId).toBe('newer-event')
    store.dispose()
  })

  it('does not let an older action response overwrite a newer response', async () => {
    installBrowserApi({
      getState: async () => browserState('initial'),
      onStateChanged: () => vi.fn()
    })
    const store = useBrowserStore()
    await store.initialize()
    const older = deferred<BrowserState>()
    const newer = deferred<BrowserState>()

    const olderSync = store.syncOperation(older.promise)
    const newerSync = store.syncOperation(newer.promise)
    const olderResponse = browserState('older-response')
    newer.resolve(browserState('newer-response'))
    await newerSync
    older.resolve(olderResponse)
    await olderSync

    expect(store.state.activeTabId).toBe('newer-response')
    store.dispose()
  })

  it('syncs a state in hand or a pending one, and still lets a newer response win', async () => {
    installBrowserApi({
      getState: async () => browserState('initial'),
      onStateChanged: () => vi.fn()
    })
    const store = useBrowserStore()
    await store.initialize()

    await store.sync(browserState('in-hand'))
    expect(store.state.activeTabId).toBe('in-hand')

    const older = deferred<BrowserState>()
    const olderSync = store.sync(older.promise)
    const olderState = browserState('older')
    await store.sync(browserState('newer'))
    older.resolve(olderState)
    await olderSync
    expect(store.state.activeTabId).toBe('newer')
    store.dispose()
  })

  it('keeps the latest browser action authoritative when responses settle in request order', async () => {
    installBrowserApi({
      getState: async () => browserState('initial'),
      onStateChanged: () => vi.fn()
    })
    const store = useBrowserStore()
    await store.initialize()
    const older = deferred<BrowserState>()
    const newer = deferred<BrowserState>()

    const olderSync = store.syncOperation(older.promise)
    const newerSync = store.syncOperation(newer.promise)
    older.resolve(browserState('older-response'))
    await olderSync
    newer.resolve(browserState('newer-response'))
    await newerSync

    expect(store.state.activeTabId).toBe('newer-response')
    store.dispose()
  })

  it('accepts the latest successful browser response when a newer action fails', async () => {
    installBrowserApi({
      getState: async () => browserState('initial'),
      onStateChanged: () => vi.fn()
    })
    const store = useBrowserStore()
    await store.initialize()
    const older = deferred<BrowserState>()
    const newer = deferred<BrowserState>()
    const failure = new Error('newer action failed')

    const olderSync = store.syncOperation(older.promise)
    const newerSync = store.syncOperation(newer.promise)
    older.resolve(browserState('successful-response'))
    await olderSync
    newer.reject(failure)
    await expect(newerSync).rejects.toBe(failure)

    expect(store.state.activeTabId).toBe('successful-response')
    store.dispose()
  })

  // A published state and a reply can be read in either order; what the shell keeps says which is newer, not when it came.
  it('applies an action response newer than a browser event that arrived while it waited', async () => {
    const action = deferred<BrowserState>()
    let listener: ((state: BrowserState) => void) | undefined
    installBrowserApi({ getState: async () => browserState('initial'), onStateChanged: (next) => { listener = next; return vi.fn() } })
    const store = useBrowserStore()
    await store.initialize()

    const syncing = store.syncOperation(action.promise)
    listener?.(browserState('event-before-the-action'))
    action.resolve(browserState('after-the-action'))
    await syncing
    expect(store.state.activeTabId).toBe('after-the-action')
    store.dispose()
  })

  it('ignores an action response that settles after disposal', async () => {
    installBrowserApi({
      getState: async () => browserState('initial'),
      onStateChanged: () => vi.fn()
    })
    const store = useBrowserStore()
    await store.initialize()
    const action = deferred<BrowserState>()
    const syncing = store.syncOperation(action.promise)

    store.dispose()
    action.resolve(browserState('disposed-response'))
    await syncing

    expect(store.state.activeTabId).toBe('initial')
  })

  it('tells main once it drew each published state, so main sends the next only then', async () => {
    let listener: ((state: BrowserState) => void) | undefined
    const stateDrawn = vi.fn()
    const selectTab = vi.fn(async (tabId: string) => browserState(tabId))
    installBrowserApi({ getState: async () => browserState('initial'), onStateChanged: (next) => { listener = next; return vi.fn() }, selectTab, stateDrawn })
    const store = useBrowserStore()
    await store.initialize()
    // The state read at start and an action's reply are answers, not publications.
    await store.selectTab('selected')
    await nextTick()
    expect(stateDrawn).not.toHaveBeenCalled()

    let shownTabId: string | null | undefined
    let shownWhenDrawn: string | null | undefined
    stateDrawn.mockImplementation(() => { shownWhenDrawn = shownTabId })
    const unwatch = watch(() => store.state.activeTabId, (id) => { shownTabId = id })
    try {
      listener?.(browserState('published'))
      expect(stateDrawn).not.toHaveBeenCalled()
      await nextTick()
      expect(stateDrawn).toHaveBeenCalledTimes(1)
      // It was drawn first: what follows the state had already run.
      expect(shownWhenDrawn).toBe('published')
    } finally {
      unwatch()
      store.dispose()
    }
    // A store that stopped listening draws nothing more, so it says nothing.
    listener?.(browserState('after dispose'))
    await nextTick()
    expect(stateDrawn).toHaveBeenCalledTimes(1)
  })

  it('keeps the tabs that did not change, so only the changed tab draws again', async () => {
    let listener: ((state: BrowserState) => void) | undefined
    const twoTabs = (secondTitle: string): BrowserState => {
      const state = browserState('first')
      return { ...state, tabs: [state.tabs[0], { ...state.tabs[0], id: 'second', title: secondTitle, active: false }] }
    }
    installBrowserApi({ getState: async () => twoTabs('Loading'), onStateChanged: (next) => { listener = next; return vi.fn() } })
    const store = useBrowserStore()
    await store.initialize()
    const [first, second] = store.state.tabs
    const workspaces = store.state.mcpTabGroups

    listener?.(twoTabs('Loaded'))
    expect(store.state.tabs[0]).toBe(first)
    expect(store.state.tabs[1]).not.toBe(second)
    expect(store.state.tabs[1].title).toBe('Loaded')
    expect(store.state.mcpTabGroups).toBe(workspaces)

    const tabs = store.state.tabs
    listener?.(twoTabs('Loaded'))
    expect(store.state.tabs).toBe(tabs)
    listener?.({ ...twoTabs('Loaded'), tabs: [...twoTabs('Loaded').tabs].reverse() })
    expect(store.state.tabs.map(tab => tab.id)).toEqual(['second', 'first'])
    expect(store.state.tabs[1]).toBe(first)
    store.dispose()
  })

  it('keeps the split view and the followed agent while they stay equal, so what shows them does not draw again', async () => {
    let listener: ((state: BrowserState) => void) | undefined
    const split = (ratio: number): BrowserState => ({
      ...browserState('first'),
      splitView: { firstTabId: 'first', secondTabId: 'second', orientation: 'vertical', ratio },
      agentFollow: { tabId: 'first', agentName: 'Claude' }
    })
    installBrowserApi({ getState: async () => split(0.5), onStateChanged: (next) => { listener = next; return vi.fn() } })
    const store = useBrowserStore()
    await store.initialize()
    const { splitView, agentFollow } = store.state

    listener?.(split(0.5))
    expect(store.state.splitView).toBe(splitView)
    expect(store.state.agentFollow).toBe(agentFollow)

    listener?.(split(0.7))
    expect(store.state.splitView).not.toBe(splitView)
    expect(store.state.splitView?.ratio).toBe(0.7)
    expect(store.state.agentFollow).toBe(agentFollow)

    listener?.(browserState('first'))
    expect('splitView' in store.state).toBe(false)
    expect('agentFollow' in store.state).toBe(false)
    store.dispose()
  })

  // Under four agents the shell spent 8% of its time in Vue's proxies around the state's tabs, read on every draw of
  // the tab strip, though the shell never changes a state it got.
  it('keeps each state as it arrived, without Vue proxies around its tabs, and still updates what reads it', async () => {
    let listener: ((state: BrowserState) => void) | undefined
    installBrowserApi({ getState: async () => browserState('first'), onStateChanged: (next) => { listener = next; return vi.fn() } })
    const store = useBrowserStore()
    const titles: string[] = []
    const unwatch = watch(() => store.state.tabs[0]?.title, (title) => { if (title) titles.push(title) })
    try {
      await store.initialize()
      expect(isReactive(store.state)).toBe(false)
      expect(isReactive(store.state.tabs[0])).toBe(false)
      titles.length = 0
      const next = browserState('first')
      next.tabs[0].title = 'Loaded'
      listener?.(next)
      await nextTick()
      expect(titles).toEqual(['Loaded'])
      expect(store.state.tabs[0]).toBe(next.tabs[0])
    } finally {
      unwatch()
      store.dispose()
    }
  })

  // Under four agents main took 45 ms at the median to answer a tab click; the shell now shows the click at once.
  describe('guesses of the person\'s tab actions', () => {
    /** Tabs a and b, with the given one shown and an optional title for b, as a state main sends. */
    function twoTabs(activeTabId: 'a' | 'b', titleOfB = 'B'): BrowserState {
      const state = browserState('a')
      const b = { ...state.tabs[0], id: 'b', title: titleOfB, url: 'https://example.org/' }
      state.tabs = [{ ...state.tabs[0], active: activeTabId === 'a' }, { ...b, active: activeTabId === 'b' }]
      state.activeTabId = activeTabId
      return state
    }

    async function storeWith(initial: BrowserState, selectTab?: (tabId: string) => Promise<BrowserState>) {
      let listener: ((state: BrowserState) => void) | undefined
      installBrowserApi({ getState: async () => initial, onStateChanged: (next) => { listener = next; return vi.fn() }, selectTab })
      const store = useBrowserStore()
      await store.initialize()
      return { store, publish: (next: BrowserState) => listener?.(next) }
    }

    it('shows a selected tab before main answers, and main\'s answer after', async () => {
      const answer = deferred<BrowserState>()
      const { store } = await storeWith(twoTabs('a'), () => answer.promise)
      const selecting = store.selectTab('b')
      expect(store.state.activeTabId).toBe('b')
      expect(store.state.tabs.map((tab) => tab.active)).toEqual([false, true])
      expect(store.activeTab?.id).toBe('b')
      answer.resolve(twoTabs('b', 'B answered'))
      await selecting
      expect(store.state.activeTabId).toBe('b')
      expect(store.state.tabs[1].title).toBe('B answered')
      store.dispose()
    })

    it('keeps the guess over a state main published before it handled the action', async () => {
      const answer = deferred<BrowserState>()
      const { store, publish } = await storeWith(twoTabs('a'), () => answer.promise)
      const selecting = store.selectTab('b')
      publish(twoTabs('a', 'B loaded'))
      // The published change shows, under the guess: the tab strip does not jump back to a.
      expect(store.state.activeTabId).toBe('b')
      expect(store.state.tabs[1].title).toBe('B loaded')
      publish(twoTabs('b', 'B selected'))
      answer.resolve(twoTabs('b', 'B selected'))
      await selecting
      expect(store.state.activeTabId).toBe('b')
      expect(store.state.tabs[1].title).toBe('B selected')
      store.dispose()
    })

    it('shows main\'s state again when the action fails or main does something else', async () => {
      const refused = deferred<BrowserState>()
      const { store, publish } = await storeWith(twoTabs('a'), () => refused.promise)
      const selecting = store.selectTab('b')
      expect(store.state.activeTabId).toBe('b')
      refused.reject(new Error('refused'))
      await expect(selecting).rejects.toThrow('refused')
      expect(store.state.activeTabId).toBe('a')
      expect(store.state.tabs.map((tab) => tab.active)).toEqual([true, false])

      // A state that arrived meanwhile wins over the answer, and still replaces the guess once the action settles.
      const answer = deferred<BrowserState>()
      const other = store.syncOperation(answer.promise, (state) => ({ ...state, activeTabId: 'b' }))
      const answered = twoTabs('b')
      publish(twoTabs('a', 'B after'))
      expect(store.state.activeTabId).toBe('b')
      answer.resolve(answered)
      await other
      expect(store.state.activeTabId).toBe('a')
      expect(store.state.tabs[1].title).toBe('B after')
      store.dispose()
    })

    it('shows the newest of several waiting guesses, and the newest answer once all settle', async () => {
      const first = deferred<BrowserState>()
      const second = deferred<BrowserState>()
      const { store } = await storeWith(twoTabs('a'))
      const toB = store.syncOperation(first.promise, (state) => ({ ...state, activeTabId: 'b' }))
      const toA = store.syncOperation(second.promise, (state) => ({ ...state, activeTabId: 'a' }))
      expect(store.state.activeTabId).toBe('a')
      first.resolve(twoTabs('b'))
      await toB
      // The newer action still waits, so its guess still shows.
      expect(store.state.activeTabId).toBe('a')
      second.resolve(twoTabs('a', 'B after both'))
      await toA
      expect(store.state.activeTabId).toBe('a')
      expect(store.state.tabs[1].title).toBe('B after both')
      store.dispose()
    })

    it('keeps the objects of tabs a guess left alone, so their rows do not draw again', async () => {
      const answer = deferred<BrowserState>()
      const initial = twoTabs('a')
      initial.tabs.push({ ...initial.tabs[1], id: 'c', active: false })
      const { store } = await storeWith(initial, () => answer.promise)
      const c = store.state.tabs[2]
      const selecting = store.selectTab('b')
      expect(store.state.tabs[2]).toBe(c)
      const answered = { ...structuredClone(initial), revision: initial.revision + 1 }
      answered.activeTabId = 'b'
      answered.tabs[0].active = false
      answered.tabs[1].active = true
      answer.resolve(answered)
      await selecting
      expect(store.state.tabs[2]).toBe(c)
      store.dispose()
    })

    it('shows main\'s answer, not the guess, when main answers without doing what was guessed', async () => {
      const answer = deferred<BrowserState>()
      const { store } = await storeWith(twoTabs('a'), () => answer.promise)
      const selecting = store.selectTab('b')
      expect(store.state.activeTabId).toBe('b')
      answer.resolve(twoTabs('a', 'B answered'))
      await selecting
      expect(store.state.activeTabId).toBe('a')
      expect(store.state.tabs.map((tab) => tab.active)).toEqual([true, false])
      expect(store.state.tabs[1].title).toBe('B answered')
      store.dispose()
    })

    it('drops the guess of an action sent earlier once a later one settles, as main had both by then', async () => {
      const toB = deferred<BrowserState>()
      const toA = deferred<BrowserState>()
      const { store, publish } = await storeWith(twoTabs('a'))
      const answeredFirst = twoTabs('b')
      const first = store.syncOperation(toB.promise, (state) => ({ ...state, activeTabId: 'b' }))
      const second = store.syncOperation(toA.promise, (state) => ({ ...state, activeTabId: 'a', allTabsMuted: true }))
      publish(twoTabs('a'))
      toA.resolve({ ...twoTabs('a'), allTabsMuted: true })
      await second
      expect(store.state.activeTabId).toBe('a')
      toB.resolve(answeredFirst)
      await first
      expect(store.state.activeTabId).toBe('a')
      store.dispose()
    })

    it('shows an earlier answer without the guess of a later action that failed', async () => {
      const earlier = deferred<BrowserState>()
      const refused = deferred<BrowserState>()
      const { store } = await storeWith(twoTabs('a'), () => refused.promise)
      const pause = store.syncOperation(earlier.promise)
      const selecting = store.selectTab('b')
      earlier.resolve(twoTabs('a', 'B paused'))
      await pause
      refused.reject(new Error('refused'))
      await expect(selecting).rejects.toThrow('refused')
      expect(store.state.activeTabId).toBe('a')
      expect(store.state.tabs[1].title).toBe('B paused')
      store.dispose()
    })

    it('shows a sleeping or loading tab only once main does, since main shows it only after it wakes', async () => {
      const answer = deferred<BrowserState>()
      const initial = twoTabs('a')
      initial.tabs[1] = { ...initial.tabs[1], sleeping: true }
      const { store } = await storeWith(initial, () => answer.promise)
      const selecting = store.selectTab('b')
      expect(store.state.activeTabId).toBe('a')
      answer.resolve(twoTabs('b'))
      await selecting
      expect(store.state.activeTabId).toBe('b')
      store.dispose()
    })
  })
})

describe('settings Pinia store lifecycle', () => {
  it('accepts one authoritative renderer snapshot from a General reset', async () => {
    const resetState: RendererSettingsState = {
      ...settingsState('en-US'),
      settings: { ...settingsState('en-US').settings, languagePreference: 'system' }
    }
    const resetGeneral = vi.fn(async () => resetState)
    installSettingsApi({
      getRendererState: async () => settingsState('uk-UA'),
      onRendererStateChanged: () => vi.fn(),
      resetGeneral
    })
    const store = useSettingsStore()
    await store.initialize()

    await expect(store.resetGeneral()).resolves.toEqual(resetState)

    expect(resetGeneral).toHaveBeenCalledOnce()
    expect(store.settings.languagePreference).toBe('system')
    expect(store.resolvedLocale).toBe('en-US')
    store.dispose()
  })

  it('accepts one authoritative renderer snapshot from an Appearance reset', async () => {
    const resetState: RendererSettingsState = {
      ...settingsState('en-US'),
      settings: {
        ...settingsState('en-US').settings,
        interfaceScale: 1,
        languagePreference: 'system'
      }
    }
    const resetAppearance = vi.fn(async () => resetState)
    installSettingsApi({
      getRendererState: async () => settingsState('uk-UA'),
      onRendererStateChanged: () => vi.fn(),
      resetAppearance
    })
    const store = useSettingsStore()
    await store.initialize()

    await expect(store.resetAppearance()).resolves.toEqual(resetState)

    expect(resetAppearance).toHaveBeenCalledOnce()
    expect(store.settings.interfaceScale).toBe(1)
    expect(store.settings.languagePreference).toBe('system')
    expect(store.resolvedLocale).toBe('en-US')
    store.dispose()
  })

  it('keeps settings, system theme, and locale synchronized without an initialization race', async () => {
    const pending = deferred<RendererSettingsState>()
    let listener: ((state: RendererSettingsState) => void) | undefined
    installSettingsApi({
      getRendererState: () => pending.promise,
      onRendererStateChanged: (next) => {
        listener = next
        return vi.fn()
      }
    })
    const store = useSettingsStore()
    const initializing = store.initialize()
    listener?.(settingsState('uk-UA'))
    pending.resolve(settingsState('en-US'))
    await initializing

    expect(store.resolvedLocale).toBe('uk-UA')
    expect(store.systemTheme).toBe('dark')
    expect(store.settings.languagePreference).toBe('uk-UA')
    // Main says what shows behind the rail; a state without it means the solid surface.
    expect(store.windowMaterial).toBeNull()
    listener?.({ ...settingsState('uk-UA'), windowMaterial: 'mica' })
    expect(store.windowMaterial).toBe('mica')
    listener?.(settingsState('uk-UA'))
    expect(store.windowMaterial).toBeNull()
  })

  it('preserves settings delivered while the listener is being attached', async () => {
    installSettingsApi({
      getRendererState: async () => settingsState('en-US'),
      onRendererStateChanged: (next) => {
        next(settingsState('uk-UA'))
        return vi.fn()
      }
    })
    const store = useSettingsStore()

    await store.initialize()

    expect(store.resolvedLocale).toBe('uk-UA')
    expect(store.settings.languagePreference).toBe('uk-UA')
    store.dispose()
  })

  it('unsubscribes on failure and can retry', async () => {
    const failure = new Error('settings unavailable')
    const getRendererState = vi.fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(settingsState())
    const unsubscribe = vi.fn()
    installSettingsApi({ getRendererState, onRendererStateChanged: () => unsubscribe })
    const store = useSettingsStore()

    await expect(store.initialize()).rejects.toBe(failure)
    expect(unsubscribe).toHaveBeenCalledOnce()
    await store.initialize()
    expect(store.initialized).toBe(true)
    expect(getRendererState).toHaveBeenCalledTimes(2)
  })

  it('keeps a leaked settings listener inert when failed initialization cleanup throws', async () => {
    const sourceError = new Error('settings unavailable')
    const getRendererState = vi.fn()
      .mockRejectedValueOnce(sourceError)
      .mockResolvedValueOnce(settingsState('en-US'))
    const listeners: Array<(state: RendererSettingsState) => void> = []
    const onRendererStateChanged = vi.fn((listener: (state: RendererSettingsState) => void) => {
      listeners.push(listener)
      if (listeners.length === 1) {
        return () => {
          throw new Error('settings listener already closed')
        }
      }
      return vi.fn()
    })
    installSettingsApi({ getRendererState, onRendererStateChanged })
    const store = useSettingsStore()

    await expect(store.initialize()).rejects.toThrow()
    expect(store.initializationError).toBe(sourceError)

    listeners[0]?.(settingsState('uk-UA'))
    expect(store.resolvedLocale).toBe('en-US')

    await expect(store.initialize()).resolves.toBeUndefined()
    expect(store.initialized).toBe(true)
    expect(store.resolvedLocale).toBe('en-US')
    expect(onRendererStateChanged).toHaveBeenCalledTimes(2)
    store.dispose()
  })

  it('reports incomplete settings listener cleanup in the language the settings were hydrated with', async () => {
    const sourceError = new Error('settings unavailable')
    const cleanupError = new Error('settings listener already closed')
    installSettingsApi({
      getRendererState: vi.fn().mockRejectedValueOnce(sourceError),
      onRendererStateChanged: vi.fn(() => () => { throw cleanupError })
    })
    const store = useSettingsStore()
    store.hydrate(settingsState('uk-UA'))

    const failure = await store.initialize().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(AggregateError)
    expect((failure as AggregateError).message).toBe('Не вдалося ініціалізувати налаштування, а слухачів їхніх подій не вдалося повністю відключити.')
    expect((failure as AggregateError).errors).toEqual([sourceError, cleanupError])
  })

  it('does not let an older settings response overwrite a newer response', async () => {
    installSettingsApi({
      getRendererState: async () => settingsState(),
      onRendererStateChanged: () => vi.fn()
    })
    const store = useSettingsStore()
    await store.initialize()
    const older = deferred<RendererSettingsState['settings']>()
    const newer = deferred<RendererSettingsState['settings']>()

    const olderApply = store.applySettings(older.promise)
    const newerApply = store.applySettings(newer.promise)
    newer.resolve({ ...settingsState().settings, theme: 'dark' })
    await newerApply
    older.resolve({ ...settingsState().settings, theme: 'light' })
    await olderApply

    expect(store.settings.theme).toBe('dark')
    store.dispose()
  })

  it('keeps the latest settings request authoritative when responses settle in request order', async () => {
    installSettingsApi({
      getRendererState: async () => settingsState(),
      onRendererStateChanged: () => vi.fn()
    })
    const store = useSettingsStore()
    await store.initialize()
    const older = deferred<RendererSettingsState['settings']>()
    const newer = deferred<RendererSettingsState['settings']>()

    const olderApply = store.applySettings(older.promise)
    const newerApply = store.applySettings(newer.promise)
    older.resolve({ ...settingsState().settings, theme: 'light' })
    await olderApply
    newer.resolve({ ...settingsState().settings, theme: 'galactic' })
    await newerApply

    expect(store.settings.theme).toBe('galactic')
    store.dispose()
  })

  it('coordinates full renderer snapshots with concurrent settings responses', async () => {
    const reset = deferred<RendererSettingsState>()
    installSettingsApi({
      getRendererState: async () => settingsState(),
      onRendererStateChanged: () => vi.fn(),
      resetAppearance: () => reset.promise
    })
    const store = useSettingsStore()
    await store.initialize()
    const older = deferred<RendererSettingsState['settings']>()
    const olderApply = store.applySettings(older.promise)
    const resetting = store.resetAppearance()

    older.resolve({ ...settingsState().settings, theme: 'light' })
    await olderApply
    reset.resolve({
      ...settingsState('uk-UA'),
      settings: { ...settingsState('uk-UA').settings, theme: 'matrix' }
    })
    await resetting

    expect(store.settings.theme).toBe('matrix')
    expect(store.resolvedLocale).toBe('uk-UA')
    store.dispose()
  })

  it('ignores a settings response that settles after disposal', async () => {
    installSettingsApi({
      getRendererState: async () => settingsState(),
      onRendererStateChanged: () => vi.fn()
    })
    const store = useSettingsStore()
    await store.initialize()
    const operation = deferred<RendererSettingsState['settings']>()
    const applying = store.applySettings(operation.promise)

    store.dispose()
    operation.resolve({ ...settingsState().settings, theme: 'dark' })
    await applying

    expect(store.settings.theme).toBe('system')
  })

  it('ignores a locale response that settles after disposal', async () => {
    const operation = deferred<RendererSettingsState>()
    installSettingsApi({
      getRendererState: async () => settingsState(),
      onRendererStateChanged: () => vi.fn(),
      setLanguagePreference: () => operation.promise
    })
    const store = useSettingsStore()
    await store.initialize()
    const changing = store.setLanguagePreference('uk-UA')

    store.dispose()
    operation.resolve(settingsState('uk-UA'))
    await changing

    expect(store.resolvedLocale).toBe('en-US')
    expect(store.settings.languagePreference).toBe('en-US')
  })
})
