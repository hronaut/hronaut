<script setup lang="ts">
import IconArrowBack from '~icons/material-symbols/arrow-back-rounded'
import WorkspaceContinuityPanel from './WorkspaceContinuityPanel.vue'
import HumanWaitingPanel from './HumanWaitingPanel.vue'
import WorkspaceTemplatePanel from './WorkspaceTemplatePanel.vue'
import BrowserImportPanel from '../../components/BrowserImportPanel.vue'
import UiButton from "../../ui/UiButton.vue"
import UiField from '../../ui/UiField.vue'
import UiInput from '../../ui/UiInput.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSwitch from '../../ui/UiSwitch.vue'
import UiTabs, { type UiTabItem } from '../../ui/UiTabs.vue'
import UiTextarea from '../../ui/UiTextarea.vue'
import UiOverlayTransition from '../../ui/UiOverlayTransition.vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDateTime } from '../../../../shared/format.js'
import IconCheck from '~icons/material-symbols/check-rounded'
import IconClose from '~icons/material-symbols/close-rounded'
import IconDatabase from '~icons/material-symbols/database-rounded'
import IconProgress from '~icons/material-symbols/progress-activity-rounded'
import IconSwapHoriz from '~icons/material-symbols/swap-horiz-rounded'
import type {
  BrowserState,
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationAuditSource,
  SupportedLocale
} from '../../../../shared/types.js'
import {
  BROWSER_TAB_GROUP_COLORS,
  BROWSER_TAB_GROUP_COLOR_HEX,
  isBrowserTabGroupColor
} from '../../../../shared/tab-groups.js'
import { useWorkspaceEditorController } from './useWorkspaceEditorController.js'
import { useModalDialogFocus } from '../../composables/useModalDialogFocus.js'
import { vTooltip } from '../../ui/tooltip.js'
import { confirmAction } from '../../confirm-action.js'

const props = defineProps<{
  /** The latest browser state, read only while this dialog shows it, so it does not draw again while closed. */
  readState: () => BrowserState
  syncState: (next: Promise<BrowserState> | BrowserState) => Promise<void>
  formatNumber: (value: number) => string
  canPresent: boolean
}>()

const open = defineModel<boolean>('open', { required: true })
const { t, locale } = useI18n({ useScope: 'global' })
const panel = ref<HTMLElement | null>(null)
const importTarget = ref<string | null>(null)
const importDestination = ref('')
const importBusy = ref(false)
const templateView = ref(false)
const templateBusy = ref(false)
const templateBrowser = window.hronaut
type EditorTab = 'general' | 'access' | 'activity' | 'data'
const tab = ref<string>('general')
watch(open, (value) => { if (!value) { templateView.value = false; importTarget.value = null } })
function close(): void { if (!templateBusy.value && !importBusy.value) void closeEditor() }
const {
  mode,
  workspaceId,
  name,
  description,
  color,
  error,
  storageMode,
  sourceWorkspaceId,
  targetWorkspaceId,
  transferMode,
  agentAccess,
  hiddenFromSidebar,
  deletionProtected,
  availableWorkspaces,
  targetWorkspaces,
  sourceArchived,
  targetArchived,
  transferDisabled,
  originOptions,
  selectedOrigins,
  storageState,
  storageMessage,
  actionState,
  actionPending,
  navigationMode,
  navigationRulesText,
  navigationAudit,
  navigationAuditState,
  dismissBlocked,
  saveDisabled,
  dirty,
  missing,
  openExisting: openExistingEditor,
  openNew: openNewEditor,
  openTransfer: openTransferEditor,
  close: closeEditor,
  save,
  transferStorage,
  closeWorkspace,
  toggleAllOrigins,
  loadOrigins,
  dispose
} = useWorkspaceEditorController({
  state: computed(() => props.readState()),
  open,
  browser: window.hronaut,
  syncState: props.syncState,
  translate: (message, parameters) => t(message, parameters ?? {}),
  formatNumber: props.formatNumber,
  confirm: confirmAction,
  canPresent: () => props.canPresent
})

const deletionBlocked = computed(() => deletionProtected.value || props.readState().mcpTabGroups.some(group => group.id === workspaceId.value && group.deletionProtected))

/** Editing shows one tab at a time; creating shows the same sections on one page. */
const tabs = computed<UiTabItem[]>(() => [
  { id: 'general', label: t('workspaceEditor.tabs.general') },
  { id: 'access', label: t('workspaceEditor.tabs.access') },
  { id: 'activity', label: t('workspaceEditor.tabs.activity') },
  { id: 'data', label: t('workspaceEditor.tabs.data') }
])
const tabsProps = computed(() => mode.value === 'edit'
  ? {
      items: tabs.value,
      label: t('workspaceEditor.edit'),
      modelValue: tab.value,
      'onUpdate:modelValue': (next: string) => { tab.value = next }
    }
  : {})
const form = computed(() => !importTarget.value && !templateView.value && mode.value !== 'transfer')
const editing = computed(() => form.value && mode.value === 'edit')
const heading = computed(() => {
  if (importTarget.value) return t('browserImport.action')
  if (templateView.value) return t('workspaceTemplates.title')
  if (mode.value === 'transfer') return t('workspaceEditor.transferData')
  if (mode.value === 'create') return t('workspaceEditor.create')
  return name.value.trim() || t('workspaceEditor.edit')
})
function shows(section: EditorTab): boolean {
  if (mode.value === 'edit') return tab.value === section
  return mode.value === 'transfer' ? section === 'data' : section === 'general' || section === 'access'
}

const shownInSidebar = computed({ get: () => !hiddenFromSidebar.value, set: value => { hiddenFromSidebar.value = !value } })
const deletionHelp = computed(() => {
  if (deletionProtected.value) return t('workspaceEditor.deleteProtected')
  return deletionBlocked.value ? t('workspaceEditor.deleteSaveFirst') : t('workspaceEditor.closeDescription')
})
const footerNote = computed(() => {
  if (!form.value || dismissBlocked.value) return ''
  if (missing.value === 'name') return t('workspaceEditor.nameNeeded')
  if (missing.value === 'websites') return t('workspaceEditor.websitesNeeded')
  return mode.value === 'edit' && dirty.value ? t('workspaceEditor.unsaved') : ''
})

const pendingMessage = computed(() => {
  if (actionState.value === 'closing') return t('workspaceEditor.closing')
  if (actionState.value === 'saving') {
    return mode.value === 'create' ? t('workspaceEditor.creating') : t('workspaceEditor.saving')
  }
  return storageState.value === 'saving' ? t(transferMode.value === 'move' ? 'workspaceEditor.moving' : 'workspaceEditor.copying') : ''
})

useModalDialogFocus({ open, panel, focusOnOpen: false })

/**
 * Saving, closing a workspace or transferring its data disables every control of the editor, so Chromium moves the
 * focus of the one you used to the document body. When the editor stays open, after a failure or a finished transfer,
 * give the focus back to that control, or else the editor itself, unless you moved it meanwhile. Not to its Close
 * button: a held Enter would then close the editor and lose unsaved changes.
 */
async function keepFocusThrough(action: () => Promise<unknown>): Promise<void> {
  const dialog = panel.value
  const active = document.activeElement
  const focused = active instanceof HTMLElement && dialog?.contains(active) ? active : null
  await action()
  await nextTick()
  if (!focused || !dialog || !open.value || dialog !== panel.value || !dialog.isConnected || !document.hasFocus()) return
  if (document.activeElement !== document.body && document.activeElement !== focused) return
  const target = focused.isConnected && !focused.matches(':disabled') ? focused : dialog
  target.focus()
}

function colorStyle(value: (typeof BROWSER_TAB_GROUP_COLORS)[number]): Record<string, string> {
  return { '--tab-group-color': BROWSER_TAB_GROUP_COLOR_HEX[value] }
}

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
  if (dismissBlocked.value) return
  const target = radios[targetIndex]
  const nextColor = target?.dataset.color
  if (!target || !isBrowserTabGroupColor(nextColor)) return
  color.value = nextColor
  target.focus()
}

function formatAuditTime(value: string): string {
  return formatDateTime(locale.value as SupportedLocale, value)
}

function auditReasonLabel(reason: BrowserWorkspaceNavigationAuditEntry['reason']): string {
  if (reason === 'credentials') return t('workspaceNavigationAudit.reasonCredentials')
  if (reason === 'malformed') return t('workspaceNavigationAudit.reasonMalformed')
  if (reason === 'unsupported-scheme') return t('workspaceNavigationAudit.reasonUnsupportedScheme')
  return t('workspaceNavigationAudit.reasonNoMatch')
}

function auditSourceLabel(source: BrowserWorkspaceNavigationAuditSource): string {
  if (source === 'direct') return t('workspaceNavigationAudit.sourceDirect')
  if (source === 'page') return t('workspaceNavigationAudit.sourcePage')
  if (source === 'redirect') return t('workspaceNavigationAudit.sourceRedirect')
  if (source === 'popup') return t('workspaceNavigationAudit.sourcePopup')
  if (source === 'history') return t('workspaceNavigationAudit.sourceHistory')
  if (source === 'policy-change') return t('workspaceNavigationAudit.sourcePolicyChange')
  return t('workspaceNavigationAudit.sourceRestore')
}

async function openAt(id: string, section: EditorTab): Promise<void> {
  if (importBusy.value || templateBusy.value || dismissBlocked.value) return
  importTarget.value = null
  templateView.value = false
  importDestination.value = id
  tab.value = section
  await openExistingEditor(id)
}
async function openExisting(id: string): Promise<void> { await openAt(id, 'general') }
/**
 * Opens the workspace on its Activity tab, as an agent card's Review the decision does. The tab takes focus as soon
 * as this workspace's editor shows, not once its lists load, so a late load never takes focus from what you did
 * meanwhile; an open that never showed it changes nothing.
 */
async function openDecisions(id: string): Promise<void> {
  const stop = watch([open, workspaceId], ([visible, shown]) => {
    if (!visible || shown !== id) return
    stop()
    if (panel.value?.contains(document.activeElement)) return
    panel.value?.querySelector<HTMLElement>('[data-ui-tab="activity"]')?.focus({ preventScroll: true })
  }, { flush: 'post' })
  try {
    await openAt(id, 'activity')
  } finally {
    stop()
  }
}
async function openNew(): Promise<void> {
  if (importBusy.value || templateBusy.value || dismissBlocked.value) return
  importTarget.value = null
  templateView.value = false
  importDestination.value = ''
  await openNewEditor()
}
async function openTransfer(sourceWorkspaceId?: string): Promise<void> {
  if (importBusy.value || templateBusy.value || dismissBlocked.value) return
  importTarget.value = null
  templateView.value = false
  await openTransferEditor(sourceWorkspaceId, () => {
    importDestination.value = sourceWorkspaceId ?? availableWorkspaces.value[0]?.id ?? ''
  })
}

async function openLibrary(): Promise<void> {
  if (importBusy.value || templateBusy.value || dismissBlocked.value || !props.canPresent) return
  if (!(await closeEditor())) return
  await props.syncState(window.hronaut.openHome())
}
async function openImport(id: string): Promise<void> {
  if (importBusy.value || templateBusy.value || dismissBlocked.value || !props.canPresent) return
  if (!(await closeEditor())) return
  templateView.value = false
  importTarget.value = id
  open.value = true
}
async function openTemplates(): Promise<void> {
  if (importBusy.value || templateBusy.value || dismissBlocked.value || !props.canPresent) return
  if (!(await closeEditor())) return
  importTarget.value = null
  templateView.value = true
  open.value = true
}
defineExpose({ openImport, openExisting, openDecisions, openNew, openTransfer, openLibrary, openTemplates, close })
onBeforeUnmount(dispose)
</script>

<template>
  <UiOverlayTransition>
    <div v-if="open" class="tab-group-editor-overlay">
      <form
        ref="panel"
        class="tab-group-editor workspace-editor"
        tabindex="-1"
        :class="{ 'workspace-editor--import': importTarget, 'workspace-editor--tabs': editing }"
        role="dialog"
        aria-modal="true"
        :aria-label="editing ? t('workspaceEditor.edit') : undefined"
        :aria-labelledby="editing ? undefined : 'tab-group-editor-title'"
        :aria-busy="dismissBlocked || templateBusy || importBusy"
        @submit.prevent="!templateView && !importTarget && keepFocusThrough(mode === 'transfer' ? transferStorage : save)"
      >
        <header>
          <div class="workspace-editor-heading">
            <i v-if="editing" class="workspace-editor-heading__color" :style="colorStyle(color)" aria-hidden="true" />
            <h2 id="tab-group-editor-title">{{ heading }}</h2>
          </div>
          <div class="workspace-editor-header-actions">
            <span v-if="pendingMessage" class="workspace-editor-pending" role="status"><IconProgress class="state-spinner" aria-hidden="true" />{{ pendingMessage }}</span>
            <UiButton appearance="application" class="panel-close" type="button" :aria-label="t('workspaceEditor.close')" :disabled="dismissBlocked || templateBusy || importBusy" @click="close"><IconClose aria-hidden="true" /></UiButton>
          </div>
        </header>
        <div v-if="!form" class="workspace-editor-breadcrumb">
          <UiButton variant="ghost" size="small" :disabled="dismissBlocked || templateBusy || importBusy" @click="openLibrary">
            <IconArrowBack aria-hidden="true" />{{ t('workspaceLibrary.back') }}
          </UiButton>
        </div>
        <BrowserImportPanel v-if="importTarget" :key="importTarget" :workspace-id="importTarget" :state="readState()" :browser="templateBrowser" :sync-state="syncState" @busy="importBusy = $event" @close="close" />
        <WorkspaceTemplatePanel
          v-else-if="templateView" :state="readState()" :browser="templateBrowser" :sync-state="syncState" @busy="templateBusy = $event"
        />
        <component :is="mode === 'edit' ? UiTabs : 'div'" v-else class="workspace-editor-sections" v-bind="tabsProps">
        <div class="workspace-editor-body">
          <p v-if="mode === 'create'" class="workspace-editor-intro">{{ t('workspaceLibrary.createHelp') }}</p>
          <template v-if="mode !== 'transfer'">
          <div v-show="shows('general')">
          <div class="workspace-editor-basics">
            <UiField for-id="tab-group-name" :label="t('workspaceEditor.name')" :disabled="dismissBlocked">
              <UiInput v-model="name" maxlength="80" autocomplete="off" autofocus />
            </UiField>
            <div class="ui-field">
              <span id="tab-group-color-label" class="ui-field__label">{{ t('workspaceEditor.color') }}</span>
              <div class="tab-group-color-options" role="radiogroup" aria-labelledby="tab-group-color-label">
                <UiButton appearance="application"
                  v-for="option in BROWSER_TAB_GROUP_COLORS"
                  :key="option"
                  class="tab-group-color-option"
                  :class="{ selected: color === option }"
                  :style="colorStyle(option)"
                  type="button"
                  role="radio"
                  :aria-label="t(`workspaceEditor.colors.${option}`)"
                  :aria-checked="color === option"
                  :tabindex="color === option ? 0 : -1"
                  :data-color="option"
                  @keydown="navigateColor"
                  v-tooltip="t(`workspaceEditor.colors.${option}`)"
                  :disabled="dismissBlocked"
                  @click="color = option"
                ><IconCheck v-if="color === option" aria-hidden="true" /></UiButton>
              </div>
            </div>
            <UiField for-id="workspace-description" :label="t('workspaceEditor.description')" :hint="t('workspaceEditor.descriptionHelp')" :disabled="dismissBlocked">
              <UiTextarea v-model="description" maxlength="1000" rows="3" :placeholder="t('workspaceEditor.descriptionPlaceholder')" />
            </UiField>
          </div>
          <section v-if="mode === 'create'" class="workspace-storage-section workspace-starting-data">
            <div class="workspace-storage-heading"><IconDatabase aria-hidden="true" /><div><strong>{{ t('workspaceEditor.startingData') }}</strong><span>{{ t('workspaceEditor.startingDescription') }}</span></div></div>
            <label class="workspace-storage-choice">
              <input v-model="storageMode" type="radio" name="workspace-storage-mode" value="scratch" :disabled="dismissBlocked" />
              <span><strong>{{ t('workspaceEditor.scratch') }}</strong><small>{{ t('workspaceEditor.scratchDescription') }}</small></span>
            </label>
            <label class="workspace-storage-choice">
              <input v-model="storageMode" type="radio" name="workspace-storage-mode" value="fork-workspace" :disabled="dismissBlocked" />
              <span><strong>{{ t('workspaceEditor.forkWorkspace') }}</strong><small>{{ t('workspaceEditor.forkDescription') }}</small></span>
            </label>
            <div v-if="storageMode !== 'scratch'" class="workspace-transfer-fields">
              <label for="workspace-fork-source">{{ t('workspaceEditor.sourceWorkspace') }}</label>
              <UiSelect id="workspace-fork-source" v-model="sourceWorkspaceId" :disabled="dismissBlocked">
                <option v-for="group in availableWorkspaces" :key="group.id" :value="group.id">{{ group.name }}{{ group.archived ? ` · ${t('workspaceEditor.archived')}` : '' }}</option>
              </UiSelect>
              <small>{{ t('workspaceEditor.forkBlankTab') }}</small>
            </div>
            <div v-if="storageMode !== 'scratch'" class="workspace-origin-picker">
              <div><strong>{{ t('workspaceEditor.websites') }}</strong><UiButton size="small" variant="ghost" type="button" :disabled="dismissBlocked" @click="toggleAllOrigins">{{ selectedOrigins.length === originOptions.length ? t('workspaceEditor.clear') : t('workspaceEditor.selectAll') }}</UiButton></div>
              <p v-if="storageState === 'loading'">{{ t('workspaceEditor.loading') }}</p>
              <p v-else-if="storageState === 'error'" class="error" role="alert">{{ storageMessage }}</p>
              <p v-else-if="!originOptions.length">{{ t('workspaceEditor.noOrigins') }}</p>
              <label v-for="origin in originOptions" :key="origin"><input v-model="selectedOrigins" type="checkbox" :value="origin" :disabled="dismissBlocked" /><span>{{ origin }}</span></label>
            </div>
          </section>
          <section class="workspace-options">
            <UiSwitch
              v-model="shownInSidebar" :label="t('workspaceEditor.showInSidebar')"
              :description="t('workspaceEditor.showInSidebarHelp')" :disabled="dismissBlocked"
            />
            <UiSwitch
              v-model="deletionProtected" :label="t('workspaceLibrary.protectDeletion')"
              :description="t('workspaceLibrary.protectionDescription')" :disabled="dismissBlocked"
            />
            <div v-if="mode === 'edit'" class="workspace-danger-zone">
              <div>
                <strong>{{ t('workspaceEditor.deleteWorkspace') }}</strong>
                <span id="workspace-delete-help">{{ deletionHelp }}</span>
              </div>
              <UiButton
                variant="danger" type="button" aria-describedby="workspace-delete-help"
                :disabled="dismissBlocked || deletionBlocked" @click="keepFocusThrough(closeWorkspace)"
              >{{ t('workspaceEditor.deleteWorkspace') }}</UiButton>
            </div>
          </section>
          </div>
          <div v-show="shows('access')" class="workspace-editor-access">
          <h3 class="workspace-editor-group">{{ t('workspaceEditor.agents') }}</h3>
          <section class="workspace-options">
            <UiSwitch
              v-model="agentAccess" :label="t('workspaceEditor.agentAccess')"
              :description="t('workspaceEditor.agentAccessDescription')" :disabled="dismissBlocked"
            />
          </section>
          <h3 id="workspace-websites" class="workspace-editor-group">{{ t('workspaceEditor.websites') }}</h3>
          <section class="workspace-site-access-section" aria-labelledby="workspace-websites">
            <label class="workspace-storage-choice">
              <input v-model="navigationMode" type="radio" name="workspace-navigation-mode" value="unrestricted" :disabled="dismissBlocked" />
              <span><strong>{{ t('workspaceEditor.unrestricted') }}</strong><small>{{ t('workspaceEditor.unrestrictedDescription') }}</small></span>
            </label>
            <label class="workspace-storage-choice">
              <input v-model="navigationMode" type="radio" name="workspace-navigation-mode" value="restricted" :disabled="dismissBlocked" />
              <span><strong>{{ t('workspaceEditor.restricted') }}</strong><small>{{ t('workspaceEditor.restrictedDescription') }}</small></span>
            </label>
            <div v-if="navigationMode === 'restricted'" class="workspace-navigation-rules">
              <label for="workspace-navigation-rules">{{ t('workspaceEditor.allowedSites') }}</label>
              <UiTextarea id="workspace-navigation-rules" v-model="navigationRulesText" rows="5" spellcheck="false" autocomplete="off" :placeholder="t('workspaceEditor.allowedSitesPlaceholder')" :disabled="dismissBlocked" />
              <small>{{ t('workspaceEditor.allowedSitesHelp') }}</small>
            </div>
            <details v-if="mode === 'edit'" class="workspace-navigation-audit">
              <summary>{{ t('workspaceEditor.blockedAttempts', { count: navigationAudit.length }) }}</summary>
              <p v-if="navigationAuditState === 'loading'">{{ t('workspaceEditor.auditLoading') }}</p>
              <p v-else-if="navigationAuditState === 'error'" class="error">{{ t('workspaceEditor.auditError') }}</p>
              <p v-else-if="!navigationAudit.length">{{ t('workspaceEditor.auditEmpty') }}</p>
              <ol v-else>
                <li v-for="entry in navigationAudit" :key="entry.id"><strong>{{ entry.targetOrigin }}</strong><span>{{ formatAuditTime(entry.timestamp) }} · {{ auditReasonLabel(entry.reason) }} · {{ auditSourceLabel(entry.source) }}</span></li>
              </ol>
            </details>
          </section>
          </div>
          </template>
          <div v-if="mode === 'edit' && workspaceId" v-show="shows('activity')" class="workspace-editor-activity">
          <WorkspaceContinuityPanel :key="workspaceId" :workspace-id="workspaceId" :browser="templateBrowser" :disabled="dismissBlocked" />
          <HumanWaitingPanel :key="`waiting-${workspaceId}`" :workspace-id="workspaceId" :browser="templateBrowser" :disabled="dismissBlocked" />
          </div>
          <div v-if="mode !== 'create'" v-show="shows('data')" class="workspace-editor-data">
          <section v-if="mode === 'edit'" class="workspace-options">
            <div class="workspace-editor-row">
              <div><strong>{{ t('workspaceEditor.importRow') }}</strong><span>{{ t('workspaceEditor.importRowHelp') }}</span></div>
              <UiButton :disabled="dismissBlocked || !importDestination" @click="openImport(importDestination)">{{ t('workspaceEditor.importAction') }}</UiButton>
            </div>
          </section>
          <section class="workspace-storage-section">
            <div v-if="mode === 'transfer'" class="workspace-transfer-fields">
              <label for="browser-import-destination">{{ t('browserImport.destination') }}</label>
              <UiSelect id="browser-import-destination" v-model="importDestination" :disabled="dismissBlocked">
                <option value="" disabled>{{ t('workspaceEditor.chooseWorkspace') }}</option>
                <option v-for="group in availableWorkspaces" :key="group.id" :value="group.id">{{ group.name }}</option>
              </UiSelect>
              <UiButton :disabled="dismissBlocked || !importDestination" @click="openImport(importDestination)">{{ t('browserImport.action') }}</UiButton>
            </div>
            <div class="workspace-storage-heading"><IconDatabase aria-hidden="true" /><div><strong>{{ t('workspaceEditor.browserData') }}</strong><span>{{ t('workspaceEditor.browserDataDescription') }}</span></div></div>
            <div class="workspace-transfer-fields">
              <label for="workspace-transfer-source">{{ t('workspaceEditor.sourceWorkspace') }}</label>
              <UiSelect id="workspace-transfer-source" v-model="sourceWorkspaceId" :disabled="dismissBlocked">
                <option value="" disabled>{{ t('workspaceEditor.chooseWorkspace') }}</option>
                <option v-for="group in availableWorkspaces" :key="group.id" :value="group.id">{{ group.name }}{{ group.archived ? ` · ${t('workspaceEditor.archived')}` : '' }}</option>
              </UiSelect>
              <label for="workspace-transfer-target">{{ t('workspaceEditor.targetWorkspace') }}</label>
              <UiSelect id="workspace-transfer-target" v-model="targetWorkspaceId" :disabled="dismissBlocked">
                <option v-for="group in targetWorkspaces" :key="group.id" :value="group.id" :disabled="group.id === sourceWorkspaceId">{{ group.name }}{{ group.archived ? ` · ${t('workspaceEditor.archived')}` : '' }}</option>
              </UiSelect>
            </div>
            <div class="workspace-transfer-direction" role="radiogroup" :aria-label="t('workspaceEditor.transferMode')">
              <label><input v-model="transferMode" type="radio" name="workspace-transfer-mode" value="copy" :disabled="dismissBlocked" /><span>{{ t('workspaceEditor.copy') }}</span></label>
              <label><input v-model="transferMode" type="radio" name="workspace-transfer-mode" value="move" :disabled="dismissBlocked" /><span>{{ t('workspaceEditor.move') }}</span></label>
            </div>
            <p class="workspace-transfer-help">{{ t(transferMode === 'move' ? 'workspaceEditor.moveDescription' : 'workspaceEditor.copyDescription') }}</p>
            <p v-if="transferMode === 'move' && (!sourceArchived || !targetArchived)" class="workspace-transfer-help" role="status">{{ t('workspaceEditor.archiveBeforeMove') }}</p>
            <p class="workspace-transfer-help">{{ t('workspaceEditor.overwriteDescription') }}</p>
            <div class="workspace-origin-picker">
              <div><strong>{{ t('workspaceEditor.websites') }}</strong><UiButton size="small" variant="ghost" type="button" :disabled="dismissBlocked" @click="toggleAllOrigins">{{ selectedOrigins.length === originOptions.length ? t('workspaceEditor.clear') : t('workspaceEditor.selectAll') }}</UiButton></div>
              <p v-if="storageState === 'loading'">{{ t('workspaceEditor.loading') }}</p>
              <p v-else-if="!originOptions.length">{{ t('workspaceEditor.noSourceOrigins') }}</p>
              <label v-for="origin in originOptions" :key="origin"><input v-model="selectedOrigins" type="checkbox" :value="origin" :disabled="dismissBlocked" /><span>{{ origin }}</span></label>
            </div>
            <UiButton class="workspace-transfer-button" type="button" :disabled="transferDisabled" @click="keepFocusThrough(transferStorage)"><IconSwapHoriz aria-hidden="true" /> {{ storageState === 'saving' ? pendingMessage : t(transferMode === 'move' ? 'workspaceEditor.moveSelected' : 'workspaceEditor.copySelected') }}</UiButton>
            <UiButton v-if="storageState === 'error'" type="button" :disabled="dismissBlocked" @click="loadOrigins()">{{ t('workspaceEditor.reloadOrigins') }}</UiButton>
            <output v-if="storageMessage" :class="{ error: storageState === 'error', warning: storageState === 'warning' }" role="status">{{ storageMessage }}</output>
          </section>
          </div>
        </div>
        </component>
        <output v-if="error && !importTarget && !templateView" class="workspace-editor-error" role="alert">{{ error }}</output>
        <footer v-if="!importTarget">
          <span v-if="footerNote" class="workspace-editor-note" role="status">{{ footerNote }}</span>
          <UiButton type="button" :disabled="dismissBlocked || templateBusy || importBusy" @click="close">
            {{ templateView || mode === 'transfer' ? t('common.close') : t('workspaceEditor.cancel') }}
          </UiButton>
          <UiButton v-if="form" variant="primary" class="primary" type="submit" :disabled="saveDisabled">
            <IconProgress v-if="actionPending" class="state-spinner" aria-hidden="true" />
            {{ mode === 'create' ? t('workspaceEditor.create') : t('workspaceEditor.save') }}
          </UiButton>
        </footer>
      </form>
    </div>
  </UiOverlayTransition>
</template>
