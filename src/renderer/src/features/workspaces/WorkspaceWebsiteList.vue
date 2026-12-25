<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IconClose from '~icons/material-symbols/close-rounded'
import UiButton from '../../ui/UiButton.vue'
import UiInput from '../../ui/UiInput.vue'
import { vTooltip } from '../../ui/tooltip.js'
import { websiteLabel } from './website-rules.js'

/** Websites a person lists by hand, each with a button that removes it, and a field that adds more. */
const props = defineProps<{
  websites: string[]
  disabled: boolean
  /** The field's id and what it adds. */
  fieldId: string
  addLabel: string
  /** Why the last website stays; without it, every website can be removed. */
  lastStays?: string
}>()
const emit = defineEmits<{ add: [text: string]; remove: [website: string] }>()
const { t } = useI18n({ useScope: 'global' })
const typed = ref('')
const list = ref<HTMLElement | null>(null)

const stays = (): boolean => props.lastStays !== undefined && props.websites.length === 1

/** A pasted list has a website per line; the field would join its lines into one. */
function paste(event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n]/.test(text.trim())) return
  event.preventDefault()
  emit('add', text)
}

function add(): void {
  if (!typed.value.trim()) return
  emit('add', typed.value)
  typed.value = ''
}

/** Removing a website removes its button too, so the focus moves on to the field beside the list. */
async function remove(website: string): Promise<void> {
  emit('remove', website)
  await nextTick()
  list.value?.querySelector('input')?.focus()
}
</script>

<template>
  <div ref="list" class="workspace-websites__list">
    <span v-for="website in websites" :key="website" class="workspace-website">
      {{ websiteLabel(website) }}
      <UiButton
        appearance="application" :disabled="disabled || stays()"
        :aria-label="t('workspaceEditor.removeWebsite', { website: websiteLabel(website) })"
        v-tooltip="stays() ? lastStays : undefined" @click="remove(website)"
      ><IconClose aria-hidden="true" /></UiButton>
    </span>
    <UiInput
      :id="fieldId" v-model="typed" autocomplete="off" spellcheck="false" :disabled="disabled"
      :aria-label="addLabel" :placeholder="addLabel"
      v-tooltip="t('workspaceEditor.addWebsiteHelp')" @paste="paste" @keydown.enter.prevent="add" @change="add"
    />
  </div>
</template>
