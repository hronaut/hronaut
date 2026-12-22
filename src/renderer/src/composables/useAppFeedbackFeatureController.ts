import type { ResolvedThemeName } from '../../../shared/theme'
import type { HronautToastOverlayApi } from '../../../shared/toast-overlay'
import { useAppToastController } from './useAppToastController'
import { useShellFeedbackController, type ShellFeedbackControllerOptions } from './useShellFeedbackController'
import { shellToastFocusedPart, useToastOverlay } from './useToastOverlay'
import { useUndoToasts, type UndoToastsOptions } from './useUndoToasts'

export interface AppFeedbackFeatureControllerOptions {
  browser: ShellFeedbackControllerOptions['browser'] & UndoToastsOptions['browser']
  /** Main draws toasts at the bottom of the page area, clear of tabs and the toolbar; undefined in the panel window, which keeps its own. */
  toastOverlay: HronautToastOverlayApi | undefined
  theme: () => ResolvedThemeName
  translate: (key: string, parameters?: Record<string, unknown>, plural?: number) => string
}

/** What the shell tells the person about its actions: toasts, their Undo offers, and the errors features report. */
export function useAppFeedbackFeatureController(options: AppFeedbackFeatureControllerOptions) {
  const { browser, translate } = options
  const toastController = useAppToastController()
  const undoToasts = useUndoToasts({ browser, toasts: toastController, translate })
  const feedback = useShellFeedbackController({ browser, translate, showToast: toastController.show })
  const overlay = useToastOverlay({
    api: options.toastOverlay,
    toasts: toastController.toasts,
    controller: toastController,
    theme: options.theme,
    focusedPart: () => shellToastFocusedPart(document.activeElement)
  })

  function dispose(): void {
    undoToasts.dispose()
    toastController.dispose()
  }

  return {
    toasts: toastController.toasts,
    toastsMirrored: overlay.mirrored,
    toastHandlers: {
      dismiss: toastController.dismiss,
      retain: toastController.retain,
      release: toastController.release,
      act: toastController.act,
      focusPart: overlay.focusChanged
    },
    showToast: toastController.show,
    ...feedback,
    dispose
  }
}
