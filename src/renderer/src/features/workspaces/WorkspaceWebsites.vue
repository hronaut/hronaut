<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-rounded'
import type {
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationAuditSource,
  BrowserWorkspaceNavigationPolicy,
  SupportedLocale
} from '../../../../shared/types.js'
import { formatDateTime } from '../../../../shared/format.js'
import UiButton from '../../ui/UiButton.vue'
import UiInput from '../../ui/UiInput.vue'
import UiSegmentedControl from '../../ui/UiSegmentedControl.vue'
import { vTooltip } from '../../ui/tooltip.js'
import { websiteLabel } from './website-rules.js'

/** Which websites a workspace opens: any, or the ones on its list. */
const props = defineProps<{
  mode: BrowserWorkspaceNavigationPolicy['mode']
  websites: string[]
  disabled: boolean
  /** Visits the list stopped; none for a workspace that is not created yet. */
  blocked: BrowserWorkspaceNavigationAuditEntry[]
  blockedFailed: boolean
}>()
const emit = defineEmits<{ any: []; limit: []; add: [text: string]; remove: [website: string] }>()
const { t, locale } = useI18n({ useScope: 'global' })
const typed = ref('')
const list = ref<HTMLElement | null>(null)
const limited = computed(() => props.mode === 'restricted')
const help = computed(() => {
  if (!limited.value) return t('workspaceEditor.websitesAnyHelp')
  return t(props.websites.length ? 'workspaceEditor.websitesListedHelp' : 'workspaceEditor.websitesEmptyHelp')
})

function choose(value: string): void {
  if (value === props.mode) return
  if (value === 'restricted') emit('limit')
  else emit('any')
}

/** A pasted list has a website per line; the field would join its lines into one. */
function paste(event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(text.trim())) return
  event.preventDefault()
  emit('add', text)
}

function add(): void {
  if (!typed.value.trim()) return
  emit('add', typed.value)
  typed.value = ''
}

/** Removing a website removes its button too, so the focus moves on to the field beside the list. */
async function remove(website: string): Promise<void> {
  emit('remove', website)
  await nextTick()
  list.value?.querySelector<HTMLInputElement>('#workspace-add-website')?.focus()
}

function reasonLabel(reason: BrowserWorkspaceNavigationAuditEntry['reason']): string {
  if (reason === 'credentials') return t('workspaceNavigationAudit.reasonCredentials')
  if (reason === 'malformed') return t('workspaceNavigationAudit.reasonMalformed')
  if (reason === 'unsupported-scheme') return t('workspaceNavigationAudit.reasonUnsupportedScheme')
  return t('workspaceNavigationAudit.reasonNoMatch')
}

function sourceLabel(source: BrowserWorkspaceNavigationAuditSource): string {
  if (source === 'direct') return t('workspaceNavigationAudit.sourceDirect')
  if (source === 'page') return t('workspaceNavigationAudit.sourcePage')
  if (source === 'redirect') return t('workspaceNavigationAudit.sourceRedirect')
  if (source === 'popup') return t('workspaceNavigationAudit.sourcePopup')
  if (source === 'history') return t('workspaceNavigationAudit.sourceHistory')
  if (source === 'policy-change') return t('workspaceNavigationAudit.sourcePolicyChange')
  return t('workspaceNavigationAudit.sourceRestore')
}
</script>

<template>
  <section class="workspace-row workspace-websites" :aria-label="t('workspaceEditor.websites')">
    <div class="workspace-row__copy"><strong>{{ t('workspaceEditor.websites') }}</strong><small>{{ help }}</small></div>
    <UiSegmentedControl
      :model-value="mode" :label="t('workspaceEditor.websites')" :disabled="disabled"
      :options="[{ value: 'unrestricted', label: t('workspaceEditor.websitesAny') }, { value: 'restricted', label: t('workspaceEditor.websitesListed') }]"
      @update:model-value="choose"
    />
    <div v-if="limited" ref="list" class="workspace-websites__list">
      <span v-for="website in websites" :key="website" class="workspace-website">
        {{ websiteLabel(website) }}
        <UiButton
          appearance="application" :disabled="disabled || websites.length === 1"
          :aria-label="t('workspaceEditor.removeWebsite', { website: websiteLabel(website) })"
          v-tooltip="websites.length === 1 ? t('workspaceEditor.lastWebsite') : undefined" @click="remove(website)"
        ><IconClose aria-hidden="true" /></UiButton>
      </span>
      <UiInput
        id="workspace-add-website" v-model="typed" autocomplete="off" spellcheck="false" :disabled="disabled"
        :aria-label="t('workspaceEditor.addWebsite')" :placeholder="t('workspaceEditor.addWebsite')"
        v-tooltip="t('workspaceEditor.addWebsiteHelp')" @paste="paste" @keydown.enter.prevent="add" @change="add"
      />
    </div>
    <p v-if="blockedFailed" class="workspace-websites__failed">{{ t('workspaceEditor.auditError') }}</p>
    <details v-else-if="blocked.length" class="workspace-navigation-audit">
      <summary>{{ t('workspaceEditor.blockedAttempts', { count: blocked.length }) }}</summary>
      <ol>
        <li v-for="entry in blocked" :key="entry.id">
          <strong>{{ entry.targetOrigin }}</strong>
          <span>{{ formatDateTime(locale as SupportedLocale, entry.timestamp) }} · {{ reasonLabel(entry.reason) }} · {{ sourceLabel(entry.source) }}</span>
        </li>
      </ol>
    </details>
  </section>
</template>
