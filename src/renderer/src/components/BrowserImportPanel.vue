<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BrowserState, HronautApi } from '../../../shared/types.js'
import type {
  BrowserImportErrorCode, BrowserImportOutcome, BrowserImportPreview, BrowserImportProfile, BrowserImportResponse,
  BrowserImportResult, BrowserImportSite, BrowserImportSiteResult
} from '../../../shared/browser-import.js'
import IconBlock from '~icons/material-symbols/block-rounded'
import IconCheck from '~icons/material-symbols/check-circle-rounded'
import IconError from '~icons/material-symbols/error-rounded'
import IconKept from '~icons/material-symbols/do-not-disturb-on-rounded'
import UiButton from '../ui/UiButton.vue'
import UiCheckbox from '../ui/UiCheckbox.vue'
import UiEmptyState from '../ui/UiEmptyState.vue'
import UiInput from '../ui/UiInput.vue'
import UiNotice from '../ui/UiNotice.vue'
import UiSpinner from '../ui/UiSpinner.vue'
import { friendlyUiError } from '../composables/useAppToastController.js'
import BrowserImportKeyFix from './BrowserImportKeyFix.vue'

/** A refusal from the main process that keeps its code, so the panel can say how to fix it. */
class BrowserImportFailure extends Error {
  constructor(readonly code: BrowserImportErrorCode, message: string) { super(message) }
}

const props = defineProps<{
  workspaceId: string
  state: BrowserState
  browser: HronautApi
  syncState: (next: Promise<BrowserState> | BrowserState) => Promise<void>
}>()
/** Busy covers only what must not be interrupted; reading a browser stops when the dialog closes. */
const emit = defineEmits<{ busy: [boolean]; close: [] }>()
const { t, locale } = useI18n()
const panel = ref<HTMLElement | null>(null)
const profiles = ref<BrowserImportProfile[]>([])
const listed = ref(false)
const profileId = ref('')
const preview = ref<BrowserImportPreview | null>(null)
const result = ref<BrowserImportResult | null>(null)
const selected = ref<string[]>([])
const filter = ref('')
const working = ref<'listing' | 'reading' | 'writing' | ''>('')
const error = ref('')
const errorCode = ref<BrowserImportErrorCode>()
const reloaded = ref(false)
let generation = 0
const archived = computed(() => props.state.savedTabGroups.some(g => g.id === props.workspaceId))
const profile = computed(() => profiles.value.find(p => p.id === profileId.value))
const matching = computed(() => {
  const query = filter.value.trim().toLowerCase()
  return preview.value?.sites.filter(site => site.hosts.some(host => host.includes(query))) ?? []
})
const websites = computed(() => matching.value.filter(site => !site.tracker))
const trackers = computed(() => matching.value.filter(site => site.tracker))
/** What Select all covers: the websites shown, and trackers only when the person searches for them. */
const selectable = computed(() => (filter.value.trim() ? matching.value : websites.value).filter(site => site.status !== 'blocked'))
const chosen = computed(() => new Set(selected.value))
const chosenCount = computed(() => selectable.value.filter(site => chosen.value.has(site.domain)).length)
const replacing = computed(() => preview.value?.sites.filter(site => site.status === 'existing' && chosen.value.has(site.domain)).length ?? 0)
/** The sites that need the person's attention come before the ones that worked. */
const results = computed<BrowserImportSiteResult[]>(() => {
  const order: BrowserImportOutcome[] = ['failed', 'blocked', 'kept', 'replaced', 'imported']
  return [...result.value?.sites ?? []].sort((a, b) => order.indexOf(a.outcome) - order.indexOf(b.outcome))
})
const importedDomains = computed(() => results.value
  .filter(site => site.outcome === 'imported' || site.outcome === 'replaced').map(site => site.domain))
const reloadableTabs = computed(() => props.state.tabs.filter(tab => {
  if (tab.mcpGroupId !== props.workspaceId || tab.sleeping || !URL.canParse(tab.url)) return false
  const host = new URL(tab.url).hostname
  return importedDomains.value.some(domain => host === domain || host.endsWith(`.${domain}`))
}))
function unwrap<T>(response: BrowserImportResponse<T>): T {
  if (!response.ok) throw new BrowserImportFailure(response.error, t(`browserImport.errors.${response.error}`))
  return response.value
}
/** The site's other hosts, a few of them, so a person sees what one choice covers. */
function otherHosts(site: BrowserImportSite): string {
  const others = site.hosts.filter(host => host !== site.domain)
  return others.slice(0, 2).join(', ') + (others.length > 2 ? ` +${others.length - 2}` : '')
}
/** When the source browser last used the site, in the words of the interface language, such as "yesterday". */
function lastUsedLabel(site: BrowserImportSite): string {
  if (site.lastUsed === null) return ''
  const midnight = (time: number): number => new Date(time).setHours(0, 0, 0, 0)
  const days = Math.max(0, Math.round((midnight(Date.now()) - midnight(site.lastUsed)) / 86_400_000))
  const format = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' })
  const label = days < 45 ? format.format(-days, 'day') : format.format(-Math.round(days / 30), 'month')
  return label.charAt(0).toLocaleUpperCase(locale.value) + label.slice(1)
}
/** What choosing the site means for the workspace, said in its own row. */
function siteNote(site: BrowserImportSite): string {
  if (site.status === 'blocked') return t('browserImport.blockedBadge')
  if (site.status === 'new') return ''
  return t(chosen.value.has(site.domain) ? 'browserImport.replaceBadge' : 'browserImport.existingBadge')
}
function outcomeLabel(outcome: BrowserImportOutcome): string {
  if (outcome === 'imported') return t('browserImport.outcomeImported')
  if (outcome === 'replaced') return t('browserImport.outcomeReplaced')
  if (outcome === 'kept') return t('browserImport.outcomeKept')
  return outcome === 'blocked' ? t('browserImport.blockedBadge') : t('browserImport.outcomeFailed')
}
async function run(kind: 'listing' | 'reading' | 'writing', action: () => Promise<void>): Promise<void> {
  if (working.value) return
  const current = generation
  error.value = ''; errorCode.value = undefined; working.value = kind
  if (kind === 'writing') emit('busy', true)
  try { await action() } catch (cause) {
    if (current !== generation) return
    error.value = friendlyUiError(cause, t('browserImport.error'))
    errorCode.value = cause instanceof BrowserImportFailure ? cause.code : undefined
  } finally {
    if (current === generation) {
      working.value = ''
      if (kind === 'writing') emit('busy', false)
    }
  }
}
async function list(): Promise<void> {
  await run('listing', async () => {
    const current = generation
    const next = unwrap(await props.browser.browserImport.list(props.workspaceId))
    if (current !== generation) return
    profiles.value = next; listed.value = true
  })
}
/**
 * The ID a new list gives the chosen profile, or none when it can't be told apart: Firefox profiles in different
 * folders can read the same, so only a single match is surely the chosen one.
 */
function chosenAgain(chosen: BrowserImportProfile | undefined, listed: BrowserImportProfile[]): string {
  const matches = listed.filter(p => p.browser === chosen?.browser && p.name === chosen?.name)
  return matches.length === 1 ? matches[0].id : ''
}
/** Reads the profile the person picked, once they allow it. Reading it again keeps the sites they had selected. */
async function read(source: string): Promise<void> {
  if (working.value) return
  const kept = source === profileId.value && !result.value ? new Set(selected.value) : new Set<string>()
  profileId.value = source; preview.value = null; result.value = null; selected.value = []; filter.value = ''; reloaded.value = false
  await run('reading', async () => {
    const current = generation
    let response = await props.browser.browserImport.preview(props.workspaceId, source)
    // Hronaut forgets the listed profiles after an import, five minutes after listing them, or when the workspace
    // changes, so it then lists them again and goes on with the same profile, which the new list names by a new ID.
    if (!response.ok && response.error === 'expired') {
      // A preview that ends after closing the panel answers expired too, and must not list them again.
      if (current !== generation) return
      const picked = profile.value
      const next = unwrap(await props.browser.browserImport.list(props.workspaceId))
      if (current !== generation) return
      profiles.value = next; profileId.value = chosenAgain(picked, next)
      if (!profileId.value) throw new Error(t('browserImport.errors.expired'))
      response = await props.browser.browserImport.preview(props.workspaceId, profileId.value)
    }
    if (current !== generation) return
    selected.value = [...kept]
    preview.value = unwrap(response)
    // The person did not allow the read, so no browser is chosen.
    if (!preview.value) { profileId.value = ''; selected.value = []; return }
    selected.value = preview.value.sites.filter(site => site.status !== 'blocked' && kept.has(site.domain)).map(site => site.domain)
    await nextTick()
    panel.value?.querySelector<HTMLElement>('#browser-import-filter')?.focus()
  })
}
function selectShown(checked: boolean): void {
  const shown = new Set(selectable.value.map(site => site.domain))
  selected.value = [...selected.value.filter(domain => !shown.has(domain)), ...(checked ? shown : [])]
}
function selectSite(domain: string, checked: boolean): void {
  selected.value = [...selected.value.filter(other => other !== domain), ...(checked ? [domain] : [])]
}
async function commit(): Promise<void> {
  if (working.value || !preview.value || !selected.value.length) return
  const id = preview.value.id; const domains = [...selected.value]
  await run('writing', async () => {
    try { result.value = unwrap(await props.browser.browserImport.commit(id, domains)) }
    // Hronaut accepts a preview once, also when the answer is lost, so another try reads the browser again.
    finally { preview.value = null }
    await props.syncState(props.browser.getState())
  })
  await nextTick()
  panel.value?.querySelector<HTMLElement>('.browser-import-footer .ui-button--primary')?.focus()
}
async function restore(): Promise<void> {
  await run('writing', async () => { await props.syncState(props.browser.restoreSavedTabGroup(props.workspaceId)) })
}
async function reloadTabs(): Promise<void> {
  const tabs = reloadableTabs.value.map(tab => tab.id)
  await run('writing', async () => {
    for (const id of tabs) await props.syncState(props.browser.reload(id))
    reloaded.value = true
  })
}
function retry(): void { void (profileId.value ? read(profileId.value) : list()) }
onMounted(() => { void list() })
onBeforeUnmount(() => { generation++; void props.browser.browserImport.cancel().catch(() => {}); emit('busy', false) })
</script>

<template>
  <section
    ref="panel" class="browser-import-panel" data-testid="browser-import-panel"
    :class="{ 'has-sources': profiles.length }" :aria-busy="Boolean(working)"
  >
    <nav v-if="profiles.length" class="browser-import-sources" :aria-label="t('browserImport.from')">
      <!-- Not disabled while working, so the pressed one keeps the keyboard focus. -->
      <UiButton
        v-for="option in profiles" :key="option.id" appearance="application" :aria-current="option.id === profileId || undefined"
        :aria-disabled="Boolean(working)" @click="read(option.id)"
      >
        <span class="browser-import-tile" aria-hidden="true">{{ option.browser.replace(/^(Google|Microsoft) /, '').charAt(0) }}</span>
        <span class="browser-import-name"><strong>{{ option.browser }}</strong> <small>{{ option.name }}</small></span>
      </UiButton>
    </nav>

    <div class="browser-import-main">
      <div v-if="error" class="browser-import-message">
        <UiNotice tone="danger" role="alert">{{ error }}</UiNotice>
        <BrowserImportKeyFix v-if="errorCode" :code="errorCode" :copy-text="browser.copyText" />
        <UiButton v-if="!result && (profileId || !profiles.length)" @click="retry">{{ t('common.tryAgain') }}</UiButton>
      </div>

      <template v-if="result">
        <div class="browser-import-toolbar">
          <h3 role="status">{{ t(importedDomains.length ? 'browserImport.resultTitle' : 'browserImport.resultNone') }}</h3>
        </div>
        <div class="browser-import-sites">
          <UiNotice v-if="result.recoveryRequired" tone="danger" role="alert">{{ t('browserImport.recovery') }}</UiNotice>
          <ul class="browser-import-results">
            <li v-for="site in results" :key="site.domain" :data-outcome="site.outcome">
              <IconCheck v-if="site.outcome === 'imported' || site.outcome === 'replaced'" aria-hidden="true" />
              <IconKept v-else-if="site.outcome === 'kept'" aria-hidden="true" />
              <IconBlock v-else-if="site.outcome === 'blocked'" aria-hidden="true" />
              <IconError v-else aria-hidden="true" />
              <strong>{{ site.domain }}</strong>
              <span>{{ outcomeLabel(site.outcome) }}</span>
            </li>
          </ul>
          <p v-if="importedDomains.length">{{ t('browserImport.deviceBound') }}</p>
        </div>
      </template>

      <template v-else-if="preview?.sites.length">
        <div class="browser-import-toolbar">
          <UiCheckbox
            :label="t(filter.trim() ? 'browserImport.matching' : 'browserImport.all')"
            :checked="chosenCount > 0 && chosenCount === selectable.length"
            :indeterminate="chosenCount > 0 && chosenCount < selectable.length"
            :disabled="Boolean(working) || !selectable.length" @update:model-value="selectShown"
          />
          <UiInput
            id="browser-import-filter" v-model="filter" type="search" :disabled="Boolean(working)"
            :placeholder="t('browserImport.filter')" :aria-label="t('browserImport.filter')"
          />
        </div>
        <div class="browser-import-sites">
          <p v-if="!matching.length">{{ t('browserImport.noMatches') }}</p>
          <component
            :is="group.tracker ? 'details' : 'div'" v-for="group in [{ tracker: false, sites: websites }, { tracker: true, sites: trackers }]"
            v-show="group.sites.length" :key="String(group.tracker)" :open="group.tracker && filter.trim() ? true : undefined"
          >
            <summary v-if="group.tracker">{{ t('browserImport.trackers') }} · {{ group.sites.length }}</summary>
            <ul>
              <li v-for="site in group.sites" :key="site.domain">
                <label :class="{ 'is-blocked': site.status === 'blocked' }">
                  <UiCheckbox
                    bare :value="site.domain" :checked="chosen.has(site.domain)" :disabled="Boolean(working) || site.status === 'blocked'"
                    @update:model-value="selectSite(site.domain, $event)"
                  />
                  <span class="browser-import-name">
                    <strong>{{ site.domain }}</strong>
                    <small v-if="otherHosts(site)">{{ otherHosts(site) }}</small>
                  </span>
                  <span class="browser-import-facts">
                    <span v-if="lastUsedLabel(site)">{{ lastUsedLabel(site) }}</span>
                    <span v-if="siteNote(site)" :class="{ 'is-replacing': chosen.has(site.domain) }">{{ siteNote(site) }}</span>
                  </span>
                </label>
              </li>
            </ul>
          </component>
          <p>{{ t('browserImport.deviceBound') }}</p>
          <p v-if="preview.skipped">{{ t('browserImport.skipped', { count: preview.skipped }) }}</p>
        </div>
      </template>

      <div v-else-if="working" class="browser-import-message" role="status">
        <UiSpinner aria-hidden="true" />
        <p>{{ profile ? t('browserImport.reading', { browser: profile.browser }) : t('browserImport.working') }}</p>
      </div>
      <template v-else-if="!error">
        <UiEmptyState v-if="preview" :title="t('browserImport.noSites')" />
        <UiEmptyState
          v-else-if="profiles.length" :title="t('browserImport.choose')"
          :description="`${t('browserImport.description')} ${t('browserImport.agents')}`"
        />
        <UiEmptyState v-else-if="listed" :title="t('browserImport.noProfiles')" :description="t('browserImport.noProfilesHelp')" />
      </template>
    </div>

    <footer v-if="result || preview?.sites.length" class="browser-import-footer">
      <template v-if="result">
        <span>{{ t('browserImport.paused') }}</span>
        <UiButton v-if="archived && !result.recoveryRequired" variant="primary" :busy="Boolean(working)" @click="restore">
          {{ t('browserImport.restore') }}
        </UiButton>
        <UiButton v-else-if="reloadableTabs.length && !reloaded" variant="primary" :busy="Boolean(working)" @click="reloadTabs">
          {{ t('browserImport.reload', { count: reloadableTabs.length }, reloadableTabs.length) }}
        </UiButton>
        <UiButton v-else variant="primary" :disabled="Boolean(working)" @click="emit('close')">{{ t('common.close') }}</UiButton>
      </template>
      <template v-else-if="preview">
        <span>
          <span role="status">
            {{ t('browserImport.selected', { selected: selected.length, total: preview.sites.length }) }}<template v-if="replacing">
              · <b>{{ t('browserImport.replacing', { count: replacing }, replacing) }}</b></template>
          </span>
          <small>{{ t('browserImport.agents') }}</small>
        </span>
        <UiButton variant="primary" :busy="working === 'writing'" :disabled="!selected.length" @click="commit">{{ t('browserImport.import') }}</UiButton>
      </template>
    </footer>
  </section>
</template>

<style scoped>
.browser-import-panel {
  /* One height for every state, so choosing a browser does not move what the person is about to press. */
  display: grid; flex: 0 1 520px; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); min-height: 0; overflow: hidden;
  font-size: var(--type-body-size); line-height: 1.5;
}
.browser-import-panel.has-sources { grid-template-columns: 220px minmax(0, 1fr); }
.browser-import-panel :is(p, ul) { margin: 0; padding: 0; list-style: none; }
.browser-import-panel small { display: block; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-panel strong { font-weight: var(--weight-medium); }
.browser-import-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }

.browser-import-sources { display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow: auto; padding: 4px 12px 16px 16px; }
.browser-import-sources .ui-button {
  display: flex; flex: none; align-items: center; gap: 10px; padding: 8px; border: 0; border-radius: var(--corner-2);
  background: none; color: var(--text); font: inherit; text-align: start; cursor: pointer;
}
.browser-import-sources .ui-button:hover { background: var(--hover); }
.browser-import-sources .ui-button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.browser-import-sources .ui-button[aria-current] { background: var(--accent-soft); }
.browser-import-sources .ui-button[aria-disabled=true] { cursor: default; }
.browser-import-tile {
  display: grid; flex: none; width: 28px; height: 28px; place-items: center; border-radius: var(--corner-1);
  background: var(--surface); font-weight: var(--weight-strong);
}

.browser-import-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: auto; }
.browser-import-main > .ui-empty-state { margin: auto; }
.browser-import-message { display: flex; flex-direction: column; align-items: center; gap: 16px; margin: auto; padding: 24px; }
.browser-import-message > .ui-notice { width: 100%; }
.browser-import-toolbar {
  display: flex; flex: none; align-items: center; justify-content: space-between; gap: 16px;
  min-height: 44px; margin: 0 24px 0 12px; padding-bottom: 10px; border-bottom: 1px solid var(--border-soft);
}
.browser-import-toolbar h3 { margin: 0; font-size: var(--type-title-size); font-weight: var(--weight-strong); }
.browser-import-toolbar .ui-control { flex: 0 1 240px; min-width: 0; padding-block: 6px; }

/* The scrollbar's place is part of the right padding, so the rows end where the filter does. */
.browser-import-sites { flex: 1; min-height: 0; overflow: auto; padding: 0 9px 0 12px; scrollbar-gutter: stable; }
.browser-import-sites input { margin: 0; }
.browser-import-sites li { border-bottom: 1px solid var(--border-soft); }
.browser-import-sites label { display: flex; align-items: center; gap: 12px; min-height: 28px; padding: 9px 0; cursor: pointer; }
.browser-import-sites label:hover strong { color: var(--accent-text); }
.browser-import-sites label.is-blocked { color: var(--text-muted); cursor: default; }
.browser-import-sites label.is-blocked:hover strong { color: inherit; }
.browser-import-facts { display: grid; flex: none; max-width: 45%; color: var(--text-muted); font-size: var(--type-small-size); text-align: end; }
.browser-import-facts .is-replacing { color: var(--text); font-weight: var(--weight-medium); }
.browser-import-sites summary { padding: 12px 0; color: var(--text-muted); cursor: pointer; }
.browser-import-sites > p { padding: 12px 0 0; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-sites > p:last-child { padding-bottom: 16px; }
.browser-import-sites > .ui-notice { margin-top: 12px; }

.browser-import-results li { display: flex; align-items: center; gap: 12px; padding: 11px 0; }
.browser-import-results svg { flex: none; width: 18px; height: 18px; color: var(--text-muted); }
.browser-import-results li:is([data-outcome=imported], [data-outcome=replaced]) svg { color: var(--success); }
.browser-import-results li[data-outcome=failed] svg { color: var(--danger); }
.browser-import-results strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.browser-import-results span { color: var(--text-muted); font-size: var(--type-small-size); text-align: end; }

.browser-import-footer {
  display: flex; grid-column: 1 / -1; align-items: center; justify-content: space-between; gap: 16px;
  padding: 14px 24px; border-top: 1px solid var(--border-soft);
}
.browser-import-footer > span { min-width: 0; }
.browser-import-footer b { font-weight: var(--weight-strong); }
.browser-import-footer .ui-button { flex: none; }

/* A narrow dialog has no room for a side column: the browsers become a row above the sites. */
@media (max-width: 640px) {
  .browser-import-panel.has-sources { grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); }
  .browser-import-sources { flex-direction: row; padding: 0 16px 8px; }
  .browser-import-sources .ui-button { max-width: 200px; }
  .browser-import-toolbar { margin-inline: 24px; }
  .browser-import-sites { padding-inline: 24px 9px; }
}
/* In a short window the list of sites needs the height more than the explanation. */
@media (max-height: 640px) {
  .browser-import-footer { padding-block: 10px; }
  .browser-import-sources .ui-button { padding-block: 4px; }
  .browser-import-footer small { display: none; }
}
</style>
