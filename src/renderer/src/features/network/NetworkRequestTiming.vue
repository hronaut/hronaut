<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { BrowserNetworkRequestDetails } from '../../../../shared/types'

type RequestTiming = BrowserNetworkRequestDetails['timing']

defineProps<{
  timing?: RequestTiming
  serverTiming?: BrowserNetworkRequestDetails['response']['serverTiming']
  rows: (timing: RequestTiming) => Array<{ key: string; label: string; value: number; subphase?: boolean }>
  percent: (value: number, timing: RequestTiming) => number
  formatNumber: (value: number) => string
  formatMilliseconds: (value: number) => string
}>()
const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <details v-if="timing || serverTiming?.length" open>
    <summary>{{ t('network.details.timing') }} <span>{{
      timing?.totalMs !== undefined
        ? formatMilliseconds(timing.totalMs)
        : t('network.details.serverMetrics', { count: formatNumber(serverTiming?.length || 0) }, serverTiming?.length || 0)
    }}</span></summary>
    <div v-if="timing" class="network-timing-list">
      <div
        v-for="phase in rows(timing)"
        :key="phase.key"
        :class="{ subphase: phase.subphase, total: phase.key === 'total' }"
      >
        <span>{{ phase.label }}</span>
        <span class="network-timing-bar" aria-hidden="true"><i :style="{ width: `${percent(phase.value, timing)}%` }" /></span>
        <strong>{{ formatMilliseconds(phase.value) }}</strong>
      </div>
    </div>
    <p v-if="timing">{{ t('network.details.overlap') }}</p>
    <div v-if="serverTiming?.length" class="network-server-timing">
      <header>
        <strong>{{ t('network.details.serverTiming') }}</strong>
        <span>{{ t('network.details.reportedByResponse') }}</span>
      </header>
      <div v-for="(metric, index) in serverTiming" :key="`${metric.name}:${index}`">
        <span>
          <strong>{{ metric.name }}</strong>
          <small v-if="metric.description">{{ metric.description }}</small>
        </span>
        <code>{{ metric.durationMs !== undefined ? formatMilliseconds(metric.durationMs) : t('network.details.noDuration') }}</code>
      </div>
      <p>{{ t('network.details.serverCaveat') }}</p>
    </div>
  </details>
</template>
