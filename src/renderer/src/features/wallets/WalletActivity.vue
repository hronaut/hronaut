<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDateTime } from '../../../../shared/format.js'
import type { SupportedLocale, WalletAuditSummary } from '../../../../shared/types.js'
import UiButton from '../../ui/UiButton.vue'
import type { WalletsController } from './useWalletsController.js'

const props = defineProps<{ controller: WalletsController }>()
const i18n = useI18n({ useScope: 'global' })
const { t, locale } = i18n
const SHOWN_EVENTS = 20

const recentEvents = computed(() => props.controller.audit.value.slice(-SHOWN_EVENTS).reverse().map((entry) => ({
  sequence: entry.sequence,
  label: eventLabel(entry.type),
  subject: eventSubject(entry),
  time: t('wallets.auditValue', {
    time: formatDateTime(locale.value as SupportedLocale, entry.timestamp, { dateStyle: 'medium', timeStyle: 'medium' }),
    sequence: entry.sequence
  })
})))

/** An event a newer or older Hronaut wrote keeps its recorded type instead of a missing label. */
function eventLabel(type: string): string {
  const key = `wallets.auditEvents.${type.replace(/-([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase())}`
  return i18n.te(key, 'en-US') ? t(key) : type
}

/** Whose wallet and which website. Later steps of a request record only its id, so the website comes from the step that created it. */
function eventSubject(entry: WalletAuditSummary): string {
  const { requestId } = entry.payload
  const created = typeof requestId === 'string'
    ? props.controller.audit.value.find((candidate) => candidate.type === 'request-created' && candidate.payload.requestId === requestId)
    : undefined
  const walletId = entry.payload.walletId ?? created?.payload.walletId
  const wallet = props.controller.wallets.value.find((candidate) => candidate.id === walletId)?.name
  const origin = entry.payload.origin ?? created?.payload.origin
  return [wallet, origin].filter((part): part is string => typeof part === 'string' && part !== '').join(' · ')
}
</script>

<template>
  <section class="wallet-card">
    <div class="wallet-card-heading">
      <div class="wallet-section-heading">
        <h4>{{ t('wallets.requestsAudit') }}</h4>
        <p>{{ t('wallets.requestsAuditCount', { requests: controller.requests.value.length, events: controller.audit.value.length }) }}</p>
      </div>
      <UiButton :disabled="controller.busy.value" @click="controller.refreshDetails">{{ t('wallets.refresh') }}</UiButton>
    </div>
    <h5>{{ t('wallets.recentAudit') }}</h5>
    <div v-if="!recentEvents.length" class="wallet-empty-state">
      <strong>{{ t('wallets.noActivity') }}</strong>
      <p>{{ t('wallets.activityDescription') }}</p>
    </div>
    <ul v-else class="wallet-list">
      <li v-for="entry in recentEvents" :key="entry.sequence">
        <span>
          <strong>{{ entry.label }}</strong>
          <small v-if="entry.subject">{{ entry.subject }}</small>
          <small>{{ entry.time }}</small>
        </span>
      </li>
    </ul>
  </section>
</template>
