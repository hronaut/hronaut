import type { HronautTrustedDialogsApi } from '../../../shared/trusted-dialogs'
import type { HronautWalletsApi } from '../../../shared/types'
import { useQrCodeDialogController, type QrCodeDialogControllerOptions } from '../features/qr-code/useQrCodeDialogController'
import { useTaskManagerController, type TaskManagerControllerOptions } from '../features/task-manager/useTaskManagerController'
import { useTrustedDialogController } from '../trusted-dialogs/useTrustedDialogController'
import { friendlyUiError } from './useAppToastController'

export interface AppDialogsFeatureControllerOptions {
  browser: QrCodeDialogControllerOptions['api']
  taskManagerApi: TaskManagerControllerOptions['api']
  trustedDialogsApi: HronautTrustedDialogsApi | undefined
  walletsApi: Pick<HronautWalletsApi, 'onRecoveryPhrase'>
  tabIds: QrCodeDialogControllerOptions['tabIds']
  /** Closes what a dialog would cover or fight for focus. */
  beforeOpen: () => void
  translate: (key: string) => string
}

/** The dialogs that stand on their own over the page: Task manager, QR code, and main's own questions. */
export function useAppDialogsFeatureController(options: AppDialogsFeatureControllerOptions) {
  const { beforeOpen, translate } = options
  const taskManagerController = useTaskManagerController({
    api: options.taskManagerApi,
    beforeOpen,
    formatError: (error) => friendlyUiError(error, translate('taskManager.unavailable'))
  })
  const qrCodeController = useQrCodeDialogController({
    api: options.browser,
    tabIds: options.tabIds,
    beforeOpen,
    formatError: (error) => friendlyUiError(error, translate('native.errors.actionFailed'))
  })
  // Main's own questions, such as a website's permission request, drawn over the page instead of a system dialog.
  const trustedDialogController = useTrustedDialogController(options.trustedDialogsApi, options.walletsApi)

  function dispose(): void {
    taskManagerController.dispose()
    trustedDialogController.dispose()
  }

  return { taskManagerController, qrCodeController, trustedDialogController, dispose }
}

export type AppDialogsFeatureController = ReturnType<typeof useAppDialogsFeatureController>
