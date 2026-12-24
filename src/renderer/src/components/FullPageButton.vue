<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconFullscreen from '~icons/material-symbols/fullscreen-rounded'
import IconFullscreenExit from '~icons/material-symbols/fullscreen-exit-rounded'
import type { FullPageView } from '../composables/useFullPageView.js'
import UiButton from '../ui/UiButton.vue'
import { vTooltip } from '../ui/tooltip.js'

/** The toolbar's room, in shell pixels, from which the button leaves the address its own, with every command on one row. */
const ROOM_FOR_BUTTON = 1040

/** The end of the toolbar: gives the tab the whole screen, or leaves full screen or the full-page view. */
const props = defineProps<{
  view: Pick<FullPageView, 'active' | 'fullScreen' | 'toggle' | 'toggleFullScreen'>
  railWidth: number
}>()

const { t } = useI18n({ useScope: 'global' })
const { active, fullScreen } = props.view
const windowWidth = ref(window.innerWidth)
const measure = (): void => { windowWidth.value = window.innerWidth }
onMounted(() => window.addEventListener('resize', measure))
onBeforeUnmount(() => window.removeEventListener('resize', measure))
// The way out always shows; a narrow toolbar leaves the way in to the key, the menu and the command palette.
const shown = computed(() => fullScreen.value || windowWidth.value - props.railWidth >= ROOM_FOR_BUTTON)
</script>

<template>
  <UiButton
    v-if="active && !fullScreen"
    appearance="application"
    class="icon-button full-page-exit-button"
    type="button"
    v-tooltip="t('shell.fullPage.exit')"
    :aria-label="t('shell.fullPage.exit')"
    aria-keyshortcuts="Control+Shift+F Meta+Shift+F"
    @click="view.toggle()"
  ><IconFullscreenExit aria-hidden="true" /></UiButton>
  <UiButton
    v-else-if="shown"
    appearance="application"
    class="icon-button full-screen-button"
    type="button"
    v-tooltip="t(fullScreen ? 'shell.fullPage.exitFullScreen' : 'shell.fullPage.fullScreen')"
    :aria-label="t(fullScreen ? 'shell.fullPage.exitFullScreen' : 'shell.fullPage.fullScreen')"
    @click="view.toggleFullScreen()"
  ><component :is="fullScreen ? IconFullscreenExit : IconFullscreen" aria-hidden="true" /></UiButton>
</template>
