<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IconArrowBack from '~icons/material-symbols/arrow-back-rounded'
import IconChevron from '~icons/material-symbols/chevron-right-rounded'
import IconClose from '~icons/material-symbols/close-rounded'
import IconProgress from '~icons/material-symbols/progress-activity-rounded'
import type { BrowserState } from '../../../../shared/types.js'
import BrowserImportPanel from '../../components/BrowserImportPanel.vue'
import { useModalDialogFocus } from '../../composables/useModalDialogFocus.js'
import { confirmAction } from '../../confirm-action.js'
import UiButton from '../../ui/UiButton.vue'
import UiIconButton from '../../ui/UiIconButton.vue'
import UiNotice from '../../ui/UiNotice.vue'
import UiOverlayTransition from '../../ui/UiOverlayTransition.vue'
import UiSegmentedControl from '../../ui/UiSegmentedControl.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSwitch from '../../ui/UiSwitch.vue'
import HumanWaitingPanel from './HumanWaitingPanel.vue'
import WorkspaceContinuityPanel from './WorkspaceContinuityPanel.vue'
import WorkspaceIdentity from './WorkspaceIdentity.vue'
import WorkspaceSiteList from './WorkspaceSiteList.vue'
import WorkspaceTemplatePanel from './WorkspaceTemplatePanel.vue'
import WorkspaceWebsites from './WorkspaceWebsites.vue'
import { useWorkspaceEditorController } from './useWorkspaceEditorController.js'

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
const importBusy = ref(false)
const templateView = ref(false)
const templateBusy = ref(false)
const browser = window.hronaut
// Cookies are read only from browsers on Linux.
const canImport = (window.hronautShell?.windowChrome.platform ?? 'linux') === 'linux'
/** What the dialog shows of an open workspace: its own screen, or a page opened from it with a way back. */
const page = ref<'workspace' | 'copy' | 'decisions'>('workspace')
/** The workspace Back returns to from an import started on its screen. */
const importFrom = ref<string | null>(null)
const decisionsWaiting = ref(0)
const agentsSuspended = ref(false)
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
  siteOptions,
  selectedSites,
  storageState,
  storageMessage,
  transferProgress,
  reloadableTabs,
  actionState,
  actionPending,
  navigationMode,
  websites,
  navigationAudit,
  navigationAuditState,
  dismissBlocked,
  saveDisabled,
  changesSaved,
  openExisting: openExistingEditor,
  openNew: openNewEditor,
  openTransfer: openTransferEditor,
  close: closeEditor,
  create,
  commit,
  limitWebsites,
  addWebsites,
  removeWebsite,
  transferStorage,
  reloadTabs,
  closeWorkspace,
  loadSites,
  dispose
} = useWorkspaceEditorController({
  state: computed(() => props.readState()),
  open,
  browser,
  syncState: props.syncState,
  translate: (message, parameters) => t(message, parameters ?? {}),
  formatNumber: props.formatNumber,
  confirm: confirmAction,
  canPresent: () => props.canPresent
})

const workspaceName = (id: string | null): string => availableWorkspaces.value.find(group => group.id === id)?.name ?? ''
const deletionBlocked = computed(() => deletionProtected.value || props.readState().mcpTabGroups.some(group => group.id === workspaceId.value && group.deletionProtected))
const busy = computed(() => dismissBlocked.value || templateBusy.value || importBusy.value)
const form = computed(() => !importTarget.value && !templateView.value && mode.value !== 'transfer')
const home = computed(() => form.value && page.value === 'workspace')
const copying = computed(() => !importTarget.value && !templateView.value && (mode.value === 'transfer' || page.value === 'copy'))
const back = computed(() => importTarget.value ? importFrom.value !== null : form.value && page.value !== 'workspace')
const heading = computed(() => {
  if (importTarget.value) return t('browserImport.title', { name: workspaceName(importTarget.value) })
  if (templateView.value) return t('workspaceTemplates.title')
  if (copying.value) return t(transferMode.value === 'move' ? 'workspaceEditor.moveTitle' : 'workspaceEditor.copyTitle')
  return t('workspaceEditor.decisions')
})
const shownInSidebar = computed({ get: () => !hiddenFromSidebar.value, set: value => { hiddenFromSidebar.value = !value } })
const copyNote = computed(() => {
  if (storageMessage.value || !siteOptions.value.length) return storageMessage.value
  return t('workspaceEditor.selectedWebsites', { count: props.formatNumber(selectedSites.value.length), total: props.formatNumber(siteOptions.value.length) })
})
const decisionsHelp = computed(() => {
  if (agentsSuspended.value) return t('workspaceEditor.agentsSuspended')
  return t(decisionsWaiting.value ? 'workspaceEditor.decisionsWaiting' : 'workspaceEditor.decisionsNone')
})

const pendingMessage = computed(() => {
  if (actionState.value === 'closing') return t('workspaceEditor.closing')
  if (actionState.value === 'saving') {
    return mode.value === 'create' ? t('workspaceEditor.creating') : t('workspaceEditor.saving')
  }
  if (storageState.value !== 'saving') return ''
  return t(transferMode.value === 'move' ? 'workspaceEditor.moving' : 'workspaceEditor.copying')
})

/** How much of a copy is done; short ones never show it. */
const pendingProgress = computed(() => {
  const copies = storageState.value === 'saving' || (actionState.value === 'saving' && mode.value === 'create')
  return copies && transferProgress.value > 0 ? new Intl.NumberFormat(locale.value, { style: 'percent' }).format(transferProgress.value) : ''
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

/** Saves a choice at once in an open workspace; a new one keeps it for Create. */
function changed(): void { if (mode.value === 'edit') void commit() }
function chooseAnyWebsite(): void { navigationMode.value = 'unrestricted'; changed() }
function submit(): void {
  if (importTarget.value || templateView.value) return
  if (copying.value) void keepFocusThrough(transferStorage)
  else if (mode.value === 'create') void keepFocusThrough(create)
  else changed()
}

/** Shows another page of the open workspace, with the focus on it: the control that opened it is gone. */
async function show(next: typeof page.value): Promise<void> {
  page.value = next
  await nextTick()
  panel.value?.focus({ preventScroll: true })
}

async function goBack(): Promise<void> {
  const origin = importTarget.value ? importFrom.value : null
  if (!origin) return show('workspace')
  await openExisting(origin)
  await nextTick()
  panel.value?.focus({ preventScroll: true })
}

async function openAt(id: string, next: typeof page.value): Promise<void> {
  if (busy.value) return
  importTarget.value = null
  templateView.value = false
  page.value = next
  decisionsWaiting.value = 0
  agentsSuspended.value = false
  await openExistingEditor(id)
}
async function openExisting(id: string): Promise<void> { await openAt(id, 'workspace') }
/** Opens the workspace on copying sign-ins into it from another one. */
async function openCopy(id: string): Promise<void> { await openAt(id, 'copy') }
/**
 * Opens the workspace on its decisions, as an agent card's Review the decision does. The dialog takes focus as soon
 * as it shows this workspace, not once its lists load, so a late load never takes focus from what you did meanwhile;
 * an open that never showed it changes nothing.
 */
async function openDecisions(id: string): Promise<void> {
  const stop = watch([open, workspaceId], ([visible, shown]) => {
    if (!visible || shown !== id) return
    stop()
    if (!panel.value?.contains(document.activeElement)) panel.value?.focus({ preventScroll: true })
  }, { flush: 'post' })
  try {
    await openAt(id, 'decisions')
  } finally {
    stop()
  }
}
async function openNew(): Promise<void> {
  if (busy.value) return
  importTarget.value = null
  templateView.value = false
  page.value = 'workspace'
  await openNewEditor()
}
async function openTransfer(sourceWorkspaceId?: string): Promise<void> {
  if (busy.value) return
  importTarget.value = null
  templateView.value = false
  await openTransferEditor(sourceWorkspaceId)
}

async function openImport(id: string, from: string | null = null): Promise<void> {
  if (busy.value || !props.canPresent) return
  if (!(await closeEditor())) return
  templateView.value = false
  importFrom.value = from
  importTarget.value = id
  open.value = true
}
async function openTemplates(): Promise<void> {
  if (busy.value || !props.canPresent) return
  if (!(await closeEditor())) return
  importTarget.value = null
  templateView.value = true
  open.value = true
}
defineExpose({ openImport, openExisting, openCopy, openDecisions, openNew, openTransfer, openTemplates, close })
onBeforeUnmount(dispose)
</script>

<template>
  <UiOverlayTransition>
    <div v-if="open" class="tab-group-editor-overlay">
      <form
        ref="panel"
        class="tab-group-editor workspace-editor"
        tabindex="-1"
        :class="{ 'workspace-editor--import': importTarget }"
        role="dialog"
        aria-modal="true"
        :aria-label="home ? t(mode === 'create' ? 'workspaceEditor.create' : 'workspaceEditor.edit') : undefined"
        :aria-labelledby="home ? undefined : 'tab-group-editor-title'"
        :aria-busy="busy"
        @submit.prevent="submit"
      >
        <header>
          <WorkspaceIdentity
            v-if="home" v-model:name="name" v-model:description="description" v-model:color="color" :disabled="dismissBlocked"
            @commit="changed"
          />
          <template v-else>
            <UiIconButton
              v-if="back" class="workspace-editor-back" :label="t('workspaceEditor.back')" :disabled="busy" @click="goBack"
            ><IconArrowBack aria-hidden="true" /></UiIconButton>
            <h2 id="tab-group-editor-title">{{ heading }}</h2>
          </template>
          <div class="workspace-editor-header-actions">
            <span
              v-if="pendingMessage" class="workspace-editor-pending" role="status"
            ><IconProgress class="state-spinner" aria-hidden="true" />{{ pendingMessage }}<span v-if="pendingProgress" aria-hidden="true">{{ pendingProgress }}</span></span>
            <span v-else-if="home && changesSaved" class="workspace-editor-pending" role="status">{{ t('workspaceEditor.saved') }}</span>
            <UiButton
              appearance="application" class="panel-close" :aria-label="t('workspaceEditor.close')" :disabled="busy"
              @click="close"
            ><IconClose aria-hidden="true" /></UiButton>
          </div>
        </header>
        <UiNotice v-if="error && !importTarget && !templateView" class="workspace-editor-error" tone="danger" role="alert">{{ error }}</UiNotice>

        <BrowserImportPanel
          v-if="importTarget" :key="importTarget" :workspace-id="importTarget" :state="readState()" :browser="browser"
          :sync-state="syncState" @busy="importBusy = $event" @close="close"
        />
        <WorkspaceTemplatePanel v-else-if="templateView" :state="readState()" :browser="browser" :sync-state="syncState" @busy="templateBusy = $event" />

        <div v-else-if="copying" class="workspace-editor-body">
          <div class="workspace-row">
            <label class="workspace-row__copy" for="workspace-transfer-source"><strong>{{ t('workspaceEditor.from') }}</strong></label>
            <UiSelect id="workspace-transfer-source" v-model="sourceWorkspaceId" :disabled="dismissBlocked">
              <option value="" disabled>{{ t('workspaceEditor.chooseWorkspace') }}</option>
              <option
                v-for="group in availableWorkspaces" :key="group.id" :value="group.id"
                :disabled="mode === 'edit' && group.id === workspaceId"
              >{{ group.name }}{{ group.archived ? ` · ${t('workspaceEditor.archived')}` : '' }}</option>
            </UiSelect>
          </div>
          <div class="workspace-row">
            <label class="workspace-row__copy" :for="mode === 'transfer' ? 'workspace-transfer-target' : undefined"><strong>{{ t('workspaceEditor.to') }}</strong></label>
            <UiSelect v-if="mode === 'transfer'" id="workspace-transfer-target" v-model="targetWorkspaceId" :disabled="dismissBlocked">
              <option
                v-for="group in targetWorkspaces" :key="group.id" :value="group.id" :disabled="group.id === sourceWorkspaceId"
              >{{ group.name }}{{ group.archived ? ` · ${t('workspaceEditor.archived')}` : '' }}</option>
            </UiSelect>
            <span v-else class="workspace-row__value">{{ workspaceName(workspaceId) }}</span>
          </div>
          <div v-if="mode === 'transfer'" class="workspace-row">
            <div class="workspace-row__copy">
              <strong>{{ t('workspaceEditor.transferMode') }}</strong>
              <small>{{ t(transferMode === 'move' ? 'workspaceEditor.moveDescription' : 'workspaceEditor.copyDescription') }}</small>
              <small v-if="transferMode === 'move' && (!sourceArchived || !targetArchived)" role="status">{{ t('workspaceEditor.archiveBeforeMove') }}</small>
            </div>
            <UiSegmentedControl
              :model-value="transferMode" :label="t('workspaceEditor.transferMode')" :disabled="dismissBlocked"
              :options="[{ value: 'copy', label: t('workspaceEditor.copy') }, { value: 'move', label: t('workspaceEditor.move') }]"
              @update:model-value="transferMode = $event === 'move' ? 'move' : 'copy'"
            />
          </div>
          <WorkspaceSiteList
            v-model="selectedSites" :sites="siteOptions" :loading="storageState === 'loading'" :disabled="dismissBlocked"
          />
          <p class="workspace-editor-help">{{ t('workspaceEditor.overwriteDescription') }}</p>
          <div v-if="mode === 'transfer' && canImport" class="workspace-row">
            <div class="workspace-row__copy"><strong>{{ t('workspaceEditor.importRow') }}</strong><small>{{ t('workspaceEditor.importRowHelp') }}</small></div>
            <UiButton :disabled="dismissBlocked || !targetWorkspaceId" @click="openImport(targetWorkspaceId)">{{ t('workspaceEditor.fromBrowser') }}</UiButton>
          </div>
        </div>

        <div v-else v-show="page === 'workspace'" class="workspace-editor-body">
          <UiButton
            v-if="mode === 'edit' && (decisionsWaiting || agentsSuspended)" appearance="application" class="workspace-attention"
            @click="show('decisions')"
          >
            <strong>{{ decisionsHelp }}</strong><span>{{ t('workspaceEditor.review') }}</span>
          </UiButton>
          <section v-if="mode === 'create'" class="workspace-row" :aria-label="t('workspaceEditor.signIns')">
            <div class="workspace-row__copy"><strong>{{ t('workspaceEditor.signIns') }}</strong><small>{{ t(storageMode === 'scratch' ? 'workspaceEditor.startEmptyHelp' : 'workspaceEditor.startCopyHelp') }}</small></div>
            <UiSegmentedControl
              :model-value="storageMode" :label="t('workspaceEditor.signIns')" :disabled="dismissBlocked"
              :options="[{ value: 'scratch', label: t('workspaceEditor.startEmpty') }, { value: 'fork-workspace', label: t('workspaceEditor.startCopy'), disabled: !availableWorkspaces.length }]"
              @update:model-value="storageMode = $event === 'scratch' ? 'scratch' : 'fork-workspace'"
            />
            <div v-if="storageMode !== 'scratch'" class="workspace-row__more">
              <UiSelect id="workspace-fork-source" v-model="sourceWorkspaceId" :aria-label="t('workspaceEditor.from')" :disabled="dismissBlocked">
                <option
                  v-for="group in availableWorkspaces" :key="group.id" :value="group.id"
                >{{ group.name }}{{ group.archived ? ` · ${t('workspaceEditor.archived')}` : '' }}</option>
              </UiSelect>
              <p v-if="storageState === 'error'" class="error" role="alert">{{ storageMessage }}</p>
              <WorkspaceSiteList
                v-else v-model="selectedSites" :sites="siteOptions" :loading="storageState === 'loading'"
                :disabled="dismissBlocked"
              />
            </div>
          </section>
          <component :is="mode === 'create' ? 'details' : 'div'" class="workspace-options">
            <summary v-if="mode === 'create'" class="workspace-row"><strong>{{ t('workspaceEditor.moreOptions') }}</strong><IconChevron aria-hidden="true" /></summary>
            <section class="workspace-row" :aria-label="t('workspaceEditor.agents')">
              <div class="workspace-row__copy"><strong>{{ t('workspaceEditor.agents') }}</strong><small>{{ t(agentAccess ? 'workspaceEditor.agentsHereHelp' : 'workspaceEditor.agentsCopyHelp') }}</small></div>
              <UiSegmentedControl
                :model-value="agentAccess ? 'here' : 'copy'" :label="t('workspaceEditor.agents')" :disabled="dismissBlocked"
                :options="[{ value: 'here', label: t('workspaceEditor.agentsHere') }, { value: 'copy', label: t('workspaceEditor.agentsCopy') }]"
                @update:model-value="agentAccess = $event === 'here'; changed()"
              />
            </section>
            <WorkspaceWebsites
              :mode="navigationMode" :websites="websites" :disabled="dismissBlocked"
              :blocked="navigationAudit" :blocked-failed="navigationAuditState === 'error'"
              @any="chooseAnyWebsite" @limit="limitWebsites(); changed()" @add="addWebsites($event); changed()" @remove="removeWebsite($event); changed()"
            />
            <section v-if="mode === 'edit'" class="workspace-row" :aria-label="t('workspaceEditor.signIns')">
              <div class="workspace-row__copy"><strong>{{ t('workspaceEditor.signIns') }}</strong><small>{{ t('workspaceEditor.signInsHelp') }}</small></div>
              <div class="workspace-row__actions">
                <UiButton
                  v-if="canImport" :disabled="dismissBlocked" @click="openImport(workspaceId!, workspaceId)"
                >{{ t('workspaceEditor.fromBrowser') }}</UiButton>
                <UiButton :disabled="dismissBlocked || availableWorkspaces.length < 2" @click="show('copy')">{{ t('workspaceEditor.fromWorkspace') }}</UiButton>
              </div>
            </section>
            <UiSwitch
              v-model="shownInSidebar" class="workspace-row" :label="t('workspaceEditor.showInSidebar')"
              :description="t('workspaceEditor.showInSidebarHelp')" :disabled="dismissBlocked" @update:model-value="changed"
            />
            <UiSwitch
              v-model="deletionProtected" class="workspace-row" :label="t('workspaceLibrary.protectDeletion')"
              :description="t('workspaceLibrary.protectionDescription')" :disabled="dismissBlocked" @update:model-value="changed"
             
            />
          </component>
          <template v-if="mode === 'edit'">
            <UiButton
              v-if="!decisionsWaiting && !agentsSuspended" appearance="application" class="workspace-row workspace-row--link"
              @click="show('decisions')"
            >
              <span class="workspace-row__copy"><strong>{{ t('workspaceEditor.decisions') }}</strong><small>{{ decisionsHelp }}</small></span><IconChevron aria-hidden="true" />
            </UiButton>
            <section class="workspace-row workspace-danger-zone" :aria-label="t('workspaceEditor.deleteWorkspace')">
              <div class="workspace-row__copy"><strong>{{ t('workspaceEditor.deleteWorkspace') }}</strong><small id="workspace-delete-help">{{ t(deletionBlocked ? 'workspaceEditor.deleteProtected' : 'workspaceEditor.closeDescription') }}</small></div>
              <UiButton
                variant="danger" :aria-label="t('workspaceEditor.deleteWorkspace')" aria-describedby="workspace-delete-help"
                :disabled="dismissBlocked || deletionBlocked" @click="keepFocusThrough(closeWorkspace)"
              >{{ t('workspaceEditor.deleteAction') }}</UiButton>
            </section>
          </template>
        </div>
        <div v-if="form && mode === 'edit' && workspaceId" v-show="page === 'decisions'" class="workspace-editor-body">
          <WorkspaceContinuityPanel
            :key="workspaceId" :workspace-id="workspaceId" :browser="browser" :disabled="dismissBlocked"
            @suspended="agentsSuspended = $event"
          />
          <HumanWaitingPanel
            :key="`waiting-${workspaceId}`" :workspace-id="workspaceId" :browser="browser" :disabled="dismissBlocked"
            @waiting="decisionsWaiting = $event"
          />
        </div>

        <footer v-if="copying || (home && mode === 'create')">
          <output v-if="copying" class="workspace-editor-note" :class="storageState" role="status">{{ copyNote }}</output>
          <UiButton
            v-if="copying && storageState === 'error'" :disabled="dismissBlocked" @click="loadSites()"
          >{{ t('workspaceEditor.reloadOrigins') }}</UiButton>
          <UiButton
            v-if="copying && reloadableTabs.length" :disabled="dismissBlocked" @click="keepFocusThrough(reloadTabs)"
          >{{ t('browserImport.reload', { count: reloadableTabs.length }, reloadableTabs.length) }}</UiButton>
          <UiButton
            v-if="copying" class="workspace-transfer-button" variant="primary" type="submit" :disabled="transferDisabled"
          >{{ t(transferMode === 'move' ? 'workspaceEditor.move' : 'workspaceEditor.copy') }}</UiButton>
          <UiButton v-else class="primary" variant="primary" type="submit" :disabled="saveDisabled">
            <IconProgress v-if="actionPending" class="state-spinner" aria-hidden="true" />{{ t('workspaceEditor.create') }}
          </UiButton>
        </footer>
      </form>
    </div>
  </UiOverlayTransition>
</template>
