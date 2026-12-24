<script setup lang="ts">
import UiButton from "../../ui/UiButton.vue"
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCleaning from '~icons/material-symbols/cleaning-services-rounded'
import IconDelete from '~icons/material-symbols/delete-outline-rounded'
import IconInfo from '~icons/material-symbols/info-rounded'
import IconLanguage from '~icons/material-symbols/language-rounded'
import IconProgress from '~icons/material-symbols/progress-activity-rounded'
import IconRefresh from '~icons/material-symbols/refresh-rounded'
import IconSearch from '~icons/material-symbols/search-rounded'
import IconSwapHoriz from '~icons/material-symbols/swap-horiz-rounded'
import IconWorkspaces from '~icons/material-symbols/workspaces-rounded'
import type { PrivacySettingsController } from './usePrivacySettingsController'
import SecureDnsSettings from './SecureDnsSettings.vue'
import WebsiteDataSettings from './WebsiteDataSettings.vue'
import { vTooltip } from '../../ui/tooltip.js'
import { HISTORY_TIME_RANGES } from '../../../../shared/types.js'

interface WorkspaceDataSummary {
  id: string
  name: string
  archived: boolean
  tabCount: number
  storageOriginCount: number
}

const props = defineProps<{
  controller: PrivacySettingsController
  workspaces: WorkspaceDataSummary[]
  formatBytes: (bytes: number) => string
  formatNumber: (value: number) => string
}>()
const emit = defineEmits<{
  manageWorkspace: [workspaceId: string]
  createWorkspace: []
  transferWorkspaceData: [workspaceId?: string]
  settingError: [error: unknown]
}>()

const { t } = useI18n({ useScope: 'global' })
const {
  summary,
  clearOptions,
  summaryState,
  summaryMessage,
  websites,
  search,
  websiteState,
  clearingOrigin,
  websiteMessage,
  selectedCount,
  clearing,
  canClear,
  filteredWebsites,
  refresh,
  clearSelected,
  clearWebsite,
  websiteMeta
} = props.controller

const panelRoot = ref<HTMLElement | null>(null)
watch(() => filteredWebsites.value.map(site => site.origin).join('\n'), async (_current, _previous, onCleanup) => {
  const panel = panelRoot.value
  const focused = document.activeElement
  if (!panel || !(focused instanceof HTMLButtonElement) || !panel.contains(focused)
    || !focused.matches('button.janitor-clear-button')) return
  const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('button.janitor-clear-button'))
  const index = buttons.indexOf(focused)
  const candidates = [...buttons.slice(index + 1), ...buttons.slice(0, index).reverse()]
  let superseded = false
  onCleanup(() => { superseded = true })
  await nextTick()
  if (superseded || panelRoot.value !== panel || !panel.isConnected) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  if (focused.isConnected) {
    if (!focused.matches(':disabled')) focused.focus()
    return
  }
  const target = candidates.find(candidate => candidate.isConnected
    && !candidate.matches(':disabled, [aria-disabled="true"]'))
    ?? panel.querySelector<HTMLElement>('#history-data-heading')
  target?.focus()
}, { flush: 'pre' })
</script>

<template>
  <div ref="panelRoot" class="settings-content privacy-settings">
    <div class="setting-copy">
      <h3>{{ t('settings.privacy.heading') }}</h3>
      <p>{{ t('settings.privacy.description') }}</p>
    </div>
    <section class="workspace-data-section" aria-labelledby="workspace-data-heading">
      <div class="workspace-data-heading">
        <div>
          <h4 id="workspace-data-heading">{{ t('settings.privacy.workspaces') }}</h4>
          <p>{{ t('settings.privacy.workspacesDescription') }}</p>
        </div>
        <div class="workspace-data-actions">
          <UiButton type="button" @click="emit('createWorkspace')">{{ t('settings.privacy.createWorkspace') }}</UiButton>
          <UiButton variant="primary" type="button" :disabled="workspaces.length < 2" @click="emit('transferWorkspaceData')"><IconSwapHoriz aria-hidden="true" />{{ t('settings.privacy.transferData') }}</UiButton>
        </div>
      </div>
      <div v-if="workspaces.length" class="workspace-data-list">
        <article v-for="workspace in workspaces" :key="workspace.id" class="workspace-data-card">
          <span class="workspace-data-icon" aria-hidden="true"><IconWorkspaces /></span>
          <span class="workspace-data-copy">
            <strong>{{ workspace.name }}</strong>
            <small>{{ t(workspace.archived ? 'settings.privacy.workspaceArchived' : 'settings.privacy.workspaceActive') }} · {{ t('settings.privacy.workspaceTabs', { count: formatNumber(workspace.tabCount) }, workspace.tabCount) }} · {{ t('settings.privacy.workspaceSites', { count: formatNumber(workspace.storageOriginCount) }, workspace.storageOriginCount) }}</small>
          </span>
          <UiButton v-if="!workspace.archived" type="button" @click="emit('manageWorkspace', workspace.id)">{{ t('settings.privacy.manageWorkspace') }}</UiButton>
          <UiButton v-else type="button" @click="emit('transferWorkspaceData', workspace.id)">{{ t('settings.privacy.transferData') }}</UiButton>
        </article>
      </div>
      <p v-else class="workspace-data-empty"><strong>{{ t('workspaceLibrary.empty') }}</strong>{{ t('workspaceLibrary.emptyHelp') }}</p>
    </section>
    <WebsiteDataSettings />
    <section class="history-data-section" aria-labelledby="history-data-heading">
      <div class="setting-copy">
        <h4 id="history-data-heading" tabindex="-1">{{ t('settings.privacy.historyHeading') }}</h4>
        <p>{{ t('settings.privacy.historyDescription') }}</p>
      </div>
    <label class="settings-row history-time-range" for="history-time-range">
      <span>
        <strong>{{ t('settings.privacy.timeRange') }}</strong>
        <small id="history-time-range-description">{{ t('settings.privacy.timeRangeDescription') }}</small>
      </span>
      <select
        id="history-time-range"
        v-model="clearOptions.timeRange"
        :aria-label="t('settings.privacy.timeRange')"
        aria-describedby="history-time-range-description"
        :disabled="clearing"
      >
        <option v-for="range in HISTORY_TIME_RANGES" :key="range" :value="range">{{ t(`settings.privacy.timeRanges.${range}`) }}</option>
      </select>
    </label>
    <div class="privacy-data-actions">
      <UiButton variant="danger" class="clear-data-button" type="button" :disabled="!canClear" @click="clearSelected">
        {{ summaryState === 'clearing' ? t('settings.privacy.clearingAll') : t('settings.privacy.clearAll') }}
      </UiButton>
      <output class="privacy-data-status" :class="summaryState" aria-live="polite">{{ summaryMessage || (summary ? t('settings.privacy.totals', { history: formatNumber(summary.historyEntries) }, summary.historyEntries) : t('settings.privacy.loadingTotals')) }}</output>
    </div>
    <div class="privacy-websites-heading">
      <div>
        <h4>{{ t('settings.privacy.websites') }}</h4>
        <p>{{ t('settings.privacy.websitesDescription') }}</p>
      </div>
      <!-- Reads the totals again too, so totals that failed to load can be tried again. -->
      <UiButton class="secondary-button janitor-refresh" type="button" :disabled="websiteState === 'loading' || clearing" @click="refresh">
        <IconRefresh aria-hidden="true" />
        {{ t('settings.privacy.refresh') }}
      </UiButton>
    </div>
    <div class="janitor-search-field">
      <IconSearch aria-hidden="true" />
      <input v-model="search" type="search" :aria-label="t('settings.privacy.search')" autocomplete="off" spellcheck="false" :placeholder="t('settings.privacy.search')" />
      <span>{{ t('settings.privacy.range', { shown: formatNumber(filteredWebsites.length), total: formatNumber(websites.length) }) }}</span>
    </div>
    <div class="janitor-list" :aria-busy="websiteState === 'loading'">
      <div v-if="websiteState === 'loading' && !websites.length" class="site-permissions-empty janitor-empty">
        <IconProgress class="state-spinner" aria-hidden="true" />
        <strong>{{ t('settings.privacy.finding') }}</strong>
        <p>{{ t('settings.privacy.checking') }}</p>
      </div>
      <div v-else-if="!websites.length" class="site-permissions-empty janitor-empty">
        <IconCleaning aria-hidden="true" />
        <strong>{{ t('settings.privacy.empty') }}</strong>
        <p>{{ t('settings.privacy.emptyDescription') }}</p>
      </div>
      <div v-else-if="!filteredWebsites.length" class="site-permissions-empty janitor-empty">
        <IconSearch aria-hidden="true" />
        <strong>{{ t('settings.privacy.noMatches') }}</strong>
        <p>{{ t('settings.privacy.noMatchesDescription') }}</p>
      </div>
      <article v-for="site in filteredWebsites" v-else :key="site.origin" class="janitor-site">
        <span class="janitor-site-icon" aria-hidden="true"><IconLanguage /></span>
        <span class="janitor-site-copy">
          <strong v-tooltip="site.title">{{ site.hostname }}</strong>
          <small v-tooltip="site.origin">{{ site.origin }}</small>
          <span v-if="websiteMeta(site).length" class="janitor-site-meta">
            <span v-for="item in websiteMeta(site)" :key="item">{{ item }}</span>
          </span>
          <span v-else class="janitor-site-meta"><span>{{ t('settings.privacy.known') }}</span></span>
        </span>
        <UiButton variant="danger"
          class="janitor-clear-button"
          type="button"
          :aria-label="t('settings.privacy.clearSiteAria', { origin: site.origin })"
          :disabled="selectedCount === 0"
          :aria-disabled="clearing"
          @click="clearWebsite(site)"
        >
          <IconProgress v-if="clearingOrigin === site.origin" class="state-spinner" aria-hidden="true" />
          <IconDelete v-else aria-hidden="true" />
          {{ clearingOrigin === site.origin ? t('settings.privacy.clearing') : t('settings.privacy.clear') }}
        </UiButton>
      </article>
    </div>
    <output class="privacy-data-status janitor-status" :class="websiteState" aria-live="polite">{{ websiteMessage }}</output>
    <div class="settings-info">
      <span class="info-dot" aria-hidden="true"><IconInfo /></span>
      <p>{{ t('settings.privacy.exclusions', { bookmarks: summary?.bookmarkCount === undefined ? '…' : formatNumber(summary.bookmarkCount), passwords: summary?.savedPasswordCount === undefined ? '…' : formatNumber(summary.savedPasswordCount), permissions: summary?.permissionDecisionCount === undefined ? '…' : formatNumber(summary.permissionDecisionCount) }) }}</p>
    </div>
    </section>
    <SecureDnsSettings @setting-error="emit('settingError', $event)" />
  </div>
</template>
