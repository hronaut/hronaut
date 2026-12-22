<script setup lang="ts">
import UiButton from "../../ui/UiButton.vue"
import { useI18n } from 'vue-i18n'
import type { BrowserNetworkRequest, BrowserNetworkRequestDetails } from '../../../../shared/types'

defineProps<{
  request: BrowserNetworkRequestDetails
  relationships: NonNullable<BrowserNetworkRequestDetails['relationships']>
  relatedCount: number
  requestName: (request: Pick<BrowserNetworkRequest, 'url'>) => string
  requestStatus: (request: BrowserNetworkRequest) => string
  resourceTypeLabel: (type: string) => string
  formatNumber: (value: number) => string
}>()
const emit = defineEmits<{ select: [request: BrowserNetworkRequest] }>()
const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <details open>
    <summary>
      {{ t('network.details.relationships') }}
      <span>{{ t('network.details.relatedCount', { count: formatNumber(relatedCount) }, relatedCount) }}</span>
    </summary>
    <div class="network-relationship-details">
      <section v-if="relationships.triggeredBy">
        <header>
          <strong>{{ t('network.details.triggeredBy') }}</strong>
          <span>{{ t('network.details.reportedByChromium') }}</span>
        </header>
        <UiButton appearance="application"
          type="button"
          :aria-label="t('network.details.inspectTrigger', { request: requestName(relationships.triggeredBy) })"
          @click="emit('select', relationships.triggeredBy)"
        >
          <span>
            <strong>{{ requestName(relationships.triggeredBy) }}</strong>
            <small>{{ relationships.triggeredBy.method }} · {{ resourceTypeLabel(relationships.triggeredBy.resourceType) }}</small>
          </span>
          <code>{{ requestStatus(relationships.triggeredBy) }}</code>
        </UiButton>
      </section>
      <section v-if="relationships.redirectChain.length > 1">
        <header>
          <strong>{{ t('network.details.redirectChain') }}</strong>
          <span>{{ t('network.details.retainedHops', { count: formatNumber(relationships.redirectChain.length) }, relationships.redirectChain.length) }}</span>
        </header>
        <UiButton appearance="application"
          v-for="(related, index) in relationships.redirectChain"
          :key="related.id"
          type="button"
          :disabled="related.id === request.id"
          :aria-current="related.id === request.id ? 'true' : undefined"
          :aria-label="related.id === request.id
            ? t('network.details.inspectCurrent', { request: requestName(related) })
            : t('network.details.inspectRedirect', { number: formatNumber(index + 1), request: requestName(related) })"
          @click="emit('select', related)"
        >
          <i>{{ index + 1 }}</i>
          <span>
            <strong>{{ requestName(related) }}</strong>
            <small>{{
              related.id === request.id
                ? t('network.details.currentRequest')
                : `${related.method} · ${resourceTypeLabel(related.resourceType)}`
            }}</small>
          </span>
          <code>{{ requestStatus(related) }}</code>
        </UiButton>
      </section>
      <section v-if="relationships.dependents.length">
        <header>
          <strong>{{ t('network.details.triggeredRequests') }}</strong>
          <span>{{ t('network.details.directCount', { count: formatNumber(relationships.dependents.length) }, relationships.dependents.length) }}</span>
        </header>
        <UiButton appearance="application"
          v-for="related in relationships.dependents"
          :key="related.id"
          type="button"
          :aria-label="t('network.details.inspectTriggered', { request: requestName(related) })"
          @click="emit('select', related)"
        >
          <span>
            <strong>{{ requestName(related) }}</strong>
            <small>{{ related.method }} · {{ resourceTypeLabel(related.resourceType) }}</small>
          </span>
          <code>{{ requestStatus(related) }}</code>
        </UiButton>
      </section>
      <p v-if="relationships.truncated">{{ t('network.details.boundedRelationships') }}</p>
    </div>
  </details>
</template>
