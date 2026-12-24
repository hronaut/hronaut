<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BrowserImportErrorCode } from '../../../shared/browser-import.js'
import UiButton from '../ui/UiButton.vue'

/** How to fix a browser key error: install the missing tool with one of these commands, or unlock the keyring or wallet. */
type KeyFix = { kind: 'install'; tool: string; commands: readonly { system: string; command: string }[] } | { kind: 'unlock' }
// Package names and commands read the same in every language, so they live here and not in the locales.
const KEY_FIXES: Partial<Record<BrowserImportErrorCode, KeyFix>> = {
  secretToolMissing: { kind: 'install', tool: 'secret-tool', commands: [
    { system: 'Ubuntu, Debian', command: 'sudo apt install libsecret-tools' },
    { system: 'Fedora', command: 'sudo dnf install libsecret' },
    { system: 'Arch', command: 'sudo pacman -S libsecret' }
  ] },
  kwalletQueryMissing: { kind: 'install', tool: 'kwallet-query', commands: [
    { system: 'Ubuntu 25.04+, Debian 13+', command: 'sudo apt install kwallet6' },
    { system: 'Ubuntu 24.04, Debian 12', command: 'sudo apt install libkf5wallet-bin' },
    { system: 'Fedora', command: 'sudo dnf install kf6-kwallet' },
    { system: 'Arch', command: 'sudo pacman -S kwallet' }
  ] },
  keyUnavailable: { kind: 'unlock' }
}

const props = defineProps<{ code: BrowserImportErrorCode; copyText: (text: string) => Promise<unknown> }>()
const { t } = useI18n()
const fix = computed(() => KEY_FIXES[props.code])
const copied = ref('')
const copyFailed = ref(false)
let copyRequest = 0

async function copyCommand(command: string): Promise<void> {
  const request = ++copyRequest
  copied.value = ''; copyFailed.value = false
  try {
    await props.copyText(command)
    if (request === copyRequest) copied.value = command
  } catch { if (request === copyRequest) copyFailed.value = true }
}
</script>

<template>
  <section v-if="fix" class="browser-import-fix" aria-labelledby="browser-import-fix-title" data-testid="browser-import-fix">
    <h4 id="browser-import-fix-title">{{ t('browserImport.fix.title') }}</h4>
    <ol>
      <li v-if="fix.kind === 'unlock'">{{ t('browserImport.fix.unlock') }}</li>
      <li v-else>
        {{ t('browserImport.fix.install', { tool: fix.tool }) }}
        <ul class="browser-import-commands">
          <li v-for="(row, index) in fix.commands" :key="row.command">
            <span>{{ row.system }}</span>
            <code :id="`browser-import-command-${index}`">{{ row.command }}</code>
            <UiButton size="small" :aria-describedby="`browser-import-command-${index}`" @click="copyCommand(row.command)">
              {{ t(copied === row.command ? 'browserImport.fix.copied' : 'browserImport.fix.copy') }}
            </UiButton>
          </li>
        </ul>
      </li>
      <li>{{ t('browserImport.fix.retry', { button: t('common.tryAgain') }) }}</li>
    </ol>
    <p v-if="copyFailed" role="alert">{{ t('browserImport.fix.copyFailed') }}</p>
  </section>
</template>

<style scoped>
.browser-import-fix { display: grid; gap: 8px; width: 100%; text-align: start; }
.browser-import-fix :is(h4, p) { margin: 0; font-size: var(--type-body-size); line-height: 1.5; }
.browser-import-fix ol { display: grid; gap: 8px; margin: 0; padding-left: 20px; line-height: 1.5; }
.browser-import-commands { display: grid; margin: 6px 0 0; padding: 0; list-style: none; }
.browser-import-commands li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 2px 12px; padding: 8px 0; }
.browser-import-commands li + li { border-top: 1px solid var(--border-soft); }
.browser-import-commands span { grid-column: 1 / -1; color: var(--text-muted); font-size: var(--type-small-size); }
.browser-import-commands code { font-family: var(--font-code); overflow-wrap: anywhere; user-select: text; }
</style>
