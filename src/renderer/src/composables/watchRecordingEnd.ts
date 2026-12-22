import { watch } from 'vue'
import type { BrowserTabState } from '../../../shared/types.js'

/**
 * Runs `ended` when the active tab's recording is over: it left the tab's state, or it was cut off so soon after it
 * began that no state ever showed it.
 */
export function watchRecordingEnd(
  activeTab: () => BrowserTabState | undefined,
  recording: 'codeCoverageRecording' | 'cpuProfileRecording' | 'memoryAllocationRecording',
  ended: () => void
): () => void {
  return watch(
    () => [activeTab()?.[recording]?.startedAt, activeTab()?.profilingRecordingsCutOff] as const,
    ([startedAt, cutOff], [previousStartedAt, previousCutOff]) => {
      if (!startedAt && (previousStartedAt || cutOff !== previousCutOff)) ended()
    }
  )
}
