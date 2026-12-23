<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { PanelDock } from '../../../../shared/types.js'
import type { AppShellLayoutFeatureController } from '../../composables/useAppShellLayoutFeatureController.js'
import PanelResizeHandle from './PanelResizeHandle.vue'

/** The edge between the page and the docked panel, which the person drags to size the panel. */
const props = defineProps<{ dock: PanelDock; layout: AppShellLayoutFeatureController }>()

const { t } = useI18n({ useScope: 'global' })
const { size, resizeGesture, minimumSize, maximumSize, startResize, resizeWithKeyboard, resetSize } = props.layout
</script>

<template>
  <PanelResizeHandle
    :dock="dock"
    :active="resizeGesture !== null"
    :minimum="minimumSize()"
    :maximum="maximumSize()"
    :value="size"
    :label="t('panels.resize')"
    :title="t('panels.resizeHelp')"
    @pointerdown="startResize"
    @keydown="resizeWithKeyboard"
    @reset="resetSize"
  />
</template>
