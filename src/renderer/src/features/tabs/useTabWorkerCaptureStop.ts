import { ref, watch } from 'vue'
import { friendlyUiError } from '../../composables/useAppToastController.js'

interface TabWorkerCaptureStopOptions {
  /** The tabs whose worker is being captured now. */
  capturingTabIds: () => string[]
  stop: (tabId: string) => Promise<unknown>
}

/** Stops a tab's worker capture from its Stop button, and keeps the reason when that failed. */
export function useTabWorkerCaptureStop({ capturingTabIds, stop }: TabWorkerCaptureStopOptions) {
  /** Why stopping a tab's worker capture failed, shown on that tab's Stop button until a stop works or the capture ends. */
  const workerCaptureErrors = ref(new Map<string, string>())
  watch(capturingTabIds, (capturing) => {
    for (const tabId of workerCaptureErrors.value.keys()) if (!capturing.includes(tabId)) workerCaptureErrors.value.delete(tabId)
  })
  async function stopWorkerCapture(tabId: string): Promise<void> {
    workerCaptureErrors.value.delete(tabId)
    try {
      await stop(tabId)
    } catch (error) {
      if (capturingTabIds().includes(tabId)) workerCaptureErrors.value.set(tabId, friendlyUiError(error, ''))
    }
  }

  return { workerCaptureErrors, stopWorkerCapture }
}
