import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { translate } from '../locale-messages.js'
import type {
  BrowserState,
  BrowserTabState,
  NavigateOptions,
  NewTabOptions
} from '../../../shared/types.js'
import { guessTabSelected, type BrowserStateGuess } from './browser-state-guesses.js'
import { reuseUnchangedBrowserState } from './browser-state-reuse.js'
import { useSettingsStore } from './settings.js'

export function emptyBrowserState(): BrowserState {
  return {
    revision: 0,
    tabs: [],
    closedTabs: [],
    activeTabId: null,
    allHumanInteractionLocked: false,
    mcpUrl: '',
    profilePath: '',
    mcpTabGroups: [],
    savedTabGroups: []
  }
}

export const useBrowserStore = defineStore('browser', () => {
  // Each state replaces the last as a whole, and the shell never changes one, so the state is not made deeply reactive:
  // reading a tab's fields through Vue's proxies cost the shell more than drawing them while several agents worked.
  const state = shallowRef<BrowserState>(emptyBrowserState())
  const settings = useSettingsStore()
  const initialized = ref(false)
  const initializing = ref(false)
  const initializationError = ref<unknown>(null)
  const activeTab = computed(() => state.value.tabs.find((tab) => tab.id === state.value.activeTabId))
  const activeWorkspace = computed(() => {
    const activeWorkspaceId = activeTab.value?.mcpGroupId
    return state.value.mcpTabGroups.find((workspace) => workspace.id === activeWorkspaceId)
  })
  const allHumanInteractionLocked = computed(() => state.value.allHumanInteractionLocked)
  // Components take these instead of the state itself, which is new with every change: a component given a new state
  // draws again whole, while one that reads it through these draws again only when what it shows of it changed.
  const readState = (): BrowserState => state.value
  const readTabs = (): readonly BrowserTabState[] => state.value.tabs

  let generation = 0
  let operationSequence = 0
  let initializePromise: Promise<void> | null = null
  let unsubscribe: (() => void) | null = null
  // The newest state main sent or answered, and the guesses of the person's actions still waiting for main, which the
  // shell shows over it in the order they were made.
  let authoritative = state.value
  const guesses = new Map<number, BrowserStateGuess>()

  function show(): void {
    let next = authoritative
    for (const guess of guesses.values()) next = guess(next)
    state.value = reuseUnchangedBrowserState(state.value, next)
  }

  /** Shows a state main sent or answered with, unless the shell already has a newer one: they arrive in any order. */
  function acceptAuthoritativeState(next: BrowserState): void {
    if (next.revision > authoritative.revision) authoritative = next
    show()
  }

  function detachListener(): void {
    const current = unsubscribe
    unsubscribe = null
    current?.()
  }

  async function initialize(): Promise<void> {
    if (initialized.value) return
    if (initializePromise) return initializePromise
    const currentGeneration = ++generation
    initializing.value = true
    initializationError.value = null
    unsubscribe = window.hronaut.onStateChanged((next) => {
      if (generation !== currentGeneration) return
      acceptAuthoritativeState(next)
      // Main sends the next state once this one is drawn, so states never queue up behind a slow draw.
      void nextTick(() => window.hronaut.stateDrawn())
    })
    initializePromise = window.hronaut.getState()
      .then((next) => {
        if (generation !== currentGeneration) return
        acceptAuthoritativeState(next)
        initialized.value = true
      })
      .catch((error: unknown) => {
        if (generation !== currentGeneration) return
        // Invalidate the callback before native cleanup. An unsubscribe
        // failure can leave the callback alive, but it must stay inert.
        generation += 1
        initializePromise = null
        initializing.value = false
        initializationError.value = error
        initialized.value = false
        const failures = [error]
        try {
          detachListener()
        } catch (cleanupError) {
          failures.push(cleanupError)
        }
        if (failures.length === 1) throw error
        // The startup toast shows this message, so it speaks the interface language.
        throw new AggregateError(failures, translate(settings.resolvedLocale, 'appErrors.startup.browserCleanupIncomplete'))
      })
      .finally(() => {
        if (generation === currentGeneration) {
          initializePromise = null
          initializing.value = false
        }
      })
    return initializePromise
  }

  /** Settles once the first browser state is read; after a failed read, once a retry reads it. */
  function whenInitialized(): Promise<void> {
    if (initialized.value) return Promise.resolve()
    return new Promise((resolve) => {
      const stop = watch(initialized, (ready) => {
        if (!ready) return
        stop()
        resolve()
      })
    })
  }

  function dispose(): void {
    generation += 1
    guesses.clear()
    initializePromise = null
    initialized.value = false
    initializing.value = false
    detachListener()
  }

  /**
   * Applies the state an action answers with. With a guess of what the action will do, the shell shows that at once,
   * over every state that arrives, until the action settles.
   */
  async function syncOperation(operation: Promise<BrowserState>, guess?: BrowserStateGuess): Promise<BrowserState> {
    const currentGeneration = generation
    const sequence = ++operationSequence
    if (guess) {
      guesses.set(sequence, guess)
      show()
    }
    // Main's state replaces the guess, and the guesses of actions sent before this one, which main has had since.
    const dropGuesses = (): void => {
      for (const guessSequence of [...guesses.keys()]) if (guessSequence <= sequence) guesses.delete(guessSequence)
    }
    try {
      const next = await operation
      if (generation === currentGeneration) {
        dropGuesses()
        acceptAuthoritativeState(next)
      }
      return next
    } catch (error) {
      if (generation === currentGeneration) {
        dropGuesses()
        show()
      }
      throw error
    }
  }

  /** Applies a state an operation returns, or one already in hand, unless a newer one arrived meanwhile. */
  async function sync(next: Promise<BrowserState> | BrowserState, guess?: BrowserStateGuess): Promise<void> {
    await syncOperation(Promise.resolve(next), guess)
  }

  const refresh = (): Promise<BrowserState> => syncOperation(window.hronaut.getState())
  const openHome = (): Promise<BrowserState> => syncOperation(window.hronaut.openHome())
  const newTab = (options?: NewTabOptions): Promise<BrowserState> => syncOperation(window.hronaut.newTab(options))
  const selectTab = (tabId: string): Promise<BrowserState> => syncOperation(window.hronaut.selectTab(tabId), guessTabSelected(tabId))
  const closeTab = (tabId: string): Promise<BrowserState> => syncOperation(window.hronaut.closeTab(tabId))
  const navigate = (options: NavigateOptions): Promise<BrowserState> => syncOperation(window.hronaut.navigate(options))
  const back = (tabId?: string): Promise<BrowserState> => syncOperation(window.hronaut.back(tabId))
  const forward = (tabId?: string): Promise<BrowserState> => syncOperation(window.hronaut.forward(tabId))
  const reload = (tabId?: string): Promise<BrowserState> => syncOperation(window.hronaut.reload(tabId))

  return {
    state,
    activeTab,
    activeWorkspace,
    allHumanInteractionLocked,
    readState,
    readTabs,
    initialized,
    initializing,
    initializationError,
    initialize,
    whenInitialized,
    dispose,
    acceptAuthoritativeState,
    syncOperation,
    sync,
    refresh,
    openHome,
    newTab,
    selectTab,
    closeTab,
    navigate,
    back,
    forward,
    reload
  }
})
