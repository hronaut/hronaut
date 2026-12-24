<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BrowserState, HronautApi } from '../../../shared/types.js'
import type {
  BrowserImportErrorCode, BrowserImportExistingChoice, BrowserImportOutcome, BrowserImportPreview, BrowserImportProfile,
  BrowserImportResponse, BrowserImportResult, BrowserImportSite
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

/** How to fix a browser key error: install the missing tool with one of these commands, or unlock the keyring or wallet. */
type KeyFix = { kind: 'install'; tool: string; commands: readonly { system: string; command: string }[] } | { kind: 'unlock' }
// Package names and commands read the same in every language, so they live here and not in the locales.
const KEY_FIXES: Partial<Record<BrowserImportErrorCode, KeyFix>> = {
  secretToolMissing: { kind: 'install', tool: 'secret-tool', commands: [
    { system: 'Ubuntu, Debian', command: 'sudo apt install libsecret-tools' },
    { system: 'Fedora', command: 'sudo dnf install libsecret' },
    { system: 'Arch', command: 'sudo pacman -S libsecret' }
  ] },
  kwalletQueryMissing: { kind: 'install', tool: 'kwallet-query', commands: [
    { system: 'Ubuntu 25.04+, Debian 13+', command: 'sudo apt install kwallet6' },
    { system: 'Ubuntu 24.04, Debian 12', command: 'sudo apt install libkf5wallet-bin' },
    { system: 'Fedora', command: 'sudo dnf install kf6-kwallet' },
    { system: 'Arch', command: 'sudo pacman -S kwallet' }
  ] },
  keyUnavailable: { kind: 'unlock' }
}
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
const emit = defineEmits<{ busy: [boolean]; close: [] }>()
const { t, locale } = useI18n()
const profiles = ref<BrowserImportProfile[]>([])
const profileId = ref('')
const preview = ref<BrowserImportPreview | null>(null)
const result = ref<BrowserImportResult | null>(null)
const selected = ref<string[]>([])
const existing = ref<BrowserImportExistingChoice>('replace')
const filter = ref('')
const listed = ref(false)
const busy = ref(false)
const writing = ref(false)
const previewConsumed = ref(false)
const error = ref('')
const errorCode = ref<BrowserImportErrorCode>()
const copied = ref('')
const copyFailed = ref(false)
let generation = 0
let copyRequest = 0
const workspace = computed(() => [...props.state.mcpTabGroups, ...props.state.savedTabGroups].find(g => g.id === props.workspaceId))
const archived = computed(() => props.state.savedTabGroups.some(g => g.id === props.workspaceId))
const step = computed(() => result.value ? 2 : preview.value ? 1 : 0)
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
const conflicts = computed(() => preview.value?.sites.some(site => site.status === 'existing' && chosen.value.has(site.domain)) ?? false)
const importedDomains = computed(() => result.value?.sites
  .filter(site => site.outcome === 'imported' || site.outcome === 'replaced').map(site => site.domain) ?? [])
const reloadableTabs = computed(() => props.state.tabs.filter(tab => {
  if (tab.mcpGroupId !== props.workspaceId || tab.sleeping || !URL.canParse(tab.url)) return false
  const host = new URL(tab.url).hostname
  return importedDomains.value.some(domain => host === domain || host.endsWith(`.${domain}`))
}))
const reloaded = ref(false)
const keyFix = computed(() => errorCode.value && KEY_FIXES[errorCode.value])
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
function siteDetails(site: BrowserImportSite): string {
  return [lastUsedLabel(site), otherHosts(site)].filter(Boolean).join(' · ')
}
function outcomeLabel(outcome: BrowserImportOutcome): string {
  if (outcome === 'imported') return t('browserImport.outcomeImported')
  if (outcome === 'replaced') return t('browserImport.outcomeReplaced')
  if (outcome === 'kept') return t('browserImport.outcomeKept')
  return outcome === 'blocked' ? t('browserImport.blockedBadge') : t('browserImport.outcomeFailed')
}
function setBusy(value: boolean): void { busy.value = value; emit('busy', value) }
async function run(action: () => Promise<void>): Promise<void> {
  if (busy.value) return
  error.value = ''; errorCode.value = undefined; copied.value = ''; copyFailed.value = false; copyRequest++; setBusy(true)
  const current = generation
  try { await action() } catch (cause) {
    if (current !== generation) return
    error.value = friendlyUiError(cause, t('browserImport.error'))
    errorCode.value = cause instanceof BrowserImportFailure ? cause.code : undefined
  }
  finally { if (current === generation) setBusy(false) }
}
/**
 * The ID a new list gives the chosen profile, or none when it can't be told apart: Firefox profiles in different
 * folders can read the same, so only a single match is surely the chosen one.
 */
function chosenAgain(chosen: BrowserImportProfile | undefined, listed: BrowserImportProfile[]): string {
  const matches = listed.filter(p => p.browser === chosen?.browser && p.name === chosen?.name)
  return matches.length === 1 ? matches[0].id : ''
}
async function start(): Promise<void> {
  const current = ++generation
  // Back lists the profiles again under new IDs, so the chosen one is found again by browser and name, and Continue
  // reads the profile the person picked. When it can't be found, nothing is chosen for them.
  const chosen = profiles.value.find(p => p.id === profileId.value)
  preview.value = null; previewConsumed.value = false; result.value = null; selected.value = []; filter.value = ''
  existing.value = 'replace'; reloaded.value = false; listed.value = false; profileId.value = ''; profiles.value = []
  await run(async () => {
    const next = unwrap(await props.browser.browserImport.list(props.workspaceId))
    if (current !== generation) return
    profiles.value = next; profileId.value = chosen ? chosenAgain(chosen, next) : next[0]?.id ?? ''; listed.value = true
  })
}
async function read(): Promise<void> {
  const current = generation
  let source = profileId.value
  await run(async () => {
    let response = await props.browser.browserImport.preview(props.workspaceId, source)
    // Hronaut forgets the listed profiles five minutes after listing them, or when the workspace changes, so Continue
    // then lists them again and goes on with the same profile, which the new list names by a new ID.
    if (!response.ok && response.error === 'expired') {
      // A preview that ends after Cancel or closing the panel answers expired too, and must not list them again.
      if (current !== generation || profileId.value !== source) return
      const chosen = profiles.value.find(p => p.id === source)
      const listed = unwrap(await props.browser.browserImport.list(props.workspaceId))
      if (current !== generation || profileId.value !== source) return
      profiles.value = listed; profileId.value = chosenAgain(chosen, listed)
      if (!profileId.value) throw new Error(t('browserImport.errors.expired'))
      source = profileId.value
      response = await props.browser.browserImport.preview(props.workspaceId, source)
    }
    const next = unwrap(response)
    if (current !== generation || profileId.value !== source) return
    preview.value = next; previewConsumed.value = false; selected.value = []
  })
}
async function copyCommand(command: string): Promise<void> {
  const request = ++copyRequest
  copied.value = ''; copyFailed.value = false
  try {
    await props.browser.copyText(command)
    if (request === copyRequest) copied.value = command
  } catch { if (request === copyRequest) copyFailed.value = true }
}
function selectShown(checked: boolean): void {
  const shown = new Set(selectable.value.map(site => site.domain))
  selected.value = [...selected.value.filter(domain => !shown.has(domain)), ...(checked ? shown : [])]
}
function selectSite(domain: string, checked: boolean): void {
  selected.value = [...selected.value.filter(other => other !== domain), ...(checked ? [domain] : [])]
}
async function commit(): Promise<void> {
  if (busy.value || previewConsumed.value || !preview.value || !selected.value.length) return
  const id = preview.value.id; const domains = [...selected.value]
  writing.value = true
  await run(async () => {
    // Treat dispatched previews as consumed, including ambiguous transport failures.
    // Keep Back available, but require a fresh preview before another write.
    previewConsumed.value = true
    result.value = unwrap(await props.browser.browserImport.commit(id, domains, existing.value))
    preview.value = null
    await props.syncState(props.browser.getState())
  })
  writing.value = false
}
async function restore(): Promise<void> {
  await run(async () => { await props.syncState(props.browser.restoreSavedTabGroup(props.workspaceId)) })
}
async function reloadTabs(): Promise<void> {
  const tabs = reloadableTabs.value.map(tab => tab.id)
  await run(async () => {
    for (const id of tabs) await props.syncState(props.browser.reload(id))
    reloaded.value = true
  })
}
function cancel(): void {
  if (writing.value) return
  generation++; setBusy(false)
  void props.browser.browserImport.cancel().catch(() => {})
  emit('close')
}
onMounted(() => { void start() })
onBeforeUnmount(() => { generation++; void props.browser.browserImport.cancel().catch(() => {}); emit('busy', false) })
</script>

<template>
  <section class="browser-import-panel" data-testid="browser-import-panel" :aria-busy="busy">
    <div class="browser-import-intro">
      <h3>{{ t('browserImport.title', { name: workspace?.name ?? '' }) }}</h3>
      <ol class="browser-import-steps">
        <li
          v-for="(name, index) in [t('browserImport.stepBrowser'), t('browserImport.stepSites'), t('browserImport.stepResult')]"
          :key="index" :class="{ 'is-done': index < step }" :aria-current="index === step ? 'step' : undefined"
        ><span aria-hidden="true">{{ index + 1 }}</span><b>{{ name }}</b></li>
      </ol>
    </div>

    <div class="browser-import-body">
      <template v-if="result">
        <h4 role="status">{{ t(importedDomains.length ? 'browserImport.resultTitle' : 'browserImport.resultNone') }}</h4>
        <UiNotice v-if="result.recoveryRequired" tone="danger" role="alert">{{ t('browserImport.recovery') }}</UiNotice>
        <ul class="browser-import-list browser-import-results">
          <li v-for="site in result.sites" :key="site.domain" :data-outcome="site.outcome">
            <IconCheck v-if="site.outcome === 'imported' || site.outcome === 'replaced'" aria-hidden="true" />
            <IconKept v-else-if="site.outcome === 'kept'" aria-hidden="true" />
            <IconBlock v-else-if="site.outcome === 'blocked'" aria-hidden="true" />
            <IconError v-else aria-hidden="true" />
            <strong>{{ site.domain }}</strong>
            <span>{{ outcomeLabel(site.outcome) }}</span>
          </li>
        </ul>
        <p class="browser-import-help">{{ t('browserImport.paused') }}</p>
      </template>

      <template v-else-if="preview">
        <div class="browser-import-source">
          <h4>{{ t('browserImport.choose') }}</h4>
          <span>{{ profile?.browser }} · {{ profile?.name }}</span>
        </div>
        <UiEmptyState v-if="!preview.sites.length" :title="t('browserImport.noSites')" />
        <template v-else>
          <UiInput
            id="browser-import-filter" v-model="filter" type="search" :disabled="busy"
            :placeholder="t('browserImport.filter')" :aria-label="t('browserImport.filter')"
          />
          <div class="browser-import-toolbar">
            <UiCheckbox
              :label="t(filter.trim() ? 'browserImport.matching' : 'browserImport.all')"
              :checked="chosenCount > 0 && chosenCount === selectable.length"
              :indeterminate="chosenCount > 0 && chosenCount < selectable.length"
              :disabled="busy || !selectable.length" @update:model-value="selectShown"
            />
            <span role="status">{{ t('browserImport.selected', { selected: selected.length, total: preview.sites.length }) }}</span>
          </div>
          <div class="browser-import-sites">
            <p v-if="!matching.length" class="browser-import-help">{{ t('browserImport.noMatches') }}</p>
            <component
              :is="group.tracker ? 'details' : 'div'" v-for="group in [{ tracker: false, sites: websites }, { tracker: true, sites: trackers }]"
              v-show="group.sites.length" :key="String(group.tracker)" :open="group.tracker && filter.trim() ? true : undefined"
            >
              <summary v-if="group.tracker">{{ t('browserImport.trackers') }} · {{ group.sites.length }}</summary>
              <ul class="browser-import-list">
                <li v-for="site in group.sites" :key="site.domain">
                  <label :class="{ 'is-blocked': site.status === 'blocked' }">
                    <UiCheckbox
                      bare :value="site.domain" :checked="chosen.has(site.domain)" :disabled="busy || site.status === 'blocked'"
                      @update:model-value="selectSite(site.domain, $event)"
                    />
                    <span class="browser-import-site">
                      <strong>{{ site.domain }}</strong>
                      <small v-if="siteDetails(site)">{{ siteDetails(site) }}</small>
                    </span>
                    <span v-if="site.status !== 'new'" class="browser-import-badge">
                      {{ t(site.status === 'existing' ? 'browserImport.existingBadge' : 'browserImport.blockedBadge') }}
                    </span>
                  </label>
                </li>
              </ul>
            </component>
          </div>
          <p class="browser-import-help">{{ t('browserImport.deviceBound') }}</p>
        </template>
        <p v-if="preview.skipped" class="browser-import-help">{{ t('browserImport.skipped', { count: preview.skipped }) }}</p>
      </template>

      <template v-else>
        <p>{{ t('browserImport.description') }}</p>
        <fieldset v-if="profiles.length" class="browser-import-profiles" :disabled="busy">
          <legend>{{ t('browserImport.from') }}</legend>
          <label v-for="option in profiles" :key="option.id">
            <input v-model="profileId" type="radio" name="browser-import-profile" :value="option.id" />
            <span class="browser-import-tile" aria-hidden="true">{{ option.browser.replace(/^(Google|Microsoft) /, '').charAt(0) }}</span>
            <span class="browser-import-site"><strong>{{ option.browser }}</strong><small>{{ option.name }}</small></span>
          </label>
        </fieldset>
        <UiEmptyState v-else-if="listed && !busy" :title="t('browserImport.noProfiles')" :description="t('browserImport.noProfilesHelp')" />
        <p class="browser-import-help">{{ t('browserImport.agents') }}</p>
      </template>

      <UiNotice v-if="error" tone="danger" role="alert">{{ error }}</UiNotice>
      <section v-if="error && keyFix" class="browser-import-fix" aria-labelledby="browser-import-fix-title" data-testid="browser-import-fix">
        <h4 id="browser-import-fix-title">{{ t('browserImport.fix.title') }}</h4>
        <ol>
          <li v-if="keyFix.kind === 'unlock'">{{ t('browserImport.fix.unlock') }}</li>
          <li v-else>
            {{ t('browserImport.fix.install', { tool: keyFix.tool }) }}
            <ul class="browser-import-commands">
              <li v-for="(row, index) in keyFix.commands" :key="row.command">
                <span>{{ row.system }}</span>
                <code :id="`browser-import-command-${index}`">{{ row.command }}</code>
                <UiButton size="small" :aria-describedby="`browser-import-command-${index}`" @click="copyCommand(row.command)">{{ t(copied === row.command ? 'browserImport.fix.copied' : 'browserImport.fix.copy') }}</UiButton>
              </li>
            </ul>
          </li>
          <li>{{ t('browserImport.fix.retry', { button: t('browserImport.continue') }) }}</li>
        </ol>
        <p v-if="copyFailed" role="alert">{{ t('browserImport.fix.copyFailed') }}</p>
      </section>
    </div>

    <!-- Outside the scrolling part, so the person sees that a sign-in is replaced before importing. -->
    <fieldset v-if="preview && !result && conflicts" class="browser-import-existing" :disabled="busy">
      <legend>{{ t('browserImport.existingTitle', { name: workspace?.name ?? '' }) }}</legend>
      <label>
        <input v-model="existing" type="radio" name="browser-import-existing" value="replace" />{{ t('browserImport.replace') }}
      </label>
      <label>
        <input v-model="existing" type="radio" name="browser-import-existing" value="keep" />{{ t('browserImport.keep') }}
      </label>
      <p v-if="existing === 'replace'" class="browser-import-help">{{ t('browserImport.replaceHelp') }}</p>
    </fieldset>

    <div class="browser-import-footer">
      <template v-if="result">
        <span class="browser-import-spacer" />
        <UiButton v-if="archived && !result.recoveryRequired" :disabled="busy" @click="restore">{{ t('browserImport.restore') }}</UiButton>
        <UiButton v-else-if="reloadableTabs.length && !reloaded" :busy="busy" @click="reloadTabs">
          {{ t('browserImport.reload', { count: reloadableTabs.length }, reloadableTabs.length) }}
        </UiButton>
        <UiButton variant="primary" :disabled="writing" @click="cancel">{{ t('common.close') }}</UiButton>
      </template>
      <template v-else>
        <UiButton v-if="preview" :disabled="busy" @click="start">{{ t('browserImport.back') }}</UiButton>
        <span class="browser-import-spacer" role="status"><UiSpinner v-if="busy" size="small" aria-hidden="true" />{{ busy ? t('browserImport.working') : '' }}</span>
        <UiButton :disabled="writing" @click="cancel">{{ t('browserImport.cancel') }}</UiButton>
        <UiButton v-if="preview" variant="primary" :disabled="busy || previewConsumed || !selected.length || !workspace" @click="commit">
          {{ t('browserImport.commit', { name: workspace?.name ?? '' }) }}
        </UiButton>
        <UiButton v-else variant="primary" :disabled="busy || !profileId" @click="read">{{ t('browserImport.continue') }}</UiButton>
      </template>
    </div>
  </section>
</template>

<style scoped>
.browser-import-panel { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }
.browser-import-panel :is(h3, h4, p, ul, ol, fieldset) { margin: 0; line-height: 1.5; }
.browser-import-panel h3 { font-size: var(--type-title-size); font-weight: var(--weight-strong); overflow-wrap: anywhere; }
.browser-import-panel h4 { font-size: var(--type-body-size); font-weight: var(--weight-strong); }
.browser-import-panel small { display: block; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-panel fieldset { min-width: 0; padding: 0; border: 0; }
.browser-import-help { color: var(--text-muted); font-size: var(--type-small-size); }

.browser-import-intro {
  display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px;
  padding: 14px 18px; border-bottom: 1px solid var(--border-soft);
}
.browser-import-steps { display: flex; flex-wrap: wrap; gap: 6px 20px; padding: 0; list-style: none; }
.browser-import-steps li { display: flex; align-items: center; gap: 8px; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-steps li span {
  display: grid; width: 20px; height: 20px; place-items: center; border: 1px solid var(--border);
  border-radius: var(--corner-pill); font-size: var(--type-micro-size);
}
.browser-import-steps b { font-weight: inherit; }
.browser-import-steps li[aria-current] { color: var(--text); font-weight: var(--weight-strong); }
.browser-import-steps li[aria-current] span { border-color: var(--accent); background: var(--accent); color: var(--button-text); }
.browser-import-steps li.is-done span { border-color: var(--accent); color: var(--accent-text); }

.browser-import-body { display: flex; flex: 1; flex-direction: column; gap: 14px; min-height: 0; overflow: auto; padding: 18px; }
.browser-import-body > * { flex-shrink: 0; }
.browser-import-site { display: block; flex: 1; min-width: 0; overflow-wrap: anywhere; }
.browser-import-site strong { font-weight: var(--weight-medium); }

.browser-import-profiles { display: grid; gap: 8px; }
.browser-import-profiles legend { margin-bottom: 8px; padding: 0; font-weight: var(--weight-strong); }
.browser-import-profiles label {
  display: flex; align-items: center; gap: 12px; padding: 12px; border: 1px solid var(--border);
  border-radius: var(--corner-2); background: var(--surface); cursor: pointer;
}
.browser-import-profiles label:hover { background: var(--hover); }
.browser-import-profiles label:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); }
.browser-import-profiles label:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.browser-import-panel input[type=radio] { flex: none; margin: 0; accent-color: var(--accent); }
.browser-import-tile {
  display: grid; flex: none; width: 32px; height: 32px; place-items: center; border-radius: var(--corner-2);
  background: var(--surface-raised); font-weight: var(--weight-strong);
}

.browser-import-source { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.browser-import-source span { color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 0 10px; }
.browser-import-toolbar > span { color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-sites { height: clamp(240px, 34vh, 400px); overflow: auto; border: 1px solid var(--border-soft); border-radius: var(--corner-2); }
.browser-import-sites > p { padding: 14px; }
.browser-import-sites summary { padding: 12px 10px; color: var(--text-muted); font-size: var(--type-small-size); cursor: pointer; }
.browser-import-list { padding: 0; list-style: none; }
.browser-import-list li + li { border-top: 1px solid var(--border-soft); }
.browser-import-sites label { display: flex; align-items: center; gap: 12px; min-height: 28px; padding: 8px 10px; cursor: pointer; }
.browser-import-sites label:hover { background: var(--hover); }
.browser-import-sites label.is-blocked { color: var(--text-muted); cursor: default; }
.browser-import-badge {
  flex: none; max-width: 45%; padding: 2px 8px; border: 1px solid var(--border); border-radius: var(--corner-pill);
  color: var(--text-muted); font-size: var(--type-micro-size);
}
.browser-import-panel .browser-import-existing {
  display: flex; flex: none; flex-wrap: wrap; gap: 8px 24px; padding: 14px 18px; border-top: 1px solid var(--border-soft);
}
.browser-import-existing legend { float: left; width: 100%; padding: 0; font-weight: var(--weight-strong); }
.browser-import-existing label { display: flex; align-items: center; gap: 10px; cursor: pointer; }
.browser-import-existing p { width: 100%; }

/* In a short window the list of sites needs the height more than the steps and the explanation. */
@media (max-height: 640px) {
  .browser-import-intro { padding-block: 8px; }
  .browser-import-steps li:not([aria-current]) b,
  .browser-import-existing p { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .browser-import-body { padding-block: 12px; }
  .browser-import-panel .browser-import-existing { padding-block: 10px; }
}

.browser-import-results { border: 1px solid var(--border-soft); border-radius: var(--corner-2); }
.browser-import-results li { display: flex; align-items: center; gap: 10px; padding: 10px; }
.browser-import-results li svg { flex: none; width: 18px; height: 18px; color: var(--text-muted); }
.browser-import-results li:is([data-outcome=imported], [data-outcome=replaced]) svg { color: var(--success); }
.browser-import-results li[data-outcome=failed] svg { color: var(--danger); }
.browser-import-results strong { flex: 1; min-width: 0; font-weight: var(--weight-medium); overflow-wrap: anywhere; }
.browser-import-results span { color: var(--text-muted); font-size: var(--type-small-size); }

.browser-import-footer { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 18px; border-top: 1px solid var(--border-soft); }
.browser-import-spacer { display: flex; flex: 1; align-items: center; gap: 8px; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-fix { display: grid; gap: 8px; }
.browser-import-fix ol { display: grid; gap: 8px; margin: 0; padding-left: 20px; line-height: 1.5; }
.browser-import-commands { display: grid; gap: 6px; margin: 8px 0 0; padding: 0; list-style: none; }
.browser-import-commands li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 8px; padding: 8px; border-radius: var(--corner-1); background: var(--surface); }
.browser-import-commands span { grid-column: 1 / -1; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-commands code { font-family: var(--font-code); overflow-wrap: anywhere; user-select: text; }
</style>
