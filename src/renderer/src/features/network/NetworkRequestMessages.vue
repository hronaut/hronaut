<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { BrowserNetworkRequestDetails } from '../../../../shared/types'
import { vTooltip } from '../../ui/tooltip.js'

type SocketMessage = NonNullable<BrowserNetworkRequestDetails['webSocket']>['messages'][number]

defineProps<{
  request: BrowserNetworkRequestDetails
  directionLabel: (direction: SocketMessage['direction']) => string
  kindLabel: (kind: SocketMessage['kind']) => string
  formatNumber: (value: number) => string
  formatBytes: (value: number) => string
  formatTimestamp: (value: string) => string
}>()
const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <details v-if="request.webSocket" open>
    <summary>
      {{ t('network.details.messages') }}
      <span>{{ formatNumber(request.webSocket.messages.length) }}<template v-if="request.webSocket.droppedMessages">{{
        ' ' + t('network.details.olderCount', { count: formatNumber(request.webSocket.droppedMessages) })
      }}</template></span>
    </summary>
    <div class="network-websocket-summary">
      <span :class="request.webSocket.open ? 'open' : 'closed'">{{
        request.webSocket.open ? t('network.details.connectionOpen') : t('network.details.connectionClosed')
      }}</span>
      <small>{{ t('network.details.socketSafety') }}</small>
    </div>
    <div v-if="request.webSocket.messages.length" class="network-websocket-messages">
      <article
        v-for="(message, index) in request.webSocket.messages"
        :key="`${message.timestamp}:${message.direction}:${index}`"
        :class="[message.direction, message.kind]"
      >
        <header>
          <span>{{ directionLabel(message.direction) }}</span>
          <strong>{{ kindLabel(message.kind) }}</strong>
          <small>{{ formatTimestamp(message.timestamp) }}</small>
          <code>{{ formatBytes(message.sizeBytes) }}</code>
        </header>
        <pre v-if="message.text">{{ message.text }}</pre>
        <p v-else>{{ t('network.details.payloadOmitted', { kind: kindLabel(message.kind) }) }}<template v-if="message.opcode !== undefined">{{
          ' ' + t('network.details.opcode', { opcode: message.opcode })
        }}</template>.</p>
      </article>
    </div>
    <p v-else>{{ t('network.details.noMessages') }}</p>
    <p v-if="request.webSocket.droppedMessages">{{
      t('network.details.olderMessages', { count: formatNumber(request.webSocket.droppedMessages) }, request.webSocket.droppedMessages)
    }}</p>
  </details>
  <details v-if="request.eventSource" open>
    <summary>
      {{ t('network.details.eventStream') }}
      <span>{{ formatNumber(request.eventSource.messages.length) }}<template v-if="request.eventSource.droppedMessages">{{
        ' ' + t('network.details.olderCount', { count: formatNumber(request.eventSource.droppedMessages) })
      }}</template></span>
    </summary>
    <div class="network-websocket-summary">
      <span :class="request.eventSource.open ? 'open' : 'closed'">{{
        request.eventSource.open ? t('network.details.streamOpen') : t('network.details.streamClosed')
      }}</span>
      <small>{{ t('network.details.eventSafety') }}</small>
    </div>
    <div v-if="request.eventSource.messages.length" class="network-websocket-messages network-eventsource-messages">
      <article
        v-for="(message, index) in request.eventSource.messages"
        :key="`${message.timestamp}:${message.eventName}:${message.eventId || ''}:${index}`"
        class="received text"
      >
        <header>
          <span>{{ t('network.details.event') }}</span>
          <strong>{{ message.eventName }}</strong>
          <small v-tooltip="message.eventId ? t('network.details.eventId', { id: message.eventId }) : undefined">{{
            message.eventId ? `${message.eventId} · ` : ''
          }}{{ formatTimestamp(message.timestamp) }}</small>
          <code>{{ formatBytes(message.sizeBytes) }}</code>
        </header>
        <pre v-if="message.data">{{ message.data }}</pre>
        <p v-else>{{ t('network.details.emptyEvent') }}</p>
        <p v-if="message.truncated || message.redacted">{{
          [message.truncated ? t('network.details.truncated') : '', message.redacted ? t('network.details.sanitized') : '']
            .filter(Boolean).join(' · ')
        }}</p>
      </article>
    </div>
    <p v-else>{{ t('network.details.noEvents') }}</p>
    <p v-if="request.eventSource.droppedMessages">{{
      t('network.details.olderEvents', { count: formatNumber(request.eventSource.droppedMessages) }, request.eventSource.droppedMessages)
    }}</p>
  </details>
</template>
