<script setup lang="ts">
import type { BrowserState, BrowserTabState, UserAttentionRequest } from '../../../shared/types.js'
import type { AppEmulationFeatureController } from '../composables/useAppEmulationFeatureController.js'
import EmulationFrame from '../features/emulation/EmulationFrame.vue'
import PageCard from '../features/page-tools/PageCard.vue'
import PageSnapshot from '../features/page-tools/PageSnapshot.vue'
import SplitViewDivider from '../features/split-view/SplitViewDivider.vue'

/** What the main window draws under and around the page views: their cards, frames, still pictures and divider. */
defineProps<{
  railWidth: number
  attentionRequests: readonly UserAttentionRequest[]
  readTabs: () => readonly BrowserTabState[]
  syncState: (next: Promise<BrowserState> | BrowserState) => Promise<void>
  emulation: AppEmulationFeatureController
}>()
</script>

<template>
  <!-- With a material behind the rail, the window is clear: this paints the shell's surface beside the rail. -->
  <div class="window-material-surface" :style="{ left: `${railWidth}px` }" aria-hidden="true" />
  <PageCard :attention-requests="attentionRequests" :read-tabs="readTabs" />
  <SplitViewDivider />
  <EmulationFrame
    :set-tab-viewport="emulation.setResponsiveTabViewport"
    :sync-state="syncState"
    :begin-mutation="emulation.beginEmulationMutation"
    :is-mutation-current="emulation.isEmulationMutationSequenceCurrent"
    :on-applied="emulation.frameViewportApplied"
  />
  <PageSnapshot />
</template>
