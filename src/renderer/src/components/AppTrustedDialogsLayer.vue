<script setup lang="ts">
import type { AppSettingsFeatureController } from '../composables/useAppSettingsFeatureController.js'
import type { HelpDialogController } from '../features/help/useHelpDialogController.js'
import TrustedDialog from '../trusted-dialogs/TrustedDialog.vue'
import TaskManagerDialog from '../features/task-manager/TaskManagerDialog.vue'
import QrCodeDialog from '../features/qr-code/QrCodeDialog.vue'
import type { AppDialogsFeatureController } from '../composables/useAppDialogsFeatureController.js'
import type { BrowserTabState } from '../../../shared/types.js'
import HelpDialog from '../features/help/HelpDialog.vue'
import SettingsDialog from '../features/settings/SettingsDialog.vue'
import WalletApprovalDialog from '../features/wallets/WalletApprovalDialog.vue'
import WhatsNewDialog from '../features/updates/WhatsNewDialog.vue'

const props = defineProps<{
  settingsController: AppSettingsFeatureController
  helpController: HelpDialogController
  dialogsController: AppDialogsFeatureController
  /** The detached panel window has no Task manager or QR code. */
  detachedWindow: boolean
  readTabs: () => readonly BrowserTabState[]
  workspaces: Array<{ id: string; name: string }>
  dataWorkspaces: Array<{ id: string; name: string; archived: boolean; tabCount: number; storageOriginCount: number }>
  formatBytes: (bytes: number) => string
  formatNumber: (value: number) => string
  formatDateTime: (value: Date | number | string) => string
  testSound: () => void
  reportSettingError: (error: unknown) => void
  openUrl: (url: string) => Promise<void>
  purchaseCommercialLicense: () => void
  openSupportSettings: () => void
  reportLayout: () => void
}>()
const emit = defineEmits<{
  manageWorkspace: [workspaceId: string]
  createWorkspace: []
  transferWorkspaceData: [workspaceId?: string]
}>()

const {
  searchSettingsController,
  downloadSettingsController,
  performanceSettingsController,
  mcpSettingsController,
  privacySettingsController,
  sitePermissionsController,
  credentialsController,
  updateSettingsController,
  releaseHistoryController,
  commercialLicenseController,
  settingsDialogController,
  walletsController
} = props.settingsController
// Main's own questions, such as a website's permission request, are drawn above every other dialog.
const { taskManagerController, qrCodeController, trustedDialogController } = props.dialogsController
const { state: updateState } = updateSettingsController
</script>

<template>
  <SettingsDialog
    :controller="settingsDialogController"
    :search-controller="searchSettingsController"
    :download-controller="downloadSettingsController"
    :performance-controller="performanceSettingsController"
    :mcp-controller="mcpSettingsController"
    :privacy-controller="privacySettingsController"
    :permissions-controller="sitePermissionsController"
    :credentials-controller="credentialsController"
    :update-controller="updateSettingsController"
    :release-history-controller="releaseHistoryController"
    :support-controller="commercialLicenseController"
    :wallets-controller="walletsController"
    :workspaces="workspaces"
    :data-workspaces="dataWorkspaces"
    :format-bytes="formatBytes"
    :format-number="formatNumber"
    :format-date-time="formatDateTime"
    :test-sound="testSound"
    :report-setting-error="reportSettingError"
    :open-url="openUrl"
    :purchase-commercial-license="purchaseCommercialLicense"
    @manage-workspace="emit('manageWorkspace', $event)"
    @create-workspace="emit('createWorkspace')"
    @transfer-workspace-data="emit('transferWorkspaceData', $event)"
  />
  <WalletApprovalDialog :controller="walletsController" :workspaces="workspaces" />
  <WhatsNewDialog
    :controller="releaseHistoryController"
    :open-url="openUrl"
    :report-layout="reportLayout"
  />
  <HelpDialog
    :controller="helpController"
    :current-version="updateState.currentVersion"
    :open-url="openUrl"
    :open-support-settings="openSupportSettings"
    :release-history-controller="releaseHistoryController"
    :report-layout="reportLayout"
  />
  <TrustedDialog :controller="trustedDialogController" />
  <TaskManagerDialog
    v-if="!detachedWindow"
    :controller="taskManagerController"
    :read-tabs="readTabs"
    :workspaces="workspaces"
    :format-bytes="formatBytes"
    :report-layout="reportLayout"
  />
  <QrCodeDialog
    v-if="!detachedWindow"
    :controller="qrCodeController"
    :report-layout="reportLayout"
  />
</template>
