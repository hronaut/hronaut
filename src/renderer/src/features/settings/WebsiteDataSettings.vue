<script setup lang="ts">
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import UiButton from '../../ui/UiButton.vue'
import { splitConfirmation } from '../../../../shared/confirmation.js'
import type { WebsiteDataKind } from '../../../../shared/types.js'
import { confirmAction } from '../../confirm-action.js'
import { friendlyUiError } from '../../composables/useAppToastController.js'

/**
 * Settings' Cookies and cache: clears one or the other for all websites at once, in every workspace, as Chrome's Delete
 * browsing data does for its profile. One website's go from Site controls.
 */
const KINDS = [
  { kind: 'cookies-and-storage', name: 'cookies', effect: 'signOut', confirm: 'confirmCookies', cleared: 'cookiesCleared' },
  { kind: 'cache', name: 'cache', effect: 'slower', confirm: 'confirmCache', cleared: 'cacheCleared' }
] as const satisfies readonly { kind: WebsiteDataKind; name: string; effect: string; confirm: string; cleared: string }[]

const { t } = useI18n({ useScope: 'global' })
const ids = useId()
const headingId = `website-data-heading-${ids}`
const clearing = ref<WebsiteDataKind | null>(null)
const outcome = ref<{ state: 'cleared' | 'error'; message: string } | null>(null)

async function clear({ kind, confirm, cleared }: (typeof KINDS)[number]): Promise<void> {
  if (clearing.value) return
  if (!await confirmAction(splitConfirmation(() => t(`settings.privacy.websiteData.${confirm}`))) || clearing.value) return
  clearing.value = kind
  outcome.value = null
  try {
    await window.hronautBrowsingData.clearAllSites(kind)
    outcome.value = { state: 'cleared', message: t(`settings.privacy.websiteData.${cleared}`) }
  } catch (error) {
    outcome.value = { state: 'error', message: friendlyUiError(error, t('runtime.toast.actionFailed')) }
  } finally {
    clearing.value = null
  }
}
</script>

<template>
  <section class="history-data-section" :aria-labelledby="headingId">
    <div class="setting-copy">
      <h4 :id="headingId">{{ t('settings.privacy.websiteData.heading') }}</h4>
      <p>{{ t('settings.privacy.websiteData.description') }}</p>
    </div>
    <div v-for="item in KINDS" :key="item.kind" class="settings-row">
      <span>
        <strong :id="`${item.kind}-${ids}`">{{ t(`settings.privacy.${item.name}`) }}</strong>
        <small :id="`${item.kind}-effect-${ids}`">{{ t(`settings.privacy.${item.effect}`) }}</small>
      </span>
      <!-- It stays focusable while it clears, so the keyboard keeps its place. -->
      <UiButton
        :id="`${item.kind}-clear-${ids}`"
        variant="danger"
        type="button"
        :aria-labelledby="`${item.kind}-clear-${ids} ${item.kind}-${ids}`"
        :aria-describedby="`${item.kind}-effect-${ids}`"
        :aria-disabled="clearing !== null"
        @click="clear(item)"
      >
        {{ clearing === item.kind ? t('settings.privacy.clearing') : t('settings.privacy.clear') }}
      </UiButton>
    </div>
    <output class="privacy-data-status" :class="outcome?.state" aria-live="polite">{{ outcome?.message }}</output>
  </section>
</template>
