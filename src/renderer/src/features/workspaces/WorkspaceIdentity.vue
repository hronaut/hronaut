<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconCheck from '~icons/material-symbols/check-rounded'
import type { BrowserTabGroupColor } from '../../../../shared/types.js'
import { BROWSER_TAB_GROUP_COLORS, BROWSER_TAB_GROUP_COLOR_HEX, isBrowserTabGroupColor } from '../../../../shared/tab-groups.js'
import UiButton from '../../ui/UiButton.vue'
import UiPopover from '../../ui/UiPopover.vue'
import { vTooltip } from '../../ui/tooltip.js'

/** A workspace's color, name and note, edited where they are shown. */
const props = defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ commit: [] }>()
const name = defineModel<string>('name', { required: true })
const description = defineModel<string>('description', { required: true })
const color = defineModel<BrowserTabGroupColor>('color', { required: true })
const { t } = useI18n({ useScope: 'global' })
const palette = ref(false)
const swatches = ref<HTMLElement | null>(null)

function colorStyle(value: BrowserTabGroupColor): Record<string, string> {
  return { '--tab-group-color': BROWSER_TAB_GROUP_COLOR_HEX[value] }
}

function choose(value: BrowserTabGroupColor): void {
  color.value = value
  emit('commit')
}

// The palette opens on the color in use, not on its first one.
watch(palette, (open) => {
  if (open) void nextTick(() => swatches.value?.querySelector<HTMLElement>('.selected')?.focus())
})

function navigateColor(event: KeyboardEvent): void {
  // With Alt, Ctrl or Cmd these keys are the browser's, such as Alt+Home for Home and Alt+Left for Back.
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const current = event.currentTarget
  if (!(current instanceof HTMLButtonElement)) return
  const radios = [...(current.closest('[role="radiogroup"]')?.querySelectorAll<HTMLButtonElement>('[data-color]') ?? [])]
  const index = radios.indexOf(current)
  if (index < 0 || !radios.length) return
  let targetIndex: number
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') targetIndex = (index + 1) % radios.length
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') targetIndex = (index - 1 + radios.length) % radios.length
  else if (event.key === 'Home') targetIndex = 0
  else if (event.key === 'End') targetIndex = radios.length - 1
  else return
  event.preventDefault()
  if (props.disabled) return
  const target = radios[targetIndex]
  const nextColor = target?.dataset.color
  if (!target || !isBrowserTabGroupColor(nextColor)) return
  choose(nextColor)
  target.focus()
}
</script>

<template>
  <div class="workspace-identity">
    <UiPopover
      v-model="palette" class="workspace-color" :label="t('workspaceEditor.changeColor')"
      :title="t('workspaceEditor.changeColor')" :disabled="disabled"
    >
      <template #trigger><i class="workspace-color__dot" :style="colorStyle(color)" aria-hidden="true" /></template>
      <div ref="swatches" class="tab-group-color-options" role="radiogroup" :aria-label="t('workspaceEditor.color')">
        <UiButton
          v-for="option in BROWSER_TAB_GROUP_COLORS" :key="option" appearance="application"
          class="tab-group-color-option" :class="{ selected: color === option }" :style="colorStyle(option)"
          role="radio" :aria-label="t(`workspaceEditor.colors.${option}`)" :aria-checked="color === option"
          :tabindex="color === option ? 0 : -1" :data-color="option" v-tooltip="t(`workspaceEditor.colors.${option}`)"
          :disabled="disabled" @keydown="navigateColor" @click="choose(option)"
        ><IconCheck v-if="color === option" aria-hidden="true" /></UiButton>
      </div>
    </UiPopover>
    <input
      id="tab-group-name" v-model="name" class="workspace-identity__name" type="text" maxlength="80" autocomplete="off"
      :aria-label="t('workspaceEditor.name')" :placeholder="t('workspaceEditor.name')" :disabled="disabled" @change="emit('commit')"
    />
    <textarea
      id="workspace-description" v-model="description" class="workspace-identity__note" rows="1" maxlength="1000"
      :aria-label="t('workspaceEditor.description')" :placeholder="t('workspaceEditor.descriptionPlaceholder')"
      :disabled="disabled" @change="emit('commit')"
    />
  </div>
</template>
