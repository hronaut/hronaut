<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import UiCheckbox from '../../ui/UiCheckbox.vue'
import { websiteLabel } from './website-rules.js'

/** The websites a workspace is signed in to, to choose which of them to copy. */
const props = defineProps<{ origins: string[]; loading: boolean; disabled: boolean }>()
const emit = defineEmits<{ toggleAll: [] }>()
const selected = defineModel<string[]>({ required: true })
const { t } = useI18n({ useScope: 'global' })
const all = computed(() => selected.value.length === props.origins.length)

function select(origin: string, chosen: boolean): void {
  selected.value = props.origins.filter(candidate => candidate === origin ? chosen : selected.value.includes(candidate))
}
</script>

<template>
  <div class="workspace-origin-picker">
    <p v-if="loading">{{ t('workspaceEditor.loading') }}</p>
    <p v-else-if="!origins.length">{{ t('workspaceEditor.noSourceOrigins') }}</p>
    <template v-else>
      <UiCheckbox
        :label="t('workspaceEditor.selectAll')" :checked="all" :indeterminate="!all && selected.length > 0"
        :disabled="disabled" @update:model-value="emit('toggleAll')"
      />
      <ul>
        <li v-for="origin in origins" :key="origin">
          <UiCheckbox
            :label="websiteLabel(origin)" :value="origin" :checked="selected.includes(origin)" :disabled="disabled"
            @update:model-value="select(origin, $event)"
          />
        </li>
      </ul>
    </template>
  </div>
</template>
