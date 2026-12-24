<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BrowserWorkspaceSite } from '../../../../shared/types.js'
import UiCheckbox from '../../ui/UiCheckbox.vue'
import UiInput from '../../ui/UiInput.vue'
import { websiteLabel } from './website-rules.js'

/** With more websites than fit without scrolling, a field to find one shows. */
const FILTER_FROM = 8

/** The websites a workspace is signed in to, to choose which of them to copy. */
const props = defineProps<{ sites: BrowserWorkspaceSite[]; loading: boolean; disabled: boolean }>()
const selected = defineModel<string[]>({ required: true })
const { t } = useI18n({ useScope: 'global' })
const filter = ref('')
watch(() => props.sites, () => { filter.value = '' })
const query = computed(() => filter.value.trim().toLowerCase())
const shown = computed(() => props.sites.filter(({ site, origins }) => [site, ...origins].some(address => websiteLabel(address).includes(query.value))))
const chosen = computed(() => new Set(selected.value))
const chosenCount = computed(() => shown.value.filter(({ site }) => chosen.value.has(site)).length)

/** Chooses or leaves out these websites; the others stay as they are. */
function select(sites: BrowserWorkspaceSite[], choose: boolean): void {
  const changed = new Set(sites.map(({ site }) => site))
  selected.value = props.sites.map(({ site }) => site).filter(site => changed.has(site) ? choose : chosen.value.has(site))
}

/** A few of the website's other hosts, so a person sees what one choice covers. */
function otherHosts({ site, origins }: BrowserWorkspaceSite): string {
  const others = origins.map(websiteLabel).filter(address => address !== websiteLabel(site) && address !== `www.${site}`)
  return others.slice(0, 2).join(', ') + (others.length > 2 ? ` +${others.length - 2}` : '')
}
</script>

<template>
  <div class="workspace-site-picker">
    <p v-if="loading">{{ t('workspaceEditor.loading') }}</p>
    <p v-else-if="!sites.length">{{ t('workspaceEditor.noSourceOrigins') }}</p>
    <template v-else>
      <div class="workspace-site-picker__all">
        <UiCheckbox
          :label="t(query ? 'browserImport.matching' : 'workspaceEditor.selectAll')" :checked="chosenCount > 0 && chosenCount === shown.length"
          :indeterminate="chosenCount > 0 && chosenCount < shown.length" :disabled="disabled || !shown.length"
          @update:model-value="select(shown, $event)"
        />
        <UiInput
          v-if="sites.length >= FILTER_FROM" v-model="filter" type="search" :disabled="disabled"
          :placeholder="t('browserImport.filter')" :aria-label="t('browserImport.filter')" @keydown.enter.prevent
        />
      </div>
      <p v-if="!shown.length" role="status">{{ t('browserImport.noMatches') }}</p>
      <ul>
        <li v-for="site in shown" :key="site.site">
          <UiCheckbox
            :value="site.site" :checked="chosen.has(site.site)" :disabled="disabled"
            @update:model-value="select([site], $event)"
          >{{ websiteLabel(site.site) }}<small v-if="otherHosts(site)">{{ otherHosts(site) }}</small></UiCheckbox>
        </li>
      </ul>
    </template>
  </div>
</template>
