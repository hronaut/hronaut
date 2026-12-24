<script setup lang="ts">
import { computed, onBeforeUnmount, onBeforeUpdate, onUpdated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconKeyboardArrowUp from '~icons/material-symbols/keyboard-arrow-up-rounded'
import IconSmartToy from '~icons/material-symbols/smart-toy-outline-rounded'
import { agentAvatarColorHex, type AgentPresence, type HronautAgentPresenceApi } from '../../../../shared/agent-presence.js'
import { agentStepText } from '../../../../shared/agent-step-text.js'
import type { UserAttentionRequest } from '../../../../shared/types.js'
import { useAgentPresence } from './useAgentPresence.js'
import UiButton from '../../ui/UiButton.vue'
import { vTooltip } from '../../ui/tooltip.js'
import { ignoreHeldEnter } from '../../held-enter.js'

const props = defineProps<{
  /** The workspace of the page in view. */
  workspaceId: string
  /** Kept under the toolbar by the person; otherwise the strip is here only while an agent waits for them. */
  pinned?: boolean
  activeTabId?: string
  /** The open requests for you; an agent's own is shown while it needs you. */
  attentionRequests?: readonly UserAttentionRequest[]
  /** The open tabs, to find the one an agent acts on, whether agents are paused there and whether you took it over. */
  tabs?: readonly { id: string; agentPaused?: boolean; takenOverAt?: number }[]
  agentControlLocked?: boolean
  api?: HronautAgentPresenceApi
}>()

const emit = defineEmits<{
  setPaused: [tabId: string, paused: boolean]
  takeOver: [tabId: string]
  /** The person finished what the agent asked for. */
  handBack: [id: string]
  /** You are done with the tab in view, which you took over: its agent goes on. */
  handBackTab: [tabId: string]
  /** Open the card of the agent that needs you, where a decision is answered. */
  openCard: []
  unpin: []
}>()

const { t } = useI18n({ useScope: 'global' })
const presence = useAgentPresence(props.api)
onBeforeUnmount(presence.dispose)

// Main orders a workspace's agents: needs you, working, idle. The strip shows the first, or the one whose tab you
// took over while you have it in view; the toolbar's avatars show them all.
const agents = computed(() => presence.snapshot.value.workspaces[props.workspaceId] ?? [])
function requestOf(candidate: AgentPresence | undefined): UserAttentionRequest | undefined {
  const id = candidate?.state === 'needs-you' ? candidate.attentionId : undefined
  return id ? props.attentionRequests?.find((request) => request.id === id) : undefined
}
const takenOver = computed(() => props.tabs?.find((candidate) => candidate.id === props.activeTabId && candidate.takenOverAt !== undefined))
// Handing back what an agent asked for on the tab you took over also hands the tab back, so its request comes first.
const control = computed(() => {
  const request = requestOf(agents.value[0])
  return takenOver.value && !(request && (request.tabId ?? takenOver.value.id) === takenOver.value.id) ? takenOver.value : undefined
})
const agent = computed<AgentPresence | undefined>(() => control.value
  ? agents.value.find((candidate) => candidate.lastTabId === control.value?.id)
  : agents.value[0])
const others = computed(() => control.value ? [] : agents.value.slice(1))
const needsYou = computed(() => !control.value && agent.value?.state === 'needs-you')
const request = computed(() => needsYou.value ? requestOf(agent.value) : undefined)
const name = computed(() => agent.value?.name || t('shell.agents.unnamed'))
const state = computed(() => {
  if (control.value) return 'control'
  return presence.loaded.value ? agent.value?.state ?? 'none' : 'loading'
})

const tab = computed(() => {
  const tabId = agent.value && (agent.value.attentionTabId ?? agent.value.lastTabId)
  const found = tabId ? props.tabs?.find((candidate) => candidate.id === tabId) : undefined
  return found && { id: found.id, agentPaused: found.agentPaused === true, takenOver: found.takenOverAt !== undefined }
})

const detail = computed(() => {
  const current = agent.value
  if (!current) return ''
  // A decision's request carries a fixed English line; the card reads the decision and says it in your language.
  if (current.state === 'needs-you') {
    if (!request.value) return t('shell.agents.steps.askYou')
    return request.value.humanWaitingDecisionId !== undefined ? t('shell.agentStrip.decision') : request.value.reason
  }
  if (current.state === 'idle') return t('shell.agentCard.nowIdle')
  return agentStepText(t, current.step, current.target, 'now')
})

const moreLabel = computed(() => t('shell.agents.more', { names: others.value.map((other) => other.name || t('shell.agents.unnamed')).join(', ') }))
const canHandBack = computed(() => request.value !== undefined && request.value.humanWaitingDecisionId === undefined)
const canAnswer = computed(() => request.value?.humanWaitingDecisionId !== undefined)

function handBack(): void {
  if (canHandBack.value && request.value) emit('handBack', request.value.id)
}

function handBackTab(): void {
  if (control.value && !props.agentControlLocked) emit('handBackTab', control.value.id)
}

function togglePause(): void {
  if (tab.value && !props.agentControlLocked) emit('setPaused', tab.value.id, !tab.value.agentPaused)
}

function takeOver(): void {
  if (tab.value && !props.agentControlLocked) emit('takeOver', tab.value.id)
}

// A control that leaves while it has focus, such as Hand back once the request is answered, hands
// focus to the strip's next control instead of dropping it. Every control ignores a held Enter's repeats, which would
// otherwise press that next control, such as Take over, or flip Pause on every repeat.
const pill = ref<HTMLElement | null>(null)
let focusInside = false
onBeforeUpdate(() => {
  focusInside = pill.value?.contains(document.activeElement) === true
})
onUpdated(() => {
  if (!focusInside || (document.activeElement && document.activeElement !== document.body)) return
  pill.value?.querySelector<HTMLElement>('.agent-live-strip-actions button:not(:disabled), .agent-live-strip-unpin')?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="agent-live-strip">
    <div
      ref="pill"
      class="agent-live-strip-pill"
      role="group"
      data-testid="agent-live-strip"
      :data-state="state"
      :aria-label="t('shell.agentStrip.label')"
      :style="agent ? { '--agent-color': agentAvatarColorHex(agent.colorIndex) } : undefined"
    >
      <template v-if="control">
        <span v-if="agent" class="agent-live-strip-avatar" aria-hidden="true">
          <template v-if="agent.initial">{{ agent.initial }}</template>
          <IconSmartToy v-else />
        </span>
        <strong class="agent-live-strip-detail agent-live-strip-control">{{ t('shell.takeOver.control') }}</strong>
        <div class="agent-live-strip-actions">
          <UiButton
            appearance="application"
            class="agent-live-strip-button primary"
            type="button"
            :disabled="agentControlLocked"
            v-tooltip="t('shell.takeOver.handBackDescription')"
            @keydown="ignoreHeldEnter"
            @click="handBackTab"
          >{{ agent ? t('shell.takeOver.handBackTo', { name }) : t('shell.takeOver.handBack') }}</UiButton>
        </div>
      </template>
      <template v-else-if="agent">
        <span class="agent-live-strip-avatar" aria-hidden="true">
          <template v-if="agent.initial">{{ agent.initial }}</template>
          <IconSmartToy v-else />
        </span>
        <strong class="agent-live-strip-name">{{ name }}</strong>
        <span class="agent-live-strip-state">{{ t(`shell.agentCard.states.${needsYou ? 'needsYou' : agent.state}`) }}</span>
        <!-- Cut to fit; the tooltip and the agent's card have the whole text. -->
        <span class="agent-live-strip-detail" :data-tooltip="detail">{{ detail }}</span>
        <span v-if="others.length" class="agent-live-strip-more" role="img" :aria-label="moreLabel" v-tooltip="moreLabel">+{{ others.length }}</span>
        <div class="agent-live-strip-actions">
          <UiButton
            v-if="canHandBack"
            appearance="application"
            class="agent-live-strip-button primary"
            type="button"
            v-tooltip="t('shell.agentStrip.handBackDescription')"
            @keydown="ignoreHeldEnter"
            @click="handBack"
          >{{ t('shell.agentStrip.handBack') }}</UiButton>
          <UiButton
            v-else-if="canAnswer"
            appearance="application"
            class="agent-live-strip-button primary"
            type="button"
            v-tooltip="t('shell.agentStrip.answerDescription')"
            @keydown="ignoreHeldEnter"
            @click="emit('openCard')"
          >{{ t('shell.agentStrip.answer') }}</UiButton>
          <UiButton
            v-if="tab && !needsYou"
            appearance="application"
            class="agent-live-strip-button"
            type="button"
            :disabled="agentControlLocked"
            v-tooltip="t(tab.agentPaused ? 'shell.agentCard.resume' : 'shell.agentCard.pause')"
            @keydown="ignoreHeldEnter"
            @click="togglePause"
          >{{ t(tab.agentPaused ? 'shell.agentStrip.resume' : 'shell.agentStrip.pause') }}</UiButton>
          <UiButton
            v-if="tab && !tab.takenOver"
            appearance="application"
            class="agent-live-strip-button"
            type="button"
            :disabled="agentControlLocked"
            @keydown="ignoreHeldEnter"
            @click="takeOver"
          >{{ t('shell.agentCard.takeOver') }}</UiButton>
        </div>
      </template>
      <!-- Until main's presence arrives the strip holds its place without claiming no one is working. -->
      <span v-else class="agent-live-strip-detail">{{ pinned && presence.loaded.value ? t('shell.agentStrip.empty') : '' }}</span>
      <UiButton
        v-if="pinned"
        appearance="application"
        class="agent-live-strip-unpin"
        type="button"
        :aria-label="t('shell.agentStrip.unpin')"
        v-tooltip="t('shell.agentStrip.unpin')"
        @keydown="ignoreHeldEnter"
        @click="emit('unpin')"
      ><IconKeyboardArrowUp aria-hidden="true" /></UiButton>
    </div>
  </div>
</template>
