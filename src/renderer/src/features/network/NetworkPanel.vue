<script setup lang="ts">
import UiButton from "../../ui/UiButton.vue"
import type { CopyTextWithFeedback } from '../../composables/useShellFeedbackController.js'
import { nextTick, onBeforeUnmount, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/material-symbols/check-rounded'
import IconClose from '~icons/material-symbols/close-rounded'
import IconCode from '~icons/material-symbols/code-rounded'
import IconComment from '~icons/material-symbols/add-comment-outline-rounded'
import IconCopy from '~icons/material-symbols/content-copy-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconDownload from '~icons/material-symbols/download-rounded'
import IconDownloadDone from '~icons/material-symbols/download-done-rounded'
import IconInfo from '~icons/material-symbols/info-rounded'
import IconKeyboardArrowDown from '~icons/material-symbols/keyboard-arrow-down-rounded'
import IconKeyboardArrowUp from '~icons/material-symbols/keyboard-arrow-up-rounded'
import IconNetworkCheck from '~icons/material-symbols/network-check-rounded'
import IconProgress from '~icons/material-symbols/progress-activity-rounded'
import IconRefresh from '~icons/material-symbols/refresh-rounded'
import IconReplay from '~icons/material-symbols/replay-rounded'
import IconSearch from '~icons/material-symbols/search-rounded'
import IconTerminal from '~icons/material-symbols/terminal-rounded'
import IconWarning from '~icons/material-symbols/warning-rounded'
import {
  formatBytes as formatLocalizedBytes,
  formatNumber
} from '../../../../shared/format'
import type {
  BrowserNetworkRequestSortBy,
  BrowserState,
  BrowserTabState,
  PanelDock,
  SupportedLocale
} from '../../../../shared/types'
import { useNetworkController } from './useNetworkController'
import { ignoreHeldEnter } from '../../held-enter.js'
import NetworkContentSearch from './NetworkContentSearch.vue'
import NetworkRequestConditions from './NetworkRequestConditions.vue'
import NetworkRequestMessages from './NetworkRequestMessages.vue'
import NetworkRequestPriority from './NetworkRequestPriority.vue'
import NetworkRequestRelationships from './NetworkRequestRelationships.vue'
import NetworkRequestTiming from './NetworkRequestTiming.vue'
import PanelDockPicker from '../panels/PanelDockPicker.vue'
import { vTooltip } from '../../ui/tooltip.js'

const props = defineProps<{
  activeTab?: BrowserTabState
  locale: SupportedLocale
  copyText: CopyTextWithFeedback
  syncState: (operation: Promise<BrowserState>) => Promise<void>
  preservationBusy: boolean
  updatePreservation: (event: Event) => unknown
  keepsSeparatePanelOpen: () => boolean
  commentOnRequest: (requestId: string) => unknown
}>()
const open = defineModel<boolean>('open', { required: true })
const dock = defineModel<PanelDock>('dock', { required: true })
const { t } = useI18n({ useScope: 'global' })
const {
  monitorState: networkMonitorState,
  requests: networkRequests,
  requestDetails: networkRequestDetails,
  selectedRequestId: networkSelectedRequestId,
  requestDetailsLoading: networkRequestDetailsLoading,
  monitorError: networkMonitorError,
  detailsCopied: networkDetailsCopied,
  canCopyResponseBody,
  replayState: networkReplayState,
  replayMessage: networkReplayMessage,
  search: networkSearch,
  contentSearchOpen: networkContentSearchOpen,
  contentSearchQuery: networkContentSearchQuery,
  contentSearchCaseSensitive: networkContentSearchCaseSensitive,
  contentSearchState: networkContentSearchState,
  contentSearchResult: networkContentSearchResult,
  contentSearchError: networkContentSearchError,
  resourceFilter: networkResourceFilter,
  failuresOnly: networkFailuresOnly,
  sortBy: networkSortBy,
  sortDirection: networkSortDirection,
  harCopied: networkHarCopied,
  harSaveState: networkHarSaveState,
  harExport: networkHarExport,
  requestConditionsExpanded,
  routes: networkRoutes,
  routeState: networkRouteState,
  routeError: networkRouteError,
  routeMode: networkRouteMode,
  routePattern: networkRoutePattern,
  routeMethod: networkRouteMethod,
  routeTimes: networkRouteTimes,
  routeAbort: networkRouteAbort,
  routeThrottle: networkRouteThrottle,
  routeStatus: networkRouteStatus,
  routeHeaders: networkRouteHeaders,
  routeBody: networkRouteBody,
  resourceFilters: networkResourceFilters,
  sortOptions: networkSortOptions,
  filteredRequests: filteredNetworkRequests,
  waterfallRange: networkWaterfallRange,
  failureCount: networkFailureCount,
  responseBytes: networkResponseBytes,
  reset: resetNetworkMonitorView,
  refresh: refreshNetworkMonitor,
  refreshRoutes: refreshNetworkRoutes,
  refreshAll: refreshNetwork,
  openRequestConditions,
  addRouteFromDraft: addNetworkRouteFromDraft,
  setRouteEnabled: setNetworkRouteEnabled,
  removeRoute: removeNetworkRoute,
  moveRoute: moveNetworkRoute,
  clearRoutes: clearActiveNetworkRoutes,
  selectRequest: selectNetworkRequest,
  refreshSelectedRequest: refreshSelectedNetworkRequest,
  replaySelectedRequest: replaySelectedNetworkRequest,
  selectRelatedRequest: selectRelatedNetworkRequest,
  closeContentSearch: closeNetworkContentSearch,
  toggleContentSearch: toggleNetworkContentSearch,
  runContentSearch: runNetworkContentSearch,
  selectSearchMatch: selectNetworkSearchMatch,
  copyDetails: copySanitizedNetworkDetails,
  copyHar: copySanitizedNetworkHar,
  saveHar: saveSanitizedNetworkHar,
  requestStatus: networkRequestStatus,
  requestDuration: networkRequestDuration,
  waterfallStyle: networkWaterfallStyle,
  waterfallLabel: networkWaterfallLabel,
  toggleSortDirection: toggleNetworkSortDirection,
  setSortBy: setNetworkSortByValue,
  requestName: networkRequestName,
  requestSourceSummary: networkRequestSourceSummary,
  initiatorLabel: networkInitiatorLabel,
  relationshipCount: networkRelationshipCount,
  sourceLocation: networkSourceLocation,
  formatMilliseconds: formatNetworkMilliseconds,
  timingRows: networkTimingRows,
  timingPercent: networkTimingPercent,
  canFormatRequestCopy: canFormatNetworkRequestCopy,
  isRequestFailure: isNetworkRequestFailure,
  responseSourceLabel: networkResponseSourceLabel,
  serviceWorkerSourceLabel: serviceWorkerResponseSourceLabel,
  requestCategoryLabel: networkRequestCategoryLabel,
  resourceTypeLabel: networkResourceTypeLabel,
  messageDirectionLabel: networkMessageDirectionLabel,
  messageKindLabel: networkMessageKindLabel,
  bodyPlaceholderLabel: networkBodyPlaceholderLabel,
  bodyReasonLabel: networkBodyReasonLabel,
  replayRequiresConfirmation: networkReplayRequiresConfirmation,
  dispose
} = useNetworkController({
  activeTab: toRef(props, 'activeTab'),
  open,
  browser: window.hronaut,
  translate: (message, parameters) => t(message, parameters ?? {}),
  locale: () => props.locale,
  copyText: props.copyText,
  syncState: props.syncState,
  keepsSeparatePanelOpen: props.keepsSeparatePanelOpen
})

function localNumber(value: number): string {
  return formatNumber(props.locale, value)
}

function formatBytes(value: number): string {
  return formatLocalizedBytes(props.locale, value)
}

function debugTimestamp(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return value
  return new Intl.DateTimeFormat(props.locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3
  }).format(date)
}

/**
 * Clear is disabled once nothing is left to clear, so Chromium moves its focus to the document body. Give the focus to
 * the request filter instead, unless you moved it meanwhile or the panel closed.
 */
async function clearRequests(event: Event): Promise<void> {
  const button = event.currentTarget instanceof HTMLElement && document.activeElement === event.currentTarget
    ? event.currentTarget : null
  const panel = button?.closest('.network-monitor-panel')
  await refreshNetworkMonitor(true)
  await nextTick()
  if (!button || !panel?.isConnected || !open.value || !document.hasFocus()) return
  if (document.activeElement !== document.body && document.activeElement !== button) return
  const target = [button,
    panel.querySelector<HTMLInputElement>('.network-monitor-tools .network-monitor-search input'),
    panel.querySelector<HTMLButtonElement>('.panel-close')
  ].find((element) => element?.isConnected && !element.matches(':disabled'))
  target?.focus()
}

/**
 * Every request condition control is disabled while a change applies, and a removed rule, or one moved to the end, takes
 * its button away, so Chromium moves the focus to the document body. Give it back to the control you used once it is
 * enabled again, or else to the Request conditions section, unless you moved it meanwhile or the panel closed. Not to
 * another rule's button or the form: a held Enter would change that rule or add the draft.
 */
async function keepConditionFocus(action: () => Promise<unknown>): Promise<void> {
  const active = document.activeElement
  const section = active instanceof HTMLElement ? active.closest<HTMLElement>('.request-conditions') : null
  const focused = section ? active as HTMLElement : null
  await action()
  await nextTick()
  if (!focused || !section?.isConnected || !open.value || !document.hasFocus()) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  const target = focused.isConnected && !focused.matches(':disabled') ? focused : section
  target.focus()
}

// The second click of a double-click is the same decision as the first, so it cannot confirm a replay the first one
// asked to confirm.
function replayClicked(event: MouseEvent): void {
  if (event.detail > 1) return
  void replaySelectedNetworkRequest()
}

function setNetworkSortBy(event: Event): void {
  setNetworkSortByValue((event.target as HTMLSelectElement).value as BrowserNetworkRequestSortBy)
}

watch(
  () => [props.activeTab?.id, props.activeTab?.networkRouteCount, props.activeTab?.networkConditionState?.application] as const,
  ([tabId]) => {
    if (tabId && open.value) void refreshNetworkRoutes(true)
  }
)

// Docked back from its window, the panel was open all along, so it reads the page's requests as they are now instead of
// showing the ones it had before it left. The panel window itself is closing then, so it reads nothing.
watch(dock, (next, previous) => {
  if (open.value && previous === 'window' && next !== 'window' && !props.keepsSeparatePanelOpen()) void refreshNetwork()
})

defineExpose({
  reset: resetNetworkMonitorView,
  refresh: refreshNetworkMonitor,
  refreshRoutes: refreshNetworkRoutes,
  refreshAll: refreshNetwork,
  openRequestConditions
})
onBeforeUnmount(dispose)
</script>

<template>
    <section
      v-if="open"
      class="accessibility-panel network-monitor-panel"
      data-shell-docked-panel
      role="dialog"
      aria-modal="false"
      aria-labelledby="network-monitor-title"
      :aria-busy="networkMonitorState === 'loading'"
    >
      <header>
        <div>
          <span class="eyebrow">{{ t('network.kicker') }}</span>
          <h2 id="network-monitor-title">{{ t('network.heading') }}</h2>
        </div>
        <div class="network-monitor-header-actions">
          <PanelDockPicker v-model="dock" :label="t('panelDocks.network')" />
          <UiButton appearance="application"
            type="button"
            :class="{ active: networkContentSearchOpen }"
            :aria-label="t('network.searchContent')"
            v-tooltip="t('network.searchContentTitle')"
            @click="toggleNetworkContentSearch"
          ><IconSearch aria-hidden="true" /></UiButton>
          <UiButton appearance="application" type="button" :aria-label="t('network.refreshRequests')" v-tooltip="t('network.refresh')" @click="refreshNetworkMonitor()"><IconRefresh aria-hidden="true" /></UiButton>
          <UiButton appearance="application" class="panel-close" type="button" :aria-label="t('network.close')" @click="open = false"><IconClose aria-hidden="true" /></UiButton>
        </div>
      </header>
      <div class="network-monitor-scroll">
      <div class="panel-scroll-body">
        <NetworkRequestConditions
          v-model:expanded="requestConditionsExpanded"
          v-model:mode="networkRouteMode"
          v-model:pattern="networkRoutePattern"
          v-model:method="networkRouteMethod"
          v-model:times="networkRouteTimes"
          v-model:abort="networkRouteAbort"
          v-model:throttle="networkRouteThrottle"
          v-model:status="networkRouteStatus"
          v-model:headers="networkRouteHeaders"
          v-model:body="networkRouteBody"
          :routes="activeTab?.networkConditionState?.application !== 'confirmed' ? (activeTab?.networkConditionState?.retainedRules ?? networkRoutes) : networkRoutes"
          :application="activeTab?.networkConditionState?.application"
          :state="networkRouteState"
          :error="networkRouteError"
          :locale="locale"
          @move="(routeId, direction) => keepConditionFocus(() => moveNetworkRoute(routeId, direction))"
          @remove="(routeId) => keepConditionFocus(() => removeNetworkRoute(routeId))"
          @set-enabled="(routeId, enabled) => keepConditionFocus(() => setNetworkRouteEnabled(routeId, enabled))"
          @add="keepConditionFocus(addNetworkRouteFromDraft)"
          @clear="keepConditionFocus(clearActiveNetworkRoutes)"
        />
        <div class="network-monitor-tools">
          <label class="network-monitor-search">
            <IconSearch aria-hidden="true" />
            <input
              v-model="networkSearch"
              type="search"
              :aria-label="t('network.filterAria')"
              :placeholder="t('network.filterPlaceholder')"
              v-tooltip="t('network.filterTitle')"
              spellcheck="false"
            />
          </label>
          <div class="network-sort-controls">
            <label>
              <span>{{ t('network.sort') }}</span>
              <select :value="networkSortBy" :aria-label="t('network.sortAria')" @change="setNetworkSortBy">
                <option v-for="option in networkSortOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
              </select>
            </label>
            <UiButton appearance="application"
              type="button"
              :aria-label="t('network.sortDirection', { direction: networkSortDirection === 'asc' ? t('network.ascending') : t('network.descending') })"
              v-tooltip="networkSortDirection === 'asc' ? t('network.ascendingTitle') : t('network.descendingTitle')"
              @click="toggleNetworkSortDirection"
            >
              <IconKeyboardArrowUp v-if="networkSortDirection === 'asc'" aria-hidden="true" />
              <IconKeyboardArrowDown v-else aria-hidden="true" />
            </UiButton>
          </div>
          <label class="network-failures-toggle">
            <input v-model="networkFailuresOnly" type="checkbox" />
            {{ t('network.failuresOnly') }}
            <span v-if="networkFailureCount">{{ localNumber(networkFailureCount) }}</span>
          </label>
          <label class="preserve-logs-toggle" v-tooltip="t('network.preserveTitle')">
            <input type="checkbox" :checked="activeTab?.preserveDiagnosticLogs" :disabled="preservationBusy" @change="updatePreservation" />
            {{ t('network.preserve') }}
          </label>
        </div>
        <div class="network-resource-filters" role="group" :aria-label="t('network.resourceFilterAria')">
          <UiButton appearance="application"
            v-for="filter in networkResourceFilters"
            :key="filter.value || 'all'"
            type="button"
            :class="{ active: networkResourceFilter === filter.value }"
            :aria-pressed="networkResourceFilter === filter.value"
            @click="networkResourceFilter = filter.value"
          >{{ filter.label }}</UiButton>
        </div>
        <NetworkContentSearch
          v-model:open="networkContentSearchOpen"
          v-model:query="networkContentSearchQuery"
          v-model:case-sensitive="networkContentSearchCaseSensitive"
          :state="networkContentSearchState"
          :result="networkContentSearchResult"
          :error="networkContentSearchError"
          :locale="locale"
          @search="runNetworkContentSearch"
          @close="closeNetworkContentSearch"
          @select="selectNetworkSearchMatch"
        />
        <p v-if="networkMonitorError" class="network-monitor-error" role="alert">{{ networkMonitorError }}</p>
        <div v-if="networkMonitorState === 'loading' && !networkRequests.length" class="network-monitor-empty" role="status">
          <IconProgress class="state-spinner" aria-hidden="true" />
          <strong>{{ t('network.reading') }}</strong>
        </div>
        <div v-else class="network-monitor-workspace">
          <div class="network-request-list" role="listbox" :aria-label="t('network.requestsAria')">
            <UiButton appearance="application"
              v-for="request in filteredNetworkRequests"
              :key="request.id"
              type="button"
              role="option"
              :aria-selected="networkSelectedRequestId === request.id"
              :data-request-id="request.id"
              :class="{
                selected: networkSelectedRequestId === request.id,
                failed: isNetworkRequestFailure(request)
              }"
              @click="selectNetworkRequest(request)"
            >
              <span class="network-request-primary">
                <span class="network-request-status">{{ networkRequestStatus(request) }}</span>
                <strong v-tooltip="request.url">{{ networkRequestName(request) }}</strong>
                <small
                  v-if="request.responseSource && request.responseSource !== 'network'"
                  class="network-request-source"
                  v-tooltip="networkRequestSourceSummary(request)"
                >{{ networkResponseSourceLabel(request.responseSource) }}</small>
              </span>
              <span class="network-request-meta">
                <span>{{ request.method }}</span>
                <span>{{ networkRequestCategoryLabel(request.resourceType) }}</span>
                <span>{{ request.responseSizeBytes !== undefined ? formatBytes(request.responseSizeBytes) : '—' }}</span>
                <span>{{ networkRequestDuration(request) }}</span>
              </span>
              <span
                v-if="networkWaterfallRange"
                class="network-request-waterfall"
                role="img"
                :aria-label="networkWaterfallLabel(request)"
                v-tooltip="networkWaterfallLabel(request)"
              >
                <i
                  :class="{ pending: request.durationMs === undefined && !request.completedAt }"
                  :style="networkWaterfallStyle(request)"
                />
              </span>
            </UiButton>
            <div v-if="!filteredNetworkRequests.length" class="network-monitor-empty compact">
              <IconNetworkCheck aria-hidden="true" />
              <strong>{{ networkRequests.length ? t('network.noMatches') : t('network.noRequests') }}</strong>
              <span>{{ networkRequests.length ? t('network.changeFilters') : t('network.useWebsite') }}</span>
            </div>
          </div>
          <div class="network-request-details" aria-live="polite">
            <div v-if="networkSelectedRequestId" class="network-detail-actions">
              <div class="network-detail-copy-actions">
                <UiButton appearance="application" type="button"
                  :aria-disabled="networkRequestDetailsLoading || networkReplayState === 'replaying'"
                  @click="refreshSelectedNetworkRequest"
                ><IconRefresh aria-hidden="true" /> {{ t('network.refreshSelectedDetails') }}</UiButton>
              </div>
            </div>
            <div v-if="networkRequestDetailsLoading" class="network-monitor-empty compact" role="status">
              <IconProgress class="state-spinner" aria-hidden="true" />
              <strong>{{ t('network.detailsLoading') }}</strong>
            </div>
            <template v-else-if="networkRequestDetails">
              <header class="network-detail-heading">
                <span>{{ networkRequestDetails.method }}</span>
                <strong>{{ networkRequestStatus(networkRequestDetails) }}</strong>
                <small>{{ networkRequestDetails.response.protocol || networkResourceTypeLabel(networkRequestDetails.resourceType) }}</small>
              </header>
              <code class="network-detail-url">{{ networkRequestDetails.url }}</code>
              <NetworkRequestPriority :priority="networkRequestDetails.priority" />
              <details v-if="networkRequestDetails.responseSource" class="network-response-origin" open>
                <summary>
                  {{ t('network.details.responseSource') }}
                  <span>{{ networkRequestSourceSummary(networkRequestDetails) }}</span>
                </summary>
                <dl>
                  <template v-if="networkRequestDetails.serviceWorkerResponseSource">
                    <dt>{{ t('network.details.workerResponse') }}</dt>
                    <dd>{{ serviceWorkerResponseSourceLabel(networkRequestDetails.serviceWorkerResponseSource) }}</dd>
                  </template>
                  <template v-if="networkRequestDetails.cacheStorageCacheName">
                    <dt>{{ t('network.details.cacheName') }}</dt>
                    <dd><code>{{ networkRequestDetails.cacheStorageCacheName }}</code></dd>
                  </template>
                </dl>
                <p v-if="networkRequestDetails.responseSource === 'network'">{{ t('network.details.directNetwork') }}</p>
              </details>
              <div class="network-detail-actions">
                <span>
                  {{ t('network.details.evidence') }}<template v-if="canFormatNetworkRequestCopy(networkRequestDetails)">{{ ' ' + t('network.details.reviewCommands') }}</template>
                </span>
                <div class="network-detail-copy-actions">
                  <UiButton appearance="application" variant="danger"
                    v-if="networkRequestDetails.resourceType.toLowerCase() === 'xhr'"
                    type="button"
                    :class="{
                      danger: networkReplayState === 'confirming',
                      complete: networkReplayState === 'replayed'
                    }"
                    :disabled="networkReplayState === 'replaying'"
                    v-tooltip="networkReplayRequiresConfirmation(networkRequestDetails.method)
                      ? t('network.details.replayRisk')
                      : t('network.details.replaySafe')"
                    @keydown="ignoreHeldEnter"
                    @click="replayClicked"
                  >
                    <IconProgress v-if="networkReplayState === 'replaying'" class="state-spinner" aria-hidden="true" />
                    <IconCheck v-else-if="networkReplayState === 'replayed'" aria-hidden="true" />
                    <IconWarning v-else-if="networkReplayState === 'confirming'" aria-hidden="true" />
                    <IconReplay v-else aria-hidden="true" />
                    {{ networkReplayState === 'confirming'
                      ? t('network.details.confirmReplay', { method: networkRequestDetails.method.toUpperCase() })
                      : networkReplayState === 'replaying'
                        ? t('network.details.replaying')
                        : networkReplayState === 'replayed'
                          ? t('network.details.replayed')
                          : t('network.details.replay') }}
                  </UiButton>
                  <UiButton appearance="application" type="button" @click="commentOnRequest(networkRequestDetails.id)">
                    <IconComment aria-hidden="true" /> {{ t('panels.elementComments') }}
                  </UiButton>
                  <UiButton appearance="application" type="button" @click="copySanitizedNetworkDetails('url')">
                    <IconCheck v-if="networkDetailsCopied === 'url'" aria-hidden="true" />
                    <IconCopy v-else aria-hidden="true" />
                    {{ networkDetailsCopied === 'url' ? t('network.details.copiedUrl') : t('network.details.copyUrl') }}
                  </UiButton>
                  <UiButton appearance="application" type="button" @click="copySanitizedNetworkDetails('json')">
                    <IconCheck v-if="networkDetailsCopied === 'json'" aria-hidden="true" />
                    <IconCode v-else aria-hidden="true" />
                    {{ networkDetailsCopied === 'json' ? t('network.details.copiedJson') : t('network.details.copyJson') }}
                  </UiButton>
                  <UiButton appearance="application"
                    v-if="canFormatNetworkRequestCopy(networkRequestDetails)"
                    type="button"
                    @click="copySanitizedNetworkDetails('curl')"
                  >
                    <IconCheck v-if="networkDetailsCopied === 'curl'" aria-hidden="true" />
                    <IconTerminal v-else aria-hidden="true" />
                    {{ networkDetailsCopied === 'curl' ? t('network.details.copiedCurl') : t('network.details.copyCurl') }}
                  </UiButton>
                  <UiButton appearance="application"
                    v-if="canFormatNetworkRequestCopy(networkRequestDetails)"
                    type="button"
                    @click="copySanitizedNetworkDetails('powershell')"
                  >
                    <IconCheck v-if="networkDetailsCopied === 'powershell'" aria-hidden="true" />
                    <IconTerminal v-else aria-hidden="true" />
                    {{ networkDetailsCopied === 'powershell' ? t('network.details.copiedPowerShell') : t('network.details.copyPowerShell') }}
                  </UiButton>
                  <UiButton appearance="application"
                    v-if="canFormatNetworkRequestCopy(networkRequestDetails)"
                    type="button"
                    @click="copySanitizedNetworkDetails('fetch')"
                  >
                    <IconCheck v-if="networkDetailsCopied === 'fetch'" aria-hidden="true" />
                    <IconCopy v-else aria-hidden="true" />
                    {{ networkDetailsCopied === 'fetch' ? t('network.details.copiedFetch') : t('network.details.copyFetch') }}
                  </UiButton>
                </div>
              </div>
              <p
                v-if="networkReplayMessage"
                class="network-replay-feedback"
                :class="networkReplayState"
                :role="networkReplayState === 'error' ? 'alert' : 'status'"
              >{{ networkReplayMessage }}</p>
              <details v-if="networkRequestDetails.initiator" open>
                <summary>{{ t('network.details.initiator') }} <span>{{ networkInitiatorLabel(networkRequestDetails.initiator.type) }}</span></summary>
                <div class="network-initiator-details">
                  <p v-if="networkRequestDetails.initiator.redirectedFrom">
                    <strong>{{ t('network.details.redirectedFrom') }}</strong>
                    <code>{{ networkRequestDetails.initiator.redirectedFrom }}</code>
                  </p>
                  <p v-if="networkRequestDetails.initiator.url">
                    <strong>{{ t('network.details.source') }}</strong>
                    <code>{{ networkSourceLocation(networkRequestDetails.initiator.url, networkRequestDetails.initiator.lineNumber, networkRequestDetails.initiator.columnNumber) }}</code>
                  </p>
                  <ol v-if="networkRequestDetails.initiator.stack?.length" class="network-initiator-stack">
                    <li v-for="(frame, index) in networkRequestDetails.initiator.stack" :key="`${frame.url || 'inline'}:${frame.lineNumber}:${frame.columnNumber}:${index}`">
                      <strong>{{ frame.functionName || t('network.details.anonymous') }}</strong>
                      <code>{{ networkSourceLocation(frame.url, frame.lineNumber, frame.columnNumber) }}</code>
                    </li>
                  </ol>
                  <p v-if="networkRequestDetails.initiator.stackTruncated">{{ t('network.details.truncatedStack') }}</p>
                  <p v-if="!networkRequestDetails.initiator.url && !networkRequestDetails.initiator.redirectedFrom && !networkRequestDetails.initiator.stack?.length">{{ t('network.details.initiatorUnavailable') }}</p>
                </div>
              </details>
              <NetworkRequestRelationships
                v-if="networkRequestDetails.relationships"
                :request="networkRequestDetails"
                :relationships="networkRequestDetails.relationships"
                :related-count="networkRelationshipCount(networkRequestDetails)"
                :request-name="networkRequestName"
                :request-status="networkRequestStatus"
                :resource-type-label="networkResourceTypeLabel"
                :format-number="localNumber"
                @select="selectRelatedNetworkRequest"
              />
              <NetworkRequestMessages
                :request="networkRequestDetails"
                :direction-label="networkMessageDirectionLabel"
                :kind-label="networkMessageKindLabel"
                :format-number="localNumber"
                :format-bytes="formatBytes"
                :format-timestamp="debugTimestamp"
              />
              <NetworkRequestTiming
                :timing="networkRequestDetails.timing"
                :server-timing="networkRequestDetails.response.serverTiming"
                :rows="networkTimingRows"
                :percent="networkTimingPercent"
                :format-number="localNumber"
                :format-milliseconds="formatNetworkMilliseconds"
              />
              <details open>
                <summary>{{ t('network.details.requestHeaders') }} <span>{{ localNumber(Object.keys(networkRequestDetails.request.headers).length) }}</span></summary>
                <dl v-if="Object.keys(networkRequestDetails.request.headers).length" class="network-header-list">
                  <template v-for="(value, name) in networkRequestDetails.request.headers" :key="name">
                    <dt>{{ name }}</dt><dd>{{ Array.isArray(value) ? value.join('\n') : value }}</dd>
                  </template>
                </dl>
                <p v-else>{{ t('network.details.noRequestHeaders') }}</p>
              </details>
              <details v-if="networkRequestDetails.request.body">
                <summary>{{ t('network.details.requestBody') }} <span v-if="networkRequestDetails.request.body.redacted">{{ t('network.details.sanitized') }}</span></summary>
                <p v-if="networkBodyPlaceholderLabel(networkRequestDetails.request.body)">{{ networkBodyPlaceholderLabel(networkRequestDetails.request.body) }}</p>
                <pre v-else>{{ networkRequestDetails.request.body.text }}</pre>
              </details>
              <details open>
                <summary>{{ t('network.details.responseHeaders') }} <span>{{ localNumber(Object.keys(networkRequestDetails.response.headers).length) }}</span></summary>
                <dl v-if="Object.keys(networkRequestDetails.response.headers).length" class="network-header-list">
                  <template v-for="(value, name) in networkRequestDetails.response.headers" :key="name">
                    <dt>{{ name }}</dt><dd>{{ Array.isArray(value) ? value.join('\n') : value }}</dd>
                  </template>
                </dl>
                <p v-else>{{ t('network.details.noResponseHeaders') }}</p>
              </details>
              <details>
                <summary>{{ t('network.details.responseBody') }} <span v-if="networkRequestDetails.response.body.redacted">{{ t('network.details.sanitized') }}</span></summary>
                <UiButton appearance="application" type="button" :disabled="!canCopyResponseBody" @click="copySanitizedNetworkDetails('response')">
                  <IconCheck v-if="networkDetailsCopied === 'response'" aria-hidden="true" />
                  <IconCopy v-else aria-hidden="true" />
                  {{ networkDetailsCopied === 'response' ? t('network.details.copiedResponseBody') : t('network.details.copyResponseBody') }}
                </UiButton>
                <template v-if="networkRequestDetails.response.body.available">
                  <p v-if="networkBodyPlaceholderLabel(networkRequestDetails.response.body)">{{ networkBodyPlaceholderLabel(networkRequestDetails.response.body) }}</p>
                  <pre v-else>{{ networkRequestDetails.response.body.text }}</pre>
                </template>
                <p v-else>{{ networkBodyReasonLabel(networkRequestDetails.response.body.reason) }}</p>
              </details>
              <p class="network-detail-safety"><IconInfo aria-hidden="true" /> {{ t('network.details.safety') }}</p>
            </template>
            <div v-else class="network-monitor-empty compact">
              <IconNetworkCheck aria-hidden="true" />
              <strong>{{ t('network.selectRequest') }}</strong>
              <span>{{ t('network.selectDescription') }}</span>
            </div>
          </div>
        </div>
      </div>
      <footer>
        <span>{{ t('network.summary', { visible: localNumber(filteredNetworkRequests.length), total: localNumber(networkRequests.length), bytes: formatBytes(networkResponseBytes) }) }}</span>
        <div class="network-monitor-actions">
          <UiButton appearance="application" type="button" :disabled="!networkRequests.length" @click="clearRequests"><IconDelete aria-hidden="true" /> {{ t('network.clear') }}</UiButton>
          <UiButton appearance="application" type="button" :disabled="!filteredNetworkRequests.length" @click="copySanitizedNetworkHar">
            <IconCheck v-if="networkHarCopied" aria-hidden="true" />
            <IconCopy v-else aria-hidden="true" />
            {{ networkHarCopied ? t('network.copied') : t('network.copyHar') }}
          </UiButton>
          <UiButton appearance="application" variant="primary"
            type="button"
            class="primary"
            v-tooltip="networkHarExport?.path"
            :disabled="!filteredNetworkRequests.length || networkHarSaveState === 'saving'"
            @click="saveSanitizedNetworkHar"
          >
            <IconProgress v-if="networkHarSaveState === 'saving'" class="state-spinner" aria-hidden="true" />
            <IconDownloadDone v-else-if="networkHarSaveState === 'saved'" aria-hidden="true" />
            <IconDownload v-else aria-hidden="true" />
            {{ networkHarSaveState === 'saving' ? t('network.saving') : networkHarSaveState === 'saved' ? t('network.saved') : t('network.saveHar') }}
          </UiButton>
        </div>
      </footer>
      </div>
    </section>
</template>
