import { nextTick, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useNetworkController } from '../../src/renderer/src/features/network/useNetworkController.js'
import { useShellFeedbackController, type CopyTextWithFeedback } from '../../src/renderer/src/composables/useShellFeedbackController.js'
import { translate, type MessageKey } from '../../src/shared/i18n.js'
import type {
  BrowserNetworkHarExport,
  BrowserNetworkRequest,
  BrowserNetworkRequestDetails,
  BrowserNetworkRouteSummary,
  BrowserNetworkSearchResult,
  BrowserState,
  BrowserTabState,
  SupportedLocale
} from '../../src/shared/types.js'

function tab(id = 'tab-1', networkRouteCount = 0): BrowserTabState {
  return {
    id,
    title: 'Example',
    url: 'https://example.test/app',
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
    networkRouteCount
  }
}

function request(id: string, method = 'GET'): BrowserNetworkRequest {
  return {
    id,
    url: `https://example.test/api/${id}`,
    method,
    resourceType: 'xhr',
    startedAt: '2026-08-21T12:00:00.000Z',
    completedAt: '2026-08-21T12:00:00.100Z',
    status: 200,
    detailsAvailable: true,
    durationMs: 100
  }
}

function details(id: string, method = 'GET'): BrowserNetworkRequestDetails {
  return {
    ...request(id, method),
    request: { headers: {} },
    response: { headers: {}, body: { available: true, text: '{}' } }
  }
}

describe('explicit selected request refresh', () => {
  it('rereads the same request with existing bounds and preserves filters without replay', async () => {
    const { controller, browser } = createController()
    try {
      await controller.selectRequest(request('pending'))
      controller.search.value = 'method:GET'
      controller.resourceFilter.value = 'fetch/xhr'
      const completed = details('pending')
      completed.response.body.text = 'completed response'
      browser.getNetworkRequestDetails.mockResolvedValueOnce(completed)
      await controller.refreshSelectedRequest()
      expect(browser.getNetworkRequestDetails).toHaveBeenLastCalledWith('tab-1', 'pending', 20_000)
      expect(controller.requestDetails.value).toEqual(completed)
      expect(controller.search.value).toBe('method:GET')
      expect(controller.resourceFilter.value).toBe('fetch/xhr')
      expect(browser.listNetworkRequests).not.toHaveBeenCalled()
      expect(browser.replayNetworkRequest).not.toHaveBeenCalled()
    } finally { controller.dispose() }
  })

  it('ignores missing selections, duplicate reads and an active replay', async () => {
    const { controller, browser } = createController()
    try {
      await controller.refreshSelectedRequest()
      expect(browser.getNetworkRequestDetails).not.toHaveBeenCalled()
      await controller.selectRequest(request('one'))
      controller.replayState.value = 'replaying'
      await controller.refreshSelectedRequest()
      expect(browser.getNetworkRequestDetails).toHaveBeenCalledTimes(1)
      controller.replayState.value = 'idle'
      const pending = deferred<BrowserNetworkRequestDetails>()
      browser.getNetworkRequestDetails.mockReturnValueOnce(pending.promise)
      const refreshing = controller.refreshSelectedRequest()
      await controller.refreshSelectedRequest()
      expect(browser.getNetworkRequestDetails).toHaveBeenCalledTimes(2)
      pending.resolve(details('one'))
      await refreshing
    } finally { controller.dispose() }
  })

  it.each(['selection', 'clear', 'reset', 'tab-change'] as const)('discards a late refresh after %s', async action => {
    const { controller, browser, activeTab } = createController()
    try {
      await controller.selectRequest(request('old'))
      const pending = deferred<BrowserNetworkRequestDetails>()
      browser.getNetworkRequestDetails.mockReturnValueOnce(pending.promise)
      const refreshing = controller.refreshSelectedRequest()
      if (action === 'selection') await controller.selectRequest(request('new'))
      if (action === 'clear') await controller.refresh(true)
      if (action === 'reset') controller.reset()
      if (action === 'tab-change') activeTab.value = tab('other-tab')
      pending.resolve(details('old'))
      await refreshing
      expect(controller.requestDetails.value?.id).not.toBe('old')
      if (action === 'selection') expect(controller.requestDetails.value?.id).toBe('new')
    } finally { controller.dispose() }
  })

  it('keeps the exact selection retryable after a failed read', async () => {
    const { controller, browser } = createController()
    try {
      await controller.selectRequest(request('one'))
      browser.getNetworkRequestDetails.mockRejectedValueOnce(new Error('Details unavailable'))
      await controller.refreshSelectedRequest()
      expect(controller.requestDetails.value).toBeNull()
      expect(controller.selectedRequestId.value).toBe('one')
      expect(controller.monitorError.value).toBe('Details unavailable')
      expect(controller.requestDetailsLoading.value).toBe(false)
      await controller.refreshSelectedRequest()
      expect(controller.requestDetails.value?.id).toBe('one')
      expect(controller.monitorError.value).toBe('')
    } finally { controller.dispose() }
  })
})

function route(id: string): BrowserNetworkRouteSummary {
  return {
    enabled: true,
    id,
    urlPattern: `https://example.test/api/${id}`,
    behavior: 'abort',
    remainingMatches: 1,
    createdAt: '2026-08-21T12:00:00.000Z',
    abort: 'BlockedByClient'
  }
}

function searchResult(): BrowserNetworkSearchResult {
  return {
    tabId: 'tab-1',
    query: 'example',
    caseSensitive: false,
    searchedAt: '2026-08-21T12:00:00.000Z',
    availableRequestCount: 1,
    searchedRequestCount: 1,
    matchingRequestCount: 1,
    resultCount: 1,
    occurrenceCount: 1,
    unavailableResponseBodyCount: 0,
    truncated: false,
    matches: [{
      requestId: 'original',
      url: 'https://example.test/api/original',
      method: 'GET',
      resourceType: 'xhr',
      field: 'response-body',
      label: 'Response body',
      snippet: 'example response',
      occurrenceCount: 1
    }],
    caveats: []
  }
}

function state(activeTab: BrowserTabState): BrowserState {
  return {
    revision: 1,
    tabs: [activeTab],
    closedTabs: [],
    activeTabId: activeTab.id,
    allHumanInteractionLocked: false,
    mcpUrl: '',
    profilePath: '/profile',
    mcpTabGroups: [],
    savedTabGroups: []
  }
}

function deferred<Value>() {
  let resolve!: (value: Value) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<Value>((next, fail) => {
    resolve = next
    reject = fail
  })
  return { promise, resolve, reject }
}

function createController(
  copyTextOverride?: CopyTextWithFeedback,
  locale: SupportedLocale = 'en-US',
  translateText: (key: string, parameters?: Record<string, string | number>) => string = (key) => key
) {
  const activeTab = ref<BrowserTabState | undefined>(tab())
  const open = ref(true)
  const synced: BrowserState[] = []
  const browser = {
    listNetworkRequests: vi.fn(async () => [] as BrowserNetworkRequest[]),
    getNetworkRequestDetails: vi.fn(async (_tabId: string, requestId: string) => details(requestId)),
    replayNetworkRequest: vi.fn(async (_tabId: string, requestId: string) => ({
      tabId: 'tab-1',
      originalRequestId: requestId,
      method: 'POST',
      url: `https://example.test/api/${requestId}`,
      replayedAt: '2026-08-21T12:00:01.000Z',
      confirmationRequired: true,
      confirmationAccepted: true,
      replayedRequest: request('replayed', 'POST'),
      caveats: []
    })),
    searchNetwork: vi.fn(async () => null as unknown as BrowserNetworkSearchResult),
    createNetworkHar: vi.fn(async () => ({
      log: {
        version: '1.2' as const,
        creator: { name: 'Hronaut' as const, version: '1' },
        comment: '',
        pages: [],
        entries: []
      },
      _hronaut: {
        generatedAt: '2026-08-21T12:00:00.000Z',
        tabId: 'tab-1',
        url: 'https://example.test/app',
        sanitized: true as const,
        includesBodies: false,
        requestCount: 0,
        availableRequestCount: 0,
        truncated: false,
        caveats: []
      }
    })),
    saveNetworkHar: vi.fn(async (): Promise<BrowserNetworkHarExport | null> => ({
      filename: 'network.har',
      path: '/tmp/network.har',
      bytes: 1,
      requestCount: 0,
      sanitized: true as const,
      includesBodies: false
    })),
    listNetworkRoutes: vi.fn(async (): Promise<BrowserNetworkRouteSummary[]> => []),
    addNetworkRoute: vi.fn(async (): Promise<BrowserNetworkRouteSummary[]> => []),
    setNetworkRouteEnabled: vi.fn(async (): Promise<BrowserNetworkRouteSummary[]> => []),
    moveNetworkRoute: vi.fn(async (): Promise<BrowserNetworkRouteSummary[]> => []),
    removeNetworkRoute: vi.fn(async (): Promise<BrowserNetworkRouteSummary[]> => []),
    clearNetworkRoutes: vi.fn(async () => state(tab('tab-1'))),
    getState: vi.fn(async () => state(tab('tab-1')))
  }
  const copyText = vi.fn(copyTextOverride ?? (async () => true))
  const syncState = vi.fn(async (operation: Promise<BrowserState>) => { synced.push(await operation) })
  const controller = useNetworkController({
    activeTab,
    open,
    browser,
    translate: translateText,
    locale: () => locale,
    copyText,
    syncState,
    keepsSeparatePanelOpen: () => false
  })
  return { activeTab, open, synced, browser, controller, copyText, syncState }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Network panel opening', () => {
  it('reads the page\'s requests and request conditions whenever the panel opens', async () => {
    // Opening the panel from Request conditions, or docking its window back, showed no requests or the ones of an
    // earlier read, since only the Page tools button read them.
    const { controller, browser, open } = createController()
    try {
      open.value = false
      await nextTick()
      browser.listNetworkRequests.mockResolvedValueOnce([request('page'), request('data')])
      open.value = true
      await vi.waitFor(() => expect(controller.requests.value.map(({ id }) => id)).toEqual(['page', 'data']))
      expect(browser.listNetworkRequests).toHaveBeenCalledWith('tab-1', false)
      expect(browser.listNetworkRoutes).toHaveBeenCalledWith('tab-1')
    } finally { controller.dispose() }
  })

  it('keeps the newest read when the panel closes and opens again before an older one finishes', async () => {
    const { controller, browser, open } = createController()
    try {
      open.value = false
      await nextTick()
      const older = deferred<BrowserNetworkRequest[]>()
      browser.listNetworkRequests.mockReturnValueOnce(older.promise)
      open.value = true
      await nextTick()
      open.value = false
      await nextTick()
      browser.listNetworkRequests.mockResolvedValueOnce([request('newer')])
      open.value = true
      await vi.waitFor(() => expect(controller.requests.value.map(({ id }) => id)).toEqual(['newer']))
      older.resolve([request('older')])
      await older.promise
      await Promise.resolve()
      expect(controller.requests.value.map(({ id }) => id)).toEqual(['newer'])
    } finally { controller.dispose() }
  })

  it('reads the tab the panel opens for when the tab changes in the same update', async () => {
    const { controller, browser, open, activeTab } = createController()
    try {
      open.value = false
      await nextTick()
      browser.listNetworkRequests.mockClear()
      browser.listNetworkRequests.mockResolvedValue([request('other')])
      open.value = true
      activeTab.value = tab('tab-2')
      await vi.waitFor(() => expect(controller.monitorState.value).toBe('ready'))
      expect(browser.listNetworkRequests).not.toHaveBeenCalledWith('tab-1', false)
      expect(browser.listNetworkRequests).toHaveBeenCalledWith('tab-2', false)
      expect(controller.requests.value.map(({ id }) => id)).toEqual(['other'])
    } finally { controller.dispose() }
  })
})

describe('Network panel errors', () => {
  it('says in the interface language why a request cannot be copied as PowerShell', async () => {
    // The panel said why in English in every interface language, in the words agents read.
    const german = (key: string, parameters?: Record<string, string | number>) => translate('de-DE', key as MessageKey, parameters)
    const { controller, browser, copyText } = createController(undefined, 'de-DE', german)
    try {
      browser.getNetworkRequestDetails.mockResolvedValueOnce({ ...details('trace'), request: { headers: { 'X-Trace': 'a', 'x-trace': 'b' } } })
      await controller.selectRequest(request('trace'))
      await controller.copyDetails('powershell')
      expect(controller.monitorError.value).toBe('PowerShell kann denselben Header nicht zweimal senden. Kopieren Sie die Anfrage stattdessen als cURL oder fetch.')
      expect(copyText).not.toHaveBeenCalled()
    } finally { controller.dispose() }
  })

  it('says what response headers need when a request condition\'s headers are not JSON', async () => {
    // The panel showed the JSON parser's English message, which names a character position.
    const { controller, browser } = createController()
    try {
      controller.routeMode.value = 'fulfill'
      controller.routePattern.value = 'https://example.test/api/*'
      controller.routeHeaders.value = '{content-type: text/plain}'
      await controller.addRouteFromDraft()
      expect(controller.routeError.value).toBe('runtimeDetails.networkHeadersError')
      expect(browser.addNetworkRoute).not.toHaveBeenCalled()
    } finally { controller.dispose() }
  })

  it('says a mock response body is too long before main sees it', async () => {
    // A body over 524,288 characters showed the schema's raw issue list, and a shorter one over 512 KiB in UTF-8
    // showed "Mock response body cannot exceed 524288 bytes".
    const { controller, browser } = createController()
    try {
      controller.routeMode.value = 'fulfill'
      controller.routePattern.value = 'https://example.test/api/*'
      for (const body of ['a'.repeat(524_289), 'я'.repeat(262_145)]) {
        controller.routeBody.value = body
        await controller.addRouteFromDraft()
        expect(controller.routeError.value).toBe('appErrors.networkConditions.bodyTooLarge')
      }
      expect(browser.addNetworkRoute).not.toHaveBeenCalled()
      controller.routeBody.value = 'я'.repeat(262_144)
      await controller.addRouteFromDraft()
      expect(browser.addNetworkRoute).toHaveBeenCalledOnce()
    } finally { controller.dispose() }
  })
})

describe('Network request durations', () => {
  it('writes durations with the interface language\'s decimal separator', () => {
    // Durations used a decimal point in every language, so German read "1.25 s".
    const english = createController().controller
    const german = createController(undefined, 'de-DE').controller
    try {
      expect([1_250, 12.34, 12_345, 0.5].map(english.formatMilliseconds)).toEqual(['1.25 s', '12.3 ms', '12.3 s', '<1 ms'])
      expect([1_250, 12.34, 12_345, 40].map(german.formatMilliseconds)).toEqual(['1,25 s', '12,3 ms', '12,3 s', '40 ms'])
      expect([999.95, -0].map(german.formatMilliseconds)).toEqual(['1000 ms', '0 ms'])
    } finally {
      english.dispose()
      german.dispose()
    }
  })
})

describe('Network detail copy failure ownership', () => {
  it.each((['json', 'curl', 'powershell', 'fetch', 'response', 'url'] as const).flatMap(format =>
    (['selection', 'refresh', 'newer', 'reset', 'dispose', 'tab', 'url'] as const).map(action => ({ format, action }))
  ))('suppresses obsolete $format detail-copy failure toasts after $action changes', async ({ format, action }) => {
    const pending = deferred<void>()
    const nativeCopy = vi.fn(async (_text: string): Promise<void> => {}).mockReturnValueOnce(pending.promise)
    const showToast = vi.fn()
    const shell = useShellFeedbackController({ browser: { copyText: nativeCopy }, translate: key => key, showToast })
    const { controller, activeTab } = createController(shell.copyText)
    await controller.selectRequest(request('older'))
    try {
      const older = controller.copyDetails(format)
      expect(nativeCopy).toHaveBeenCalledOnce()
      if (action === 'selection') await controller.selectRequest(request('newer'))
      else if (action === 'refresh') await controller.refreshSelectedRequest()
      else if (action === 'newer') await controller.copyDetails(format === 'json' ? 'url' : 'json')
      else if (action === 'reset') controller.reset()
      else if (action === 'dispose') controller.dispose()
      else if (action === 'tab') activeTab.value = tab('tab-2')
      else activeTab.value = { ...tab(), url: 'https://example.test/other' }
      pending.reject(new Error('Obsolete detail clipboard refusal'))
      await older
      expect(showToast).not.toHaveBeenCalled()
      expect(controller.detailsCopied.value).toBe(action === 'newer' ? (format === 'json' ? 'url' : 'json') : null)
      expect(controller.monitorError.value).toBe('')
    } finally { controller.dispose() }
  })

  it.each(['json', 'curl', 'powershell', 'fetch', 'response', 'url'] as const)('keeps current %s detail-copy failures visible', async format => {
    const showToast = vi.fn()
    const shell = useShellFeedbackController({
      browser: { copyText: vi.fn().mockRejectedValue(new Error('Current detail clipboard refusal')) },
      translate: key => key, showToast
    })
    const { controller } = createController(shell.copyText)
    controller.requestDetails.value = details('current')
    try {
      await controller.copyDetails(format)
      expect(showToast).toHaveBeenCalledExactlyOnceWith('error', 'runtime.capture.copyFailed', 'Current detail clipboard refusal')
      expect(controller.detailsCopied.value).toBeNull()
    } finally { controller.dispose() }
  })

  it.each(['json', 'curl', 'powershell', 'fetch', 'response', 'url'] as const)('keeps %s detail-copy failures relevant when only list filters change', async format => {
    const pending = deferred<void>()
    const showToast = vi.fn()
    const shell = useShellFeedbackController({
      browser: { copyText: vi.fn(() => pending.promise) }, translate: key => key, showToast
    })
    const { controller } = createController(shell.copyText)
    controller.requestDetails.value = details('current')
    try {
      const copying = controller.copyDetails(format)
      controller.search.value = 'different'
      controller.resourceFilter.value = 'image'
      controller.failuresOnly.value = true
      pending.reject(new Error('Relevant detail clipboard refusal'))
      await copying
      expect(showToast).toHaveBeenCalledExactlyOnceWith('error', 'runtime.capture.copyFailed', 'Relevant detail clipboard refusal')
    } finally { controller.dispose() }
  })

})

describe('HAR copy filter ownership', () => {
  it.each(['success', 'failure'].flatMap(clear => ['success', 'failure'].map(outcome => ({ clear, outcome }))))('retires a pending HAR export on $clear Clear before a late $outcome', async ({ clear, outcome }) => {
    const { controller, browser, copyText } = createController()
    const har = await browser.createNetworkHar()
    const pending = deferred<typeof har>()
    browser.createNetworkHar.mockReturnValueOnce(pending.promise)
    try {
      const copying = controller.copyHar()
      if (clear === 'failure') browser.listNetworkRequests.mockRejectedValueOnce(new Error('Current Clear failure'))
      await controller.refresh(true)
      const currentMessage = controller.monitorError.value
      if (outcome === 'success') pending.resolve(har)
      else pending.reject(new Error('Obsolete HAR export failure'))
      await copying
      expect(copyText).not.toHaveBeenCalled()
      expect(controller.harCopied.value).toBe(false)
      expect(controller.monitorError.value).toBe(currentMessage)
    } finally { controller.dispose() }
  })

  it.each(['query', 'resource', 'failures', 'newer', 'reset', 'dispose', 'tab-change', 'clear'])(
    'suppresses obsolete HAR failure toasts through the production feedback helper after %s', async action => {
      const pending = deferred<void>()
      const nativeCopy = vi.fn(async (_text: string) => {}).mockReturnValueOnce(pending.promise)
      const showToast = vi.fn()
      const shell = useShellFeedbackController({ browser: { copyText: nativeCopy }, translate: key => key, showToast })
      const { controller, activeTab } = createController(shell.copyText)
      try {
        const older = controller.copyHar()
        await vi.waitFor(() => expect(nativeCopy).toHaveBeenCalledOnce())
        if (action === 'query') controller.search.value = 'changed'
        else if (action === 'resource') controller.resourceFilter.value = 'fetch/xhr'
        else if (action === 'failures') controller.failuresOnly.value = true
        else if (action === 'newer') await controller.copyHar()
        else if (action === 'clear') await controller.refresh(true)
        else if (action === 'tab-change') activeTab.value = tab('tab-2')
        else if (action === 'reset') controller.reset()
        else controller.dispose()
        pending.reject(new Error('Obsolete native clipboard refusal'))
        await older
        expect(showToast).not.toHaveBeenCalled()
        expect(controller.harCopied.value).toBe(action === 'newer')
        expect(controller.monitorError.value).toBe('')
      } finally { controller.dispose() }
    }
  )

  it('keeps current HAR clipboard failures visible through the production feedback helper', async () => {
    const showToast = vi.fn()
    const shell = useShellFeedbackController({
      browser: { copyText: vi.fn().mockRejectedValue(new Error('Current native clipboard refusal')) },
      translate: key => key, showToast
    })
    const { controller } = createController(shell.copyText)
    try {
      await controller.copyHar()
      expect(showToast).toHaveBeenCalledExactlyOnceWith('error', 'runtime.capture.copyFailed', 'Current native clipboard refusal')
      expect(controller.harCopied.value).toBe(false)
    } finally { controller.dispose() }
  })

  it.each(['success', 'false', 'rejection'])('retires clipboard %s feedback immediately when Clear starts', async outcome => {
    const { controller, browser, copyText } = createController()
    const pending = deferred<boolean>()
    const cleared = deferred<BrowserNetworkRequest[]>()
    copyText.mockReturnValueOnce(pending.promise)
    browser.listNetworkRequests.mockReturnValueOnce(cleared.promise)
    try {
      const copying = controller.copyHar()
      await vi.waitFor(() => expect(copyText).toHaveBeenCalledOnce())
      const clearing = controller.refresh(true)
      controller.monitorError.value = 'Current Clear message'
      if (outcome === 'rejection') pending.reject(new Error('Obsolete clipboard failure'))
      else pending.resolve(outcome === 'success')
      await copying
      expect(controller.harCopied.value).toBe(false)
      expect(controller.monitorError.value).toBe('Current Clear message')
      cleared.resolve([])
      await clearing
    } finally { controller.dispose() }
  })

  it.each(['success', 'failure'])('keeps a new copy after Clear when the old export reports %s', async outcome => {
    const { controller, browser, copyText } = createController()
    const har = await browser.createNetworkHar()
    const pending = deferred<typeof har>()
    browser.createNetworkHar.mockReturnValueOnce(pending.promise)
    try {
      const older = controller.copyHar()
      await controller.refresh(true)
      await controller.copyHar()
      if (outcome === 'success') pending.resolve(har)
      else pending.reject(new Error('Obsolete pre-Clear export'))
      await older
      expect(copyText).toHaveBeenCalledOnce()
      expect(controller.harCopied.value).toBe(true)
      expect(controller.monitorError.value).toBe('')
    } finally { controller.dispose() }
  })

  function changeFilter(controller: ReturnType<typeof createController>['controller'], filter: string): void {
    if (filter === 'query') controller.search.value = 'method:POST'
    else if (filter === 'resource') controller.resourceFilter.value = 'fetch/xhr'
    else controller.failuresOnly.value = true
  }

  it.each(['query', 'resource', 'failures'])('clears completed HAR copy feedback synchronously after changing %s', async filter => {
    const { controller, copyText } = createController()
    try {
      await controller.copyHar()
      expect(controller.harCopied.value).toBe(true)
      changeFilter(controller, filter)
      expect(controller.harCopied.value).toBe(false)
      expect(copyText).toHaveBeenCalledOnce()
    } finally { controller.dispose() }
  })

  it.each(['query', 'resource', 'failures'].flatMap(filter => ['success', 'failure'].map(outcome => ({ filter, outcome }))))(
    'discards an export finishing with $outcome after a $filter change without another copy', async ({ filter, outcome }) => {
      const { controller, browser, copyText } = createController()
      const har = await browser.createNetworkHar()
      const pending = deferred<typeof har>()
      browser.createNetworkHar.mockReturnValueOnce(pending.promise)
      try {
        const copying = controller.copyHar()
        changeFilter(controller, filter)
        controller.monitorError.value = 'Newer monitor error'
        if (outcome === 'success') pending.resolve(har)
        else pending.reject(new Error('Obsolete HAR export failed'))
        await copying
        expect(copyText).not.toHaveBeenCalled()
        expect(controller.harCopied.value).toBe(false)
        expect(controller.monitorError.value).toBe('Newer monitor error')
      } finally { controller.dispose() }
    }
  )

  it.each(['success', 'false', 'rejection'])('ignores stale clipboard %s after an export filter changes', async outcome => {
    const { controller, copyText } = createController()
    const pending = deferred<boolean>()
    copyText.mockReturnValueOnce(pending.promise)
    try {
      const copying = controller.copyHar()
      await vi.waitFor(() => expect(copyText).toHaveBeenCalledOnce())
      controller.search.value = 'new filter'
      controller.monitorError.value = 'Newer monitor error'
      if (outcome === 'rejection') pending.reject(new Error('Obsolete clipboard refusal'))
      else pending.resolve(outcome === 'success')
      await copying
      expect(controller.harCopied.value).toBe(false)
      expect(controller.monitorError.value).toBe('Newer monitor error')
    } finally { controller.dispose() }
  })

  it('invalidates a pending HAR even when the query changes back before the next render', async () => {
    const { controller, browser, copyText } = createController()
    const har = await browser.createNetworkHar()
    const pending = deferred<typeof har>()
    browser.createNetworkHar.mockReturnValueOnce(pending.promise)
    try {
      const copying = controller.copyHar()
      controller.search.value = 'temporary query'
      controller.search.value = ''
      pending.resolve(har)
      await copying
      expect(copyText).not.toHaveBeenCalled()
      expect(controller.harCopied.value).toBe(false)
    } finally { controller.dispose() }
  })

  it('copies the new filter with unchanged export bounds after discarding an old export', async () => {
    const { controller, browser, copyText } = createController()
    const har = await browser.createNetworkHar()
    const pending = deferred<typeof har>()
    browser.createNetworkHar.mockReturnValueOnce(pending.promise)
    try {
      const older = controller.copyHar()
      controller.search.value = 'method:POST'
      controller.resourceFilter.value = 'fetch/xhr'
      controller.failuresOnly.value = true
      await controller.copyHar()
      pending.resolve(har)
      await older
      expect(browser.createNetworkHar).toHaveBeenLastCalledWith({ tabId: 'tab-1', query: 'method:POST', resourceType: 'fetch/xhr', errorsOnly: true, includeBodies: false, maxRequests: 100 })
      expect(copyText).toHaveBeenCalledOnce()
      expect(controller.harCopied.value).toBe(true)
    } finally { controller.dispose() }
  })

  it('preserves HAR feedback for non-export controls and does not reset details or file-save feedback', async () => {
    const { controller } = createController()
    try {
      await controller.copyHar()
      controller.sortBy.value = 'size'
      controller.sortDirection.value = 'desc'
      controller.contentSearchQuery.value = 'body text'
      expect(controller.harCopied.value).toBe(true)
      controller.detailsCopied.value = 'url'
      controller.harSaveState.value = 'saved'
      controller.search.value = 'new filter'
      expect(controller.detailsCopied.value).toBe('url')
      expect(controller.harSaveState.value).toBe('saved')
    } finally { controller.dispose() }
  })

  it('discards pending HAR work after disposal', async () => {
    const { controller, browser, copyText } = createController()
    const har = await browser.createNetworkHar()
    const pending = deferred<typeof har>()
    browser.createNetworkHar.mockReturnValueOnce(pending.promise)
    const copying = controller.copyHar()
    controller.dispose()
    controller.search.value = 'changed after disposal'
    pending.resolve(har)
    await copying
    expect(copyText).not.toHaveBeenCalled()
    expect(controller.harCopied.value).toBe(false)
  })
})

describe('network controller', () => {
  it('discards the removed records returned by Clear and preserves filters', async () => {
    const { browser, controller } = createController()
    controller.requests.value = [request('old')]
    controller.search.value = 'old'
    await controller.selectRequest(request('old'))
    browser.listNetworkRequests.mockResolvedValueOnce([request('old')])
    try {
      await controller.refresh(true)
      expect(browser.listNetworkRequests).toHaveBeenLastCalledWith('tab-1', true)
      expect(controller.requests.value).toEqual([])
      expect(controller.filteredRequests.value).toEqual([])
      expect(controller.selectedRequestId.value).toBeNull()
      expect(controller.requestDetails.value).toBeNull()
      expect(controller.search.value).toBe('old')
      expect(controller.monitorState.value).toBe('ready')
      browser.listNetworkRequests.mockResolvedValueOnce([request('new')])
      await controller.refresh()
      expect(controller.requests.value).toEqual([request('new')])
    } finally { controller.dispose() }
  })

  it('rejects an older refresh after clearing displayed records', async () => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRequest[]>()
    browser.listNetworkRequests.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([request('old')])
    try {
      const reading = controller.refresh()
      await controller.refresh(true)
      pending.resolve([request('old')])
      await reading
      expect(controller.requests.value).toEqual([])
    } finally { controller.dispose() }
  })

  it('keeps a newer refresh when an older Clear completes', async () => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRequest[]>()
    browser.listNetworkRequests.mockReturnValueOnce(pending.promise).mockResolvedValueOnce([request('new')])
    try {
      const clearing = controller.refresh(true)
      await controller.refresh()
      pending.resolve([request('old')])
      await clearing
      expect(controller.requests.value).toEqual([request('new')])
    } finally { controller.dispose() }
  })

  it('retires a request selected while Clear is pending, including its late details', async () => {
    const { browser, controller } = createController()
    const clearing = deferred<BrowserNetworkRequest[]>()
    const selecting = deferred<BrowserNetworkRequestDetails>()
    controller.requests.value = [request('old')]
    browser.listNetworkRequests.mockReturnValueOnce(clearing.promise)
    browser.getNetworkRequestDetails.mockReturnValueOnce(selecting.promise)
    try {
      const clear = controller.refresh(true)
      const select = controller.selectRequest(request('old'))
      clearing.resolve([request('old')])
      await clear
      expect(controller.selectedRequestId.value).toBeNull()
      expect(controller.requestDetailsLoading.value).toBe(false)
      selecting.resolve(details('old'))
      await select
      expect(controller.requestDetails.value).toBeNull()
      expect(controller.detailsCopied.value).toBeNull()
    } finally { controller.dispose() }
  })

  it('retains displayed records when Clear fails', async () => {
    const { browser, controller } = createController()
    controller.requests.value = [request('old')]
    browser.listNetworkRequests.mockRejectedValueOnce(new Error('Clear failed'))
    try {
      await controller.refresh(true)
      expect(controller.requests.value).toEqual([request('old')])
      expect(controller.monitorState.value).toBe('error')
      expect(controller.monitorError.value).toBe('Clear failed')
    } finally { controller.dispose() }
  })

  it.each(['switch', 'reset'] as const)('discards a related request selection after a context %s', async (action) => {
    const { activeTab, browser, controller } = createController()
    const selecting = controller.selectRelatedRequest(request('old'))
    if (action === 'switch') activeTab.value = tab('tab-2')
    else controller.reset()
    await selecting
    expect(browser.getNetworkRequestDetails).not.toHaveBeenCalled()
    expect(controller.selectedRequestId.value).toBeNull()
    expect(controller.requestDetails.value).toBeNull()
    expect(controller.monitorError.value).toBe('')
    controller.dispose()
  })

  it('keeps a newer direct request selection while a related request waits for rendering', async () => {
    const { browser, controller } = createController()
    const selecting = controller.selectRelatedRequest(request('old'))
    await controller.selectRequest(request('new'))
    await selecting
    expect(browser.getNetworkRequestDetails).toHaveBeenCalledOnce()
    expect(browser.getNetworkRequestDetails).toHaveBeenCalledWith('tab-1', 'new', 20_000)
    expect(controller.selectedRequestId.value).toBe('new')
    expect(controller.requestDetails.value?.id).toBe('new')
    controller.dispose()
  })

  it('selects only the newest related request queued before rendering', async () => {
    const { browser, controller } = createController()
    const older = controller.selectRelatedRequest(request('old'))
    const newer = controller.selectRelatedRequest(request('new'))
    await Promise.all([older, newer])
    expect(browser.getNetworkRequestDetails).toHaveBeenCalledOnce()
    expect(browser.getNetworkRequestDetails).toHaveBeenCalledWith('tab-1', 'new', 20_000)
    expect(controller.selectedRequestId.value).toBe('new')
    expect(controller.requestDetails.value?.id).toBe('new')
    controller.dispose()
  })

  it.each(['success', 'failure'] as const)('ignores an older HAR export completing with %s after a newer copy', async (outcome) => {
    const { browser, controller, copyText } = createController()
    const har = await browser.createNetworkHar()
    const older = deferred<typeof har>()
    const newer = deferred<typeof har>()
    browser.createNetworkHar.mockImplementationOnce(() => older.promise).mockImplementationOnce(() => newer.promise)
    const firstCopy = controller.copyHar()
    controller.search.value = 'newer filter'
    const secondCopy = controller.copyHar()
    newer.resolve({ ...har, log: { ...har.log, comment: 'newer export' } })
    await secondCopy
    if (outcome === 'success') older.resolve({ ...har, log: { ...har.log, comment: 'older export' } })
    else older.reject(new Error('Older export failed'))
    await firstCopy
    expect(copyText).toHaveBeenCalledOnce()
    expect(copyText).toHaveBeenCalledWith(expect.stringContaining('newer export'), expect.any(Function))
    expect(controller.harCopied.value).toBe(true)
    expect(controller.monitorError.value).toBe('')
    controller.dispose()
  })

  it('does not copy an older HAR after the newer export fails', async () => {
    const { browser, controller, copyText } = createController()
    const har = await browser.createNetworkHar()
    const older = deferred<typeof har>()
    browser.createNetworkHar.mockImplementationOnce(() => older.promise).mockRejectedValueOnce(new Error('Current export failed'))
    const firstCopy = controller.copyHar()
    await controller.copyHar()
    older.resolve(har)
    await firstCopy
    expect(copyText).not.toHaveBeenCalled()
    expect(controller.harCopied.value).toBe(false)
    expect(controller.monitorError.value).toBe('Current export failed')
    controller.dispose()
  })

  it('does not restore stale HAR feedback after a newer clipboard operation fails', async () => {
    const { controller, copyText } = createController()
    const older = deferred<boolean>()
    copyText.mockImplementationOnce(() => older.promise).mockResolvedValueOnce(false)
    const firstCopy = controller.copyHar()
    await Promise.resolve()
    expect(copyText).toHaveBeenCalledOnce()
    await controller.copyHar()
    older.resolve(true)
    await firstCopy
    expect(controller.harCopied.value).toBe(false)
    controller.dispose()
  })

  it.each([false, true].flatMap((clear) => (
    ['success', 'failure'].map((outcome) => ({ clear, outcome }))
  )))('keeps pending HAR saves exclusive across refresh (clear=$clear, $outcome)', async ({ clear, outcome }) => {
    const pending = deferred<BrowserNetworkHarExport>()
    const { browser, controller } = createController()
    browser.saveNetworkHar.mockImplementationOnce(() => pending.promise)
    browser.listNetworkRequests.mockResolvedValue([request('retained')])
    const saving = controller.saveHar()
    await controller.refresh(clear)
    expect(controller.harSaveState.value).toBe('saving')
    await controller.saveHar()
    expect(browser.saveNetworkHar).toHaveBeenCalledOnce()

    const exported: BrowserNetworkHarExport = {
      filename: 'network.har', path: '/tmp/network.har', bytes: 1,
      requestCount: 1, sanitized: true, includesBodies: false
    }
    if (outcome === 'success') pending.resolve(exported)
    else pending.reject(new Error('Export failed'))
    await saving
    expect(controller.harSaveState.value).toBe(outcome === 'success' ? 'saved' : 'idle')
    expect(controller.harExport.value).toEqual(outcome === 'success' ? exported : null)
    expect(controller.monitorError.value).toBe(outcome === 'success' ? '' : 'Export failed')
    await controller.saveHar()
    expect(browser.saveNetworkHar).toHaveBeenCalledTimes(2)
    controller.dispose()
  })

  it('shows nothing saved when the person cancels the save dialog of an unwritable download folder', async () => {
    const { browser, controller } = createController()
    browser.saveNetworkHar.mockResolvedValueOnce(null)
    await controller.saveHar()
    expect(controller.harSaveState.value).toBe('idle')
    expect(controller.harExport.value).toBeNull()
    expect(controller.monitorError.value).toBe('')
    controller.dispose()
  })

  it('saturates extreme response-byte totals instead of rendering them as zero bytes', async () => {
    const { browser, controller } = createController()
    browser.listNetworkRequests.mockResolvedValue([
      { ...request('first'), responseSizeBytes: Number.MAX_VALUE },
      { ...request('second'), responseSizeBytes: Number.MAX_VALUE }
    ])

    await controller.refresh()

    expect(controller.responseBytes.value).toBe(Number.MAX_SAFE_INTEGER)
    controller.dispose()
  })

  it('invalidates an in-flight request list when reset on the same tab', async () => {
    const pending = deferred<BrowserNetworkRequest[]>()
    const { browser, controller } = createController()
    browser.listNetworkRequests.mockImplementationOnce(() => pending.promise)

    const loading = controller.refresh()
    controller.reset()
    pending.resolve([request('stale')])
    await loading

    expect(controller.requests.value).toEqual([])
    expect(controller.monitorState.value).toBe('idle')
  })

  it.each(['query', 'case', 'query ABA', 'case ABA'] as const)('retires pending content search ownership after %s edits', async edit => {
    for (const outcome of ['success', 'failure'] as const) {
      const { browser, controller } = createController()
      const pending = deferred<BrowserNetworkSearchResult>()
      browser.searchNetwork.mockReturnValueOnce(pending.promise)
      controller.contentSearchOpen.value = true
      controller.contentSearchQuery.value = 'example'
      const searching = controller.runContentSearch()
      if (edit.startsWith('query')) {
        controller.contentSearchQuery.value = 'different'
        if (edit.endsWith('ABA')) controller.contentSearchQuery.value = 'example'
      } else {
        controller.contentSearchCaseSensitive.value = true
        if (edit.endsWith('ABA')) controller.contentSearchCaseSensitive.value = false
      }
      const stateAfterEdit = controller.contentSearchState.value
      if (outcome === 'success') pending.resolve(searchResult())
      else pending.reject(new Error('Old search delivery failed'))
      await searching
      expect(stateAfterEdit).toBe('idle')
      expect(controller.contentSearchResult.value).toBeNull()
      expect(controller.contentSearchState.value).toBe('idle')
      expect(controller.contentSearchError.value).toBe('')
      expect(controller.contentSearchOpen.value).toBe(true)
      expect(browser.searchNetwork).toHaveBeenCalledTimes(1)
      controller.dispose()
    }
  })

  it.each(['query', 'case'] as const)('clears settled search matches and errors after %s edits without automatically searching', async edit => {
    const { browser, controller } = createController()
    controller.contentSearchQuery.value = 'example'
    browser.searchNetwork.mockResolvedValueOnce(searchResult())
    await controller.runContentSearch()
    if (edit === 'query') controller.contentSearchQuery.value = 'different'
    else controller.contentSearchCaseSensitive.value = true
    expect(controller.contentSearchResult.value).toBeNull()
    expect(controller.contentSearchState.value).toBe('idle')
    browser.searchNetwork.mockRejectedValueOnce(new Error('Current search failed'))
    await controller.runContentSearch()
    expect(controller.contentSearchError.value).toBe('Current search failed')
    if (edit === 'query') controller.contentSearchQuery.value = ''
    else controller.contentSearchCaseSensitive.value = false
    expect(controller.contentSearchError.value).toBe('')
    expect(controller.contentSearchState.value).toBe('idle')
    expect(browser.searchNetwork).toHaveBeenCalledTimes(2)
    controller.dispose()
  })

  it('keeps a newer search result when the retired search settles later', async () => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkSearchResult>()
    browser.searchNetwork.mockReturnValueOnce(pending.promise)
    controller.contentSearchQuery.value = 'example'
    const first = controller.runContentSearch()
    controller.contentSearchQuery.value = 'different'
    const next = { ...searchResult(), query: 'different' }
    browser.searchNetwork.mockResolvedValueOnce(next)
    await controller.runContentSearch()
    pending.resolve(searchResult())
    await first
    expect(controller.contentSearchResult.value).toEqual(next)
    expect(controller.contentSearchState.value).toBe('complete')
    controller.dispose()
  })

  it.each(['success', 'failure'] as const)('ignores a pending content search %s after clearing the network log', async (outcome) => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkSearchResult>()
    browser.searchNetwork.mockImplementationOnce(() => pending.promise)
    controller.contentSearchOpen.value = true
    controller.contentSearchQuery.value = 'example'

    const searching = controller.runContentSearch()
    await controller.refresh(true)
    if (outcome === 'success') pending.resolve(searchResult())
    else pending.reject(new Error('Search of the old log failed'))
    await searching

    expect(controller.requests.value).toEqual([])
    expect(controller.contentSearchResult.value).toBeNull()
    expect(controller.contentSearchState.value).toBe('idle')
    expect(controller.contentSearchError.value).toBe('')
    expect(controller.contentSearchOpen.value).toBe(true)
    expect(controller.contentSearchQuery.value).toBe('example')
    controller.dispose()
  })

  it('clears previous content search errors when clearing the network log and allows a new search', async () => {
    const { browser, controller } = createController()
    controller.contentSearchQuery.value = 'example'
    browser.searchNetwork.mockRejectedValueOnce(new Error('Search of the old log failed'))
    await controller.runContentSearch()

    await controller.refresh(true)

    expect(controller.contentSearchError.value).toBe('')
    expect(controller.contentSearchState.value).toBe('idle')
    const next = searchResult()
    browser.searchNetwork.mockResolvedValueOnce(next)
    await controller.runContentSearch()
    expect(controller.contentSearchResult.value).toEqual(next)
    expect(controller.contentSearchState.value).toBe('complete')
    controller.dispose()
  })

  it('retires previous content matches while a new search is pending and after failure', async () => {
    const { browser, controller } = createController()
    controller.contentSearchQuery.value = 'example'
    browser.searchNetwork.mockResolvedValueOnce(searchResult())
    await controller.runContentSearch()
    expect(controller.contentSearchResult.value?.matches).toHaveLength(1)
    const pending = deferred<BrowserNetworkSearchResult>()
    browser.searchNetwork.mockImplementationOnce(() => pending.promise)
    controller.contentSearchQuery.value = 'different'
    const searching = controller.runContentSearch()
    const during = controller.contentSearchResult.value
    pending.reject(new Error('Search unavailable'))
    await searching
    expect(during).toBeNull()
    expect(controller.contentSearchResult.value).toBeNull()
    expect(controller.contentSearchState.value).toBe('error')
    expect(controller.contentSearchError.value).toBe('Search unavailable')
    browser.searchNetwork.mockResolvedValueOnce({ ...searchResult(), query: 'different' })
    await controller.runContentSearch()
    expect(controller.contentSearchResult.value?.query).toBe('different')
    expect(controller.contentSearchState.value).toBe('complete')
    controller.dispose()
  })

  it('keeps only the latest selected request details', async () => {
    const first = deferred<BrowserNetworkRequestDetails>()
    const second = deferred<BrowserNetworkRequestDetails>()
    const { browser, controller } = createController()
    browser.getNetworkRequestDetails
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)

    const firstSelection = controller.selectRequest(request('first'))
    const secondSelection = controller.selectRequest(request('second'))
    first.resolve(details('first'))
    await firstSelection
    expect(controller.requestDetails.value).toBeNull()
    second.resolve(details('second'))
    await secondSelection

    expect(controller.requestDetails.value?.id).toBe('second')
    expect(controller.requestDetailsLoading.value).toBe(false)
  })

  it.each([true, false].flatMap((clear) => ['success', 'failure'].map((outcome) => ({ clear, outcome }))))('discards pending request details $outcome when the selection disappears (clear=$clear)', async ({ clear, outcome }) => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRequestDetails>()
    browser.getNetworkRequestDetails.mockImplementationOnce(() => pending.promise)

    const selecting = controller.selectRequest(request('original'))
    expect(controller.requestDetailsLoading.value).toBe(true)
    await controller.refresh(clear)
    expect.soft(controller.requestDetailsLoading.value).toBe(false)
    if (outcome === 'success') pending.resolve(details('original'))
    else pending.reject(new Error('Details from the old log failed'))
    await selecting

    expect(controller.selectedRequestId.value).toBeNull()
    expect(controller.requestDetails.value).toBeNull()
    expect(controller.requestDetailsLoading.value).toBe(false)
    expect(controller.monitorError.value).toBe('')
    controller.dispose()
  })

  it('requires a second action before replaying a side-effecting XHR', async () => {
    const { browser, controller } = createController()
    controller.requestDetails.value = details('original', 'POST')
    browser.listNetworkRequests.mockResolvedValue([request('replayed', 'POST')])

    await controller.replaySelectedRequest()
    expect(controller.replayState.value).toBe('confirming')
    expect(browser.replayNetworkRequest).not.toHaveBeenCalled()

    await controller.replaySelectedRequest()
    expect(browser.replayNetworkRequest).toHaveBeenCalledWith('tab-1', 'original', true)
    expect(controller.replayState.value).toBe('replayed')
    controller.dispose()
  })

  it.each(['success', 'failure'] as const)('preserves a newer request selection after a late replay %s', async (outcome) => {
    const { browser, controller } = createController()
    const result = await browser.replayNetworkRequest('tab-1', 'original')
    const pending = deferred<typeof result>()
    browser.replayNetworkRequest.mockImplementationOnce(() => pending.promise)
    browser.listNetworkRequests.mockResolvedValue([request('newer'), result.replayedRequest])
    await controller.selectRequest(request('original'))

    const replaying = controller.replaySelectedRequest()
    await controller.selectRequest(request('newer'))
    if (outcome === 'success') pending.resolve(result)
    else pending.reject(new Error('Older replay failed'))
    await replaying

    expect(controller.selectedRequestId.value).toBe('newer')
    expect(controller.requestDetails.value?.id).toBe('newer')
    expect(controller.replayState.value).toBe('idle')
    expect(controller.replayMessage.value).toBe('')
    controller.dispose()
  })

  it('preserves a newer selection while the replay refresh is pending', async () => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRequest[]>()
    browser.listNetworkRequests.mockImplementationOnce(() => pending.promise)
    await controller.selectRequest(request('original'))

    const replaying = controller.replaySelectedRequest()
    await vi.waitFor(() => expect(browser.listNetworkRequests).toHaveBeenCalled())
    await controller.selectRequest(request('newer'))
    pending.resolve([request('newer'), request('replayed')])
    await replaying

    expect(controller.selectedRequestId.value).toBe('newer')
    expect(controller.requestDetails.value?.id).toBe('newer')
    expect(controller.replayState.value).toBe('idle')
    controller.dispose()
  })

  it('does not attach replay success to a request selected while replay details load', async () => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRequestDetails>()
    browser.listNetworkRequests.mockResolvedValue([request('newer'), request('replayed')])
    await controller.selectRequest(request('original'))
    browser.getNetworkRequestDetails.mockImplementationOnce(() => pending.promise)

    const replaying = controller.replaySelectedRequest()
    await vi.waitFor(() => expect(controller.selectedRequestId.value).toBe('replayed'))
    await controller.selectRequest(request('newer'))
    pending.resolve(details('replayed'))
    await replaying

    expect(controller.selectedRequestId.value).toBe('newer')
    expect(controller.requestDetails.value?.id).toBe('newer')
    expect(controller.replayState.value).toBe('idle')
    expect(controller.replayMessage.value).toBe('')
    controller.dispose()
  })

  it('does not restore replay feedback after the network log is cleared', async () => {
    const { browser, controller } = createController()
    const result = await browser.replayNetworkRequest('tab-1', 'original')
    const pending = deferred<typeof result>()
    browser.replayNetworkRequest.mockImplementationOnce(() => pending.promise)
    await controller.selectRequest(request('original'))

    const replaying = controller.replaySelectedRequest()
    await controller.refresh(true)
    pending.resolve(result)
    await replaying

    expect(controller.selectedRequestId.value).toBeNull()
    expect(controller.requestDetails.value).toBeNull()
    expect(controller.replayState.value).toBe('idle')
    expect(controller.replayMessage.value).toBe('')
    controller.dispose()
  })

  it('publishes the authoritative browser state after clearing routes', async () => {
    const { activeTab, synced, browser, controller } = createController()
    activeTab.value = tab('tab-1', 1)
    const next = state(tab('tab-1'))
    browser.clearNetworkRoutes.mockResolvedValue(next)

    await controller.clearRoutes()

    expect(browser.clearNetworkRoutes).toHaveBeenCalledWith('tab-1')
    expect(synced).toEqual([next])
    expect(controller.routes.value).toEqual([])
    expect(controller.routeState.value).toBe('ready')
  })

  it('does not let a pre-mutation route refresh overwrite newly added routes', async () => {
    const staleRefresh = deferred<BrowserNetworkRouteSummary[]>()
    const { browser, controller } = createController()
    browser.listNetworkRoutes.mockImplementationOnce(() => staleRefresh.promise)
    browser.addNetworkRoute.mockResolvedValue([route('new')])

    const refreshing = controller.refreshRoutes()
    controller.routePattern.value = 'https://example.test/api/new'
    await controller.addRouteFromDraft()
    staleRefresh.resolve([route('stale')])
    await refreshing

    expect(controller.routes.value).toEqual([route('new')])
    expect(controller.routeState.value).toBe('ready')
  })

  it.each(['add', 'remove', 'move', 'clear', 'set-enabled'] as const)('keeps %s in progress when a condition refresh is requested', async action => {
    const { browser, controller, activeTab } = createController()
    const pending = deferred<BrowserNetworkRouteSummary[]>()
    const clearing = deferred<BrowserState>()
    activeTab.value = tab('tab-1', 2)
    controller.routes.value = [route('first'), route('second')]
    controller.routePattern.value = 'https://example.test/api/new'
    browser.addNetworkRoute.mockReturnValueOnce(pending.promise)
    browser.removeNetworkRoute.mockReturnValueOnce(pending.promise)
    browser.moveNetworkRoute.mockReturnValueOnce(pending.promise)
    browser.setNetworkRouteEnabled.mockReturnValueOnce(pending.promise)
    browser.clearNetworkRoutes.mockReturnValueOnce(clearing.promise)
    browser.listNetworkRoutes.mockResolvedValue([route('uncommitted')])
    try {
      const changing = action === 'add' ? controller.addRouteFromDraft()
        : action === 'remove' ? controller.removeRoute('first')
          : action === 'move' ? controller.moveRoute('second', 'up') : action === 'set-enabled' ? controller.setRouteEnabled('first', false) : controller.clearRoutes()
      await controller.refreshRoutes(true)
      expect(controller.routeState.value).toBe('saving')
      expect(controller.routes.value).toEqual([route('first'), route('second')])
      browser.listNetworkRoutes.mockResolvedValue(action === 'clear' ? [] : [route('committed')])
      pending.resolve([route('committed')])
      clearing.resolve(state(tab('tab-1')))
      await changing
      expect(controller.routeState.value).toBe('ready')
      expect(controller.routes.value).toEqual(action === 'clear' ? [] : [route('committed')])
      browser.listNetworkRoutes.mockResolvedValue([route('fresh')])
      await controller.refreshRoutes()
      expect(controller.routes.value).toEqual([route('fresh')])
    } finally {
      pending.resolve([])
      clearing.resolve(state(tab('tab-1')))
      controller.dispose()
    }
  })

  it('does not retain an uncommitted condition after a refreshed add fails', async () => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(pending.promise)
    browser.listNetworkRoutes.mockResolvedValue([route('uncommitted')])
    controller.routePattern.value = 'https://example.test/api/new'
    try {
      const adding = controller.addRouteFromDraft()
      await controller.refreshRoutes()
      browser.listNetworkRoutes.mockResolvedValue([])
      pending.reject(new Error('Condition application failed'))
      await adding
      expect(controller.routes.value).toEqual([])
      expect(controller.routeState.value).toBe('error')
      expect(controller.routeError.value).toBe('Condition application failed')
      browser.listNetworkRoutes.mockResolvedValue([route('fresh')])
      await controller.refreshRoutes()
      expect(controller.routes.value).toEqual([route('fresh')])
      expect(controller.routeError.value).toBe('')
    } finally { controller.dispose() }
  })

  it.each(['add', 'remove'].flatMap(action => ['getState', 'syncState'].map(failure => ({ action, failure }))))(
    'keeps a committed $action when $failure fails', async ({ action, failure }) => {
      const { browser, controller, syncState } = createController()
      controller.routes.value = [route('old')]
      controller.routePattern.value = 'https://example.test/submitted'
      controller.routeBody.value = 'submitted body'
      browser.addNetworkRoute.mockResolvedValue([route('committed')])
      browser.removeNetworkRoute.mockResolvedValue([])
      if (failure === 'getState') browser.getState.mockRejectedValue(new Error('Refresh failed'))
      else syncState.mockImplementationOnce(async operation => { await operation; throw new Error('Sync failed') })
      try {
        await (action === 'add' ? controller.addRouteFromDraft() : controller.removeRoute('old'))
        expect(controller.routes.value).toEqual(action === 'add' ? [route('committed')] : [])
        expect(controller.routePattern.value).toBe(action === 'add' ? '' : 'https://example.test/submitted')
        expect(controller.routeBody.value).toBe(action === 'add' ? '' : 'submitted body')
        expect(controller.routeState.value).toBe('error')
        expect(controller.routeError.value).toBe('network.conditions.refreshAfterChangeFailed')
        expect(action === 'add' ? browser.addNetworkRoute : browser.removeNetworkRoute).toHaveBeenCalledOnce()
      } finally { controller.dispose() }
    }
  )

  it('keeps a newer draft when the committed add cannot refresh state', async () => {
    const { browser, controller } = createController()
    const sync = deferred<BrowserState>()
    browser.addNetworkRoute.mockResolvedValue([route('committed')])
    browser.getState.mockReturnValueOnce(sync.promise)
    controller.routePattern.value = 'https://example.test/submitted'
    const adding = controller.addRouteFromDraft()
    await vi.waitFor(() => expect(browser.getState).toHaveBeenCalledOnce())
    controller.routePattern.value = 'https://example.test/newer'
    controller.routeBody.value = 'newer body'
    sync.reject(new Error('Refresh failed'))
    await adding
    expect(controller.routes.value).toEqual([route('committed')])
    expect(controller.routePattern.value).toBe('https://example.test/newer')
    expect(controller.routeBody.value).toBe('newer body')
    expect(controller.routeError.value).toBe('network.conditions.refreshAfterChangeFailed')
    controller.dispose()
  })

  it('preserves a draft edited before the add commits when its later refresh fails', async () => {
    const { browser, controller } = createController()
    const mutation = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(mutation.promise)
    browser.getState.mockRejectedValueOnce(new Error('Refresh failed'))
    controller.routePattern.value = 'https://example.test/submitted'
    const adding = controller.addRouteFromDraft()
    controller.routePattern.value = 'https://example.test/newer'
    controller.routeBody.value = 'newer body'
    mutation.resolve([route('committed')])
    await adding
    expect(controller.routes.value).toEqual([route('committed')])
    expect(controller.routePattern.value).toBe('https://example.test/newer')
    expect(controller.routeBody.value).toBe('newer body')
    expect(controller.routeError.value).toBe('network.conditions.refreshAfterChangeFailed')
    controller.dispose()
  })

  it.each(['add', 'remove'] as const)('preserves committed %s state when both state sync and a coalesced read fail', async action => {
    const { browser, controller } = createController()
    const sync = deferred<BrowserState>()
    browser.addNetworkRoute.mockResolvedValue([route('committed')])
    browser.removeNetworkRoute.mockResolvedValue([])
    browser.getState.mockReturnValueOnce(sync.promise)
    browser.listNetworkRoutes.mockRejectedValueOnce(new Error('Later route read failed'))
    const changing = action === 'add' ? controller.addRouteFromDraft() : controller.removeRoute('old')
    await vi.waitFor(() => expect(browser.getState).toHaveBeenCalledOnce())
    await controller.refreshRoutes(true)
    expect(browser.listNetworkRoutes).not.toHaveBeenCalled()
    sync.reject(new Error('State refresh failed'))
    await changing
    expect(browser.listNetworkRoutes).toHaveBeenCalledOnce()
    expect(controller.routes.value).toEqual(action === 'add' ? [route('committed')] : [])
    expect(controller.routeState.value).toBe('error')
    expect(controller.routeError.value).toBe('network.conditions.refreshAfterChangeFailed')
    controller.dispose()
  })

  it.each(['add', 'remove'] as const)('retains the original %s failure and draft before commit', async action => {
    const { browser, controller } = createController()
    controller.routes.value = [route('old')]
    controller.routePattern.value = 'https://example.test/submitted'
    browser.addNetworkRoute.mockRejectedValueOnce(new Error('Mutation failed'))
    browser.removeNetworkRoute.mockRejectedValueOnce(new Error('Mutation failed'))
    await (action === 'add' ? controller.addRouteFromDraft() : controller.removeRoute('old'))
    expect(controller.routes.value).toEqual([route('old')])
    expect(controller.routePattern.value).toBe('https://example.test/submitted')
    expect(controller.routeError.value).toBe('Mutation failed')
    expect(browser.getState).not.toHaveBeenCalled()
    controller.dispose()
  })

  it.each(['reset', 'tab-change', 'new-mutation'] as const)('retires a failed post-commit refresh after %s', async action => {
    const { browser, controller, activeTab } = createController()
    const sync = deferred<BrowserState>()
    browser.addNetworkRoute.mockResolvedValue([route('committed')])
    browser.getState.mockReturnValueOnce(sync.promise)
    const adding = controller.addRouteFromDraft()
    await vi.waitFor(() => expect(browser.getState).toHaveBeenCalledOnce())
    if (action === 'reset') controller.reset()
    if (action === 'tab-change') { controller.reset(); activeTab.value = tab('tab-2') }
    if (action === 'new-mutation') { browser.addNetworkRoute.mockResolvedValue([route('newer')]); await controller.addRouteFromDraft() }
    controller.routePattern.value = 'https://example.test/newer'
    controller.routeError.value = 'Newer message'
    sync.reject(new Error('Obsolete refresh failure'))
    await adding
    expect(controller.routes.value).toEqual(action === 'new-mutation' ? [route('newer')] : [])
    expect(controller.routePattern.value).toBe('https://example.test/newer')
    expect(controller.routeError.value).toBe('Newer message')
    controller.dispose()
  })

  it.each(['add', 'remove'] as const)('reconciles coalesced refreshes after %s state synchronization', async action => {
    const { browser, controller } = createController()
    const sync = deferred<BrowserState>()
    const read = deferred<BrowserNetworkRouteSummary[]>()
    browser.getState.mockReturnValueOnce(sync.promise)
    browser.addNetworkRoute.mockResolvedValue([route('consumed')])
    browser.removeNetworkRoute.mockResolvedValue([route('consumed')])
    browser.listNetworkRoutes.mockReturnValueOnce(read.promise)
    controller.routePattern.value = 'https://example.test/submitted'
    const changing = action === 'add' ? controller.addRouteFromDraft() : controller.removeRoute('removed')
    await vi.waitFor(() => expect(browser.getState).toHaveBeenCalled())
    controller.routePattern.value = 'https://example.test/newer-draft'
    await Promise.all([controller.refreshRoutes(true), controller.refreshRoutes(), controller.refreshRoutes(true)])
    expect(browser.listNetworkRoutes).not.toHaveBeenCalled()
    expect(controller.routeState.value).toBe('saving')
    sync.resolve(state(tab('tab-1')))
    await vi.waitFor(() => expect(browser.listNetworkRoutes).toHaveBeenCalledTimes(1))
    read.resolve([])
    await changing
    expect(browser.listNetworkRoutes).toHaveBeenCalledTimes(1)
    expect(controller.routes.value).toEqual([])
    expect(controller.routePattern.value).toBe('https://example.test/newer-draft')
    expect(controller.routeState.value).toBe('ready')
    controller.dispose()
  })

  it.each(['success', 'failure'] as const)('preserves a mutation error during deferred refresh %s', async outcome => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(pending.promise)
    if (outcome === 'success') browser.listNetworkRoutes.mockResolvedValue([route('independent')])
    else browser.listNetworkRoutes.mockRejectedValue(new Error('Reconciliation failed'))
    const adding = controller.addRouteFromDraft()
    await controller.refreshRoutes(true)
    pending.reject(new Error('Original mutation failed'))
    await adding
    expect(browser.listNetworkRoutes).toHaveBeenCalledTimes(1)
    expect(controller.routes.value).toEqual(outcome === 'success' ? [route('independent')] : [])
    expect(controller.routeState.value).toBe('error')
    expect(controller.routeError.value).toBe('Original mutation failed')
    controller.dispose()
  })

  it.each(['reset', 'dispose'] as const)('retires a deferred condition refresh on %s', async action => {
    const { browser, controller } = createController()
    const pending = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(pending.promise)
    const adding = controller.addRouteFromDraft()
    await controller.refreshRoutes(true)
    controller[action]()
    pending.resolve([route('obsolete')])
    await adding
    expect(browser.listNetworkRoutes).not.toHaveBeenCalled()
    expect(controller.routes.value).toEqual([])
    controller.dispose()
  })

  it.each(['reset', 'new-mutation', 'new-refresh', 'tab-change'] as const)('fences a pending catch-up read after %s', async action => {
    const { browser, controller, activeTab } = createController()
    const mutation = deferred<BrowserNetworkRouteSummary[]>()
    const read = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(mutation.promise)
    browser.listNetworkRoutes.mockReturnValueOnce(read.promise)
    const adding = controller.addRouteFromDraft()
    await controller.refreshRoutes(true)
    mutation.resolve([route('captured')])
    await vi.waitFor(() => expect(browser.listNetworkRoutes).toHaveBeenCalledTimes(1))
    if (action === 'reset') controller.reset()
    if (action === 'tab-change') { controller.reset(); activeTab.value = tab('tab-2') }
    if (action === 'new-mutation') {
      browser.addNetworkRoute.mockResolvedValue([route('newer')])
      await controller.addRouteFromDraft()
    }
    if (action === 'new-refresh') {
      browser.listNetworkRoutes.mockResolvedValue([route('newer')])
      await controller.refreshRoutes()
    }
    read.resolve([route('obsolete')])
    await adding
    expect(controller.routes.value).toEqual(action.startsWith('new-') ? [route('newer')] : [])
    controller.dispose()
  })

  it('reports a failed catch-up read after a successful mutation', async () => {
    const { browser, controller } = createController()
    const mutation = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(mutation.promise)
    browser.listNetworkRoutes.mockRejectedValue(new Error('Catch-up read failed'))
    const adding = controller.addRouteFromDraft()
    await controller.refreshRoutes(true)
    mutation.resolve([route('captured')])
    await adding
    expect(controller.routes.value).toEqual([route('captured')])
    expect(controller.routeState.value).toBe('error')
    expect(controller.routeError.value).toBe('Catch-up read failed')
    controller.dispose()
  })

  it.each([
    'https://example.test/path?q=visible&token=%5BREDACTED%5D',
    'https://%5BREDACTED%5D:%5BREDACTED%5D@example.test/',
    'file:///tmp/retained-page.html'
  ])('copies the displayed URL verbatim without reacquisition or replay: %s', async (url) => {
    const { browser, controller, copyText } = createController()
    controller.requestDetails.value = { ...details('copy'), url }
    await controller.copyDetails('url')
    expect(copyText).toHaveBeenCalledExactlyOnceWith(url, expect.any(Function))
    expect(browser.getNetworkRequestDetails).not.toHaveBeenCalled()
    expect(browser.replayNetworkRequest).not.toHaveBeenCalled()
    expect(controller.detailsCopied.value).toBe('url')
    controller.dispose()
  })

  it.each([
    '{"visible":"kept","accessToken":"[REDACTED]"}',
    'prefix\n[truncated after 20000 characters]',
    '[binary body omitted]',
    ''
  ])('copies only the retained response text %j without reacquiring it', async (body) => {
    const { browser, controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    controller.requestDetails.value.response.body = { available: true, text: body }
    await controller.copyDetails('response')
    expect(copyText).toHaveBeenCalledExactlyOnceWith(body, expect.any(Function))
    expect(browser.getNetworkRequestDetails).not.toHaveBeenCalled()
    expect(browser.replayNetworkRequest).not.toHaveBeenCalled()
    expect(controller.detailsCopied.value).toBe('response')
    controller.dispose()
  })

  it.each([
    { available: false, text: 'must not copy', reason: 'Unavailable' },
    { available: true },
    { text: 'availability unknown' }
  ])('does not copy an unavailable response body %j', async (body) => {
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    controller.requestDetails.value.response.body = body
    await controller.copyDetails('response')
    expect(copyText).not.toHaveBeenCalled()
    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })

  it.each((['response', 'url'] as const).flatMap((format) => (['selection', 'reset', 'dispose'] as const).map((change) => ({ format, change }))))('ignores $format-copy feedback after $change', async ({ format, change }) => {
    const pending = deferred<boolean>()
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('older')
    copyText.mockImplementationOnce(() => pending.promise)
    const operation = controller.copyDetails(format)
    if (change === 'selection') await controller.selectRequest(request('newer'))
    else controller[change]()
    pending.resolve(true)
    await operation
    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })

  it.each(['response', 'url'] as const)('reports a %s clipboard failure without successful copy feedback', async (format) => {
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    copyText.mockRejectedValueOnce(new Error('Clipboard unavailable'))
    await controller.copyDetails(format)
    expect(controller.monitorError.value).toBe('Clipboard unavailable')
    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })

  it.each(['response', 'url'] as const)('keeps newer JSON copy feedback when an older %s copy completes', async (format) => {
    const pending = deferred<boolean>()
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    copyText.mockImplementationOnce(() => pending.promise)
    const older = controller.copyDetails(format)
    await controller.copyDetails('json')
    pending.resolve(true)
    await older
    expect(controller.detailsCopied.value).toBe('json')
    controller.dispose()
  })

  it.each(['response', 'url'] as const)('clears previous %s success when another clipboard write is refused', async (format) => {
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    await controller.copyDetails(format)
    expect(controller.detailsCopied.value).toBe(format)
    copyText.mockResolvedValueOnce(false)
    await controller.copyDetails(format)
    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })

  it.each(['curl', 'response', 'url'] as const)('restarts copied feedback when %s is copied again', async (format) => {
    vi.useFakeTimers()
    const { controller } = createController()
    controller.requestDetails.value = details('copy')

    await controller.copyDetails(format)
    await vi.advanceTimersByTimeAsync(1_000)
    await controller.copyDetails(format)
    await vi.advanceTimersByTimeAsync(600)

    expect(controller.detailsCopied.value).toBe(format)
    await vi.advanceTimersByTimeAsync(900)
    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })

  it('does not restore request copy feedback after a context reset during clipboard write', async () => {
    const copying = deferred<boolean>()
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    copyText.mockImplementationOnce(() => copying.promise)

    const operation = controller.copyDetails()
    controller.reset()
    copying.resolve(true)
    await operation

    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })

  it.each([true, false].flatMap((clear) => ['success', 'failure'].map((outcome) => ({ clear, outcome }))))('discards pending copy $outcome when the selection disappears (clear=$clear)', async ({ clear, outcome }) => {
    const pending = deferred<boolean>()
    const { controller, copyText } = createController()
    await controller.selectRequest(request('removed'))
    copyText.mockImplementationOnce(() => pending.promise)

    const copying = controller.copyDetails()
    await controller.refresh(clear)
    if (outcome === 'success') pending.resolve(true)
    else pending.reject(new Error('Old clipboard operation failed'))
    await copying

    expect(controller.selectedRequestId.value).toBeNull()
    expect(controller.detailsCopied.value).toBeNull()
    expect(controller.monitorError.value).toBe('')
    controller.dispose()
  })

  it('keeps the newest request copy format when clipboard writes finish out of order', async () => {
    const older = deferred<boolean>()
    const newer = deferred<boolean>()
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('copy')
    copyText
      .mockImplementationOnce(() => older.promise)
      .mockImplementationOnce(() => newer.promise)

    const copyJson = controller.copyDetails('json')
    const copyCurl = controller.copyDetails('curl')
    newer.resolve(true)
    await copyCurl
    older.resolve(true)
    await copyJson

    expect(controller.detailsCopied.value).toBe('curl')
    controller.dispose()
  })

  it('does not show copy feedback on a request selected during clipboard write', async () => {
    const copying = deferred<boolean>()
    const { controller, copyText } = createController()
    controller.requestDetails.value = details('older')
    copyText.mockImplementationOnce(() => copying.promise)

    const copy = controller.copyDetails()
    await controller.selectRequest(request('newer'))
    copying.resolve(true)
    await copy

    expect(controller.requestDetails.value?.id).toBe('newer')
    expect(controller.detailsCopied.value).toBeNull()
    controller.dispose()
  })
})

describe('Network condition draft ownership', () => {
  const draft = (controller: ReturnType<typeof createController>['controller']) => ({
    mode: controller.routeMode.value, pattern: controller.routePattern.value,
    method: controller.routeMethod.value, times: controller.routeTimes.value,
    abort: controller.routeAbort.value, throttle: controller.routeThrottle.value,
    status: controller.routeStatus.value, headers: controller.routeHeaders.value, body: controller.routeBody.value
  })
  for (const phase of ['native add', 'state synchronization'] as const) {
    it.each(['mode', 'pattern', 'method', 'times', 'abort', 'throttle', 'status', 'headers', 'body', 'round trip'] as const)(`preserves newer %s edits during ${phase}`, async field => {
      const { controller, browser } = createController()
      const pendingAdd = deferred<BrowserNetworkRouteSummary[]>()
      const pendingState = deferred<BrowserState>()
      browser.addNetworkRoute.mockReturnValueOnce(pendingAdd.promise)
      browser.getState.mockReturnValueOnce(pendingState.promise)
      controller.routeMode.value = 'fulfill'
      controller.routePattern.value = 'https://example.test/first'
      controller.routeBody.value = 'original body'
      try {
        const adding = controller.addRouteFromDraft()
        if (phase === 'state synchronization') {
          pendingAdd.resolve([route('first')])
          await vi.waitFor(() => expect(browser.getState).toHaveBeenCalledOnce())
        }
        if (field === 'mode') controller.routeMode.value = 'throttle'
        if (field === 'pattern') controller.routePattern.value = 'https://example.test/next'
        if (field === 'method') controller.routeMethod.value = 'POST'
        if (field === 'times') controller.routeTimes.value = 3
        if (field === 'abort') controller.routeAbort.value = 'Failed'
        if (field === 'throttle') controller.routeThrottle.value = 'slow-3g'
        if (field === 'status') controller.routeStatus.value = 409
        if (field === 'headers') controller.routeHeaders.value = '{"x-next":"yes"}'
        if (field === 'body') controller.routeBody.value = 'next body'
        if (field === 'round trip') {
          controller.routeBody.value = 'temporary edit'
          controller.routeBody.value = 'original body'
        }
        const newer = draft(controller)
        pendingAdd.resolve([route('first')])
        pendingState.resolve(state(tab()))
        await adding
        expect(draft(controller)).toEqual(newer)
        expect(controller.routes.value).toEqual([route('first')])
        expect(controller.routeState.value).toBe('ready')
        expect(browser.addNetworkRoute).toHaveBeenCalledExactlyOnceWith('tab-1', {
          urlPattern: 'https://example.test/first', times: 1,
          response: { status: 200, headers: {}, body: 'original body' }
        })
      } finally { controller.dispose() }
    })
  }

  it.each(['reset', 'tab change', 'dispose'] as const)('does not clear a later draft after %s invalidates the add', async action => {
    const { controller, browser, activeTab } = createController()
    const pending = deferred<BrowserNetworkRouteSummary[]>()
    browser.addNetworkRoute.mockReturnValueOnce(pending.promise)
    controller.routePattern.value = 'https://example.test/first'
    try {
      const adding = controller.addRouteFromDraft()
      if (action === 'reset') controller.reset()
      if (action === 'tab change') activeTab.value = tab('other-tab')
      if (action === 'dispose') controller.dispose()
      controller.routePattern.value = 'https://example.test/later'
      pending.resolve([route('first')])
      await adding
      expect(controller.routePattern.value).toBe('https://example.test/later')
      expect(controller.routes.value).toEqual([])
      expect(browser.getState).not.toHaveBeenCalled()
    } finally { controller.dispose() }
  })

  it('clears an unchanged successfully submitted draft', async () => {
    const { controller, browser } = createController()
    controller.routePattern.value = 'https://example.test/first'
    controller.routeBody.value = 'submitted body'
    browser.addNetworkRoute.mockResolvedValueOnce([route('first')])
    try {
      await controller.addRouteFromDraft()
      expect(controller.routePattern.value).toBe('')
      expect(controller.routeBody.value).toBe('')
      expect(controller.routes.value).toEqual([route('first')])
    } finally { controller.dispose() }
  })
})


describe('Network copy panel-close ownership', () => {
  it.each(['success', 'failure'].flatMap(outcome => [false, true].map(reopen => ({ outcome, reopen }))))('retires a pending HAR export after close (reopen=$reopen, $outcome)', async ({ outcome, reopen }) => {
    const { controller, browser, copyText, open } = createController()
    const har = await browser.createNetworkHar()
    const pending = deferred<typeof har>()
    browser.createNetworkHar.mockReturnValueOnce(pending.promise)
    try {
      const operation = controller.copyHar()
      open.value = false
      if (reopen) open.value = true
      controller.monitorError.value = 'Current message'
      if (outcome === 'success') pending.resolve(har)
      else pending.reject(new Error('Obsolete export failure'))
      await operation
      expect(copyText).not.toHaveBeenCalled()
      expect(controller.harCopied.value).toBe(false)
      expect(controller.monitorError.value).toBe('Current message')
    } finally { controller.dispose() }
  })

  it.each(['details', 'har'].flatMap(kind => ['success', 'false', 'failure'].flatMap(outcome => [false, true].map(reopen => ({ kind, outcome, reopen })))))('retires $kind clipboard $outcome after close (reopen=$reopen)', async ({ kind, outcome, reopen }) => {
    const { controller, copyText, open } = createController()
    controller.requestDetails.value = details('retained')
    const pending = deferred<boolean>()
    copyText.mockReturnValueOnce(pending.promise)
    try {
      const operation = kind === 'har' ? controller.copyHar() : controller.copyDetails('url')
      await vi.waitFor(() => expect(copyText).toHaveBeenCalledOnce())
      open.value = false
      if (reopen) open.value = true
      controller.monitorError.value = 'Current message'
      if (outcome === 'failure') pending.reject(new Error('Obsolete clipboard failure'))
      else pending.resolve(outcome === 'success')
      await operation
      expect(controller.detailsCopied.value).toBeNull()
      expect(controller.harCopied.value).toBe(false)
      expect(controller.monitorError.value).toBe('Current message')
    } finally { controller.dispose() }
  })

  it.each(['details', 'har'].flatMap(kind => [false, true].map(reopen => ({ kind, reopen }))))('suppresses obsolete native $kind failure toasts after close (reopen=$reopen)', async ({ kind, reopen }) => {
    const pending = deferred<void>()
    const nativeCopy = vi.fn(async () => {}).mockReturnValueOnce(pending.promise)
    const showToast = vi.fn()
    const shell = useShellFeedbackController({ browser: { copyText: nativeCopy }, translate: key => key, showToast })
    const { controller, open } = createController(shell.copyText)
    controller.requestDetails.value = details('retained')
    try {
      const operation = kind === 'har' ? controller.copyHar() : controller.copyDetails('url')
      await vi.waitFor(() => expect(nativeCopy).toHaveBeenCalledOnce())
      open.value = false
      if (reopen) open.value = true
      pending.reject(new Error('Obsolete native failure'))
      await operation
      expect(showToast).not.toHaveBeenCalled()
      open.value = true
      nativeCopy.mockRejectedValueOnce(new Error('Current native failure'))
      await (kind === 'har' ? controller.copyHar() : controller.copyDetails('url'))
      expect(showToast).toHaveBeenCalledExactlyOnceWith('error', 'runtime.capture.copyFailed', 'Current native failure')
    } finally { controller.dispose() }
  })

  it.each(['details', 'har'])('preserves a newer $kind copy after reopen when an older copy settles', async kind => {
    const { controller, copyText, open } = createController()
    controller.requestDetails.value = details('retained')
    const pending = deferred<boolean>()
    copyText.mockReturnValueOnce(pending.promise)
    try {
      const older = kind === 'har' ? controller.copyHar() : controller.copyDetails('url')
      await vi.waitFor(() => expect(copyText).toHaveBeenCalledOnce())
      open.value = false
      open.value = true
      await (kind === 'har' ? controller.copyHar() : controller.copyDetails('json'))
      pending.resolve(true)
      await older
      expect(kind === 'har' ? controller.harCopied.value : controller.detailsCopied.value).toBe(kind === 'har' ? true : 'json')
    } finally { controller.dispose() }
  })

  it('clears copy timers on close while retaining requests, selection, filters and a pending file save', async () => {
    vi.useFakeTimers()
    const { controller, browser, open } = createController()
    const saved = await browser.saveNetworkHar()
    const pending = deferred<typeof saved>()
    browser.saveNetworkHar.mockReturnValueOnce(pending.promise)
    try {
      controller.requests.value = [request('retained')]
      await controller.selectRequest(request('retained'))
      controller.search.value = 'method:GET'
      await controller.copyDetails('url')
      await controller.copyHar()
      expect(vi.getTimerCount()).toBe(2)
      const saving = controller.saveHar()
      open.value = false
      expect(controller.detailsCopied.value).toBeNull()
      expect(controller.harCopied.value).toBe(false)
      expect(vi.getTimerCount()).toBe(0)
      expect(controller.requests.value).toEqual([request('retained')])
      expect(controller.selectedRequestId.value).toBe('retained')
      expect(controller.requestDetails.value).toEqual(details('retained'))
      expect(controller.search.value).toBe('method:GET')
      expect(controller.harSaveState.value).toBe('saving')
      pending.resolve(saved)
      await saving
      expect(controller.harSaveState.value).toBe('saved')
      expect(controller.harExport.value).toEqual(saved)
    } finally { controller.dispose() }
  })

  it('stops the close watcher when disposed', () => {
    const { controller, open } = createController()
    controller.dispose()
    controller.detailsCopied.value = 'url'
    controller.harCopied.value = true
    open.value = false
    expect(controller.detailsCopied.value).toBe('url')
    expect(controller.harCopied.value).toBe(true)
  })
})

it.each(['getState', 'syncState'] as const)('retains toggle result and draft after %s refresh failure', async failure => {
  const { browser, controller, syncState } = createController()
  const disabled = { ...route('one'), enabled: false }
  controller.routes.value = [route('one')]
  controller.routeBody.value = 'new draft'
  browser.setNetworkRouteEnabled.mockResolvedValue([disabled])
  if (failure === 'getState') browser.getState.mockRejectedValue(new Error('Refresh failed'))
  else syncState.mockImplementationOnce(async operation => { await operation; throw new Error('Sync failed') })
  try {
    await controller.setRouteEnabled('one', false)
    expect(controller.routes.value).toEqual([disabled])
    expect(controller.routeBody.value).toBe('new draft')
    expect(controller.routeError.value).toBe('network.conditions.refreshAfterChangeFailed')
    expect(browser.setNetworkRouteEnabled).toHaveBeenCalledExactlyOnceWith('tab-1', 'one', false)
  } finally { controller.dispose() }
})

it('ignores stale reads and a toggle result after a tab switch', async () => {
  const { browser, controller, activeTab } = createController()
  const read = deferred<BrowserNetworkRouteSummary[]>(), write = deferred<BrowserNetworkRouteSummary[]>()
  browser.listNetworkRoutes.mockReturnValueOnce(read.promise)
  const reading = controller.refreshRoutes()
  browser.setNetworkRouteEnabled.mockResolvedValueOnce([{ ...route('one'), enabled: false }])
  await controller.setRouteEnabled('one', false)
  read.resolve([route('one')]); await reading
  expect(controller.routes.value[0]?.enabled).toBe(false)
  browser.setNetworkRouteEnabled.mockReturnValueOnce(write.promise)
  const toggling = controller.setRouteEnabled('one', true)
  controller.reset(); activeTab.value = tab('tab-2')
  write.resolve([route('one')]); await toggling
  expect(controller.routes.value).toEqual([])
  controller.dispose()
})

it.each([
  { action: 'refresh', method: 'listNetworkRequests', error: 'monitorError' },
  { action: 'details', method: 'getNetworkRequestDetails', error: 'monitorError' },
  { action: 'replay', method: 'replayNetworkRequest', error: 'replayMessage' },
  { action: 'copy HAR', method: 'createNetworkHar', error: 'monitorError' },
  { action: 'save HAR', method: 'saveNetworkHar', error: 'monitorError' },
  { action: 'search', method: 'searchNetwork', error: 'contentSearchError' },
  { action: 'read conditions', method: 'listNetworkRoutes', error: 'routeError' },
  { action: 'add condition', method: 'addNetworkRoute', error: 'routeError' },
  { action: 'enable condition', method: 'setNetworkRouteEnabled', error: 'routeError' },
  { action: 'move condition', method: 'moveNetworkRoute', error: 'routeError' },
  { action: 'remove condition', method: 'removeNetworkRoute', error: 'routeError' },
  { action: 'clear conditions', method: 'clearNetworkRoutes', error: 'routeError' }
] as const)('shows a main-process $action failure without Electron\'s IPC wrapper', async ({ action, method, error }) => {
  const { activeTab, browser, controller } = createController()
  activeTab.value = tab('tab-1', 1)
  browser[method].mockRejectedValue(new Error(`Error invoking remote method 'network:${method}': Error: The tab is no longer available.`))
  try {
    if (action === 'refresh') await controller.refresh()
    else if (action === 'details') await controller.selectRequest(request('original'))
    else if (action === 'replay') {
      controller.requestDetails.value = details('original')
      await controller.replaySelectedRequest()
    } else if (action === 'copy HAR') await controller.copyHar()
    else if (action === 'save HAR') await controller.saveHar()
    else if (action === 'search') {
      controller.contentSearchQuery.value = 'token'
      await controller.runContentSearch()
    } else if (action === 'read conditions') await controller.refreshRoutes()
    else if (action === 'add condition') {
      controller.routePattern.value = 'https://example.test/api/new'
      await controller.addRouteFromDraft()
    } else if (action === 'enable condition') await controller.setRouteEnabled('first', false)
    else if (action === 'move condition') await controller.moveRoute('first', 'down')
    else if (action === 'remove condition') await controller.removeRoute('first')
    else await controller.clearRoutes()
    expect(controller[error].value).toBe('The tab is no longer available.')
  } finally { controller.dispose() }
})
