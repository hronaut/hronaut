<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationPolicy,
  SupportedLocale
} from '../../../../shared/types.js'
import { formatDateTime } from '../../../../shared/format.js'
import UiButton from '../../ui/UiButton.vue'
import UiSegmentedControl from '../../ui/UiSegmentedControl.vue'
import UiSwitch from '../../ui/UiSwitch.vue'
import WorkspaceWebsiteList from './WorkspaceWebsiteList.vue'
import { websiteLabel } from './website-rules.js'

/** Which websites a workspace opens: any, or the ones on its list, and what their pages may request besides. */
const props = defineProps<{
  mode: BrowserWorkspaceNavigationPolicy['mode']
  websites: string[]
  /** Whether pages may only request from listed websites, and the ones they may request from besides `websites`. */
  requestsBlocked: boolean
  requestWebsites: string[]
  disabled: boolean
  /** Visits and requests the list stopped; none for a workspace that is not created yet. */
  blocked: BrowserWorkspaceNavigationAuditEntry[]
  blockedFailed: boolean
}>()
const emit = defineEmits<{
  any: []
  limit: []
  add: [text: string]
  remove: [website: string]
  blockRequests: [blocked: boolean]
  addRequest: [text: string]
  removeRequest: [website: string]
}>()
const { t, locale } = useI18n({ useScope: 'global' })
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

/** A blocked request can be allowed from here, unless its website is listed since. */
function canAllow(entry: BrowserWorkspaceNavigationAuditEntry): boolean {
  return entry.source === 'request' && props.requestsBlocked && !props.requestWebsites.includes(entry.targetOrigin)
    && !props.websites.includes(entry.targetOrigin)
}

function reasonLabel(reason: BrowserWorkspaceNavigationAuditEntry['reason']): string {
  if (reason === 'credentials') return t('workspaceNavigationAudit.reasonCredentials')
  if (reason === 'malformed') return t('workspaceNavigationAudit.reasonMalformed')
  if (reason === 'unsupported-scheme') return t('workspaceNavigationAudit.reasonUnsupportedScheme')
  return t('workspaceNavigationAudit.reasonNoMatch')
}

function sourceLabel(source: BrowserWorkspaceNavigationAuditEntry['source']): string {
  if (source === 'direct') return t('workspaceNavigationAudit.sourceDirect')
  if (source === 'page') return t('workspaceNavigationAudit.sourcePage')
  if (source === 'redirect') return t('workspaceNavigationAudit.sourceRedirect')
  if (source === 'popup') return t('workspaceNavigationAudit.sourcePopup')
  if (source === 'history') return t('workspaceNavigationAudit.sourceHistory')
  if (source === 'policy-change') return t('workspaceNavigationAudit.sourcePolicyChange')
  if (source === 'request') return t('workspaceNavigationAudit.sourceRequest')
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
    <WorkspaceWebsiteList
      v-if="limited" :websites="websites" :disabled="disabled" field-id="workspace-add-website"
      :add-label="t('workspaceEditor.addWebsite')" :last-stays="t('workspaceEditor.lastWebsite')"
      @add="emit('add', $event)" @remove="emit('remove', $event)"
    />
    <template v-if="limited && websites.length">
      <UiSwitch
        class="workspace-websites__requests" :model-value="requestsBlocked" :label="t('workspaceEditor.blockRequests')"
        :description="t(requestsBlocked ? 'workspaceEditor.blockRequestsOnHelp' : 'workspaceEditor.blockRequestsHelp')" :disabled="disabled"
        @update:model-value="emit('blockRequests', $event)"
      />
      <WorkspaceWebsiteList
        v-if="requestsBlocked" :websites="requestWebsites" :disabled="disabled" field-id="workspace-add-request-website"
        :add-label="t('workspaceEditor.allowRequestsTo')" @add="emit('addRequest', $event)" @remove="emit('removeRequest', $event)"
      />
    </template>
    <p v-if="blockedFailed" class="workspace-websites__failed">{{ t('workspaceEditor.auditError') }}</p>
    <details v-else-if="blocked.length" class="workspace-navigation-audit">
      <summary>{{ t('workspaceEditor.blockedAttempts', { count: blocked.length }) }}</summary>
      <ol>
        <li v-for="entry in blocked" :key="entry.id">
          <strong>{{ entry.targetOrigin }}</strong>
          <span>{{ formatDateTime(locale as SupportedLocale, entry.timestamp) }} · {{ reasonLabel(entry.reason) }} · {{ sourceLabel(entry.source) }}</span>
          <UiButton
            v-if="canAllow(entry)" :disabled="disabled" :aria-label="t('workspaceEditor.allowRequestsToWebsite', { website: websiteLabel(entry.targetOrigin) })"
            @click="emit('addRequest', entry.targetOrigin)"
          >{{ t('workspaceEditor.allowRequests') }}</UiButton>
        </li>
      </ol>
    </details>
  </section>
</template>
