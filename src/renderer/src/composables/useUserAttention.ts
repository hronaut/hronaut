import { ref } from 'vue'
import { resolveDetachedPanelId } from '../detached-panel-window.js'
import type { HronautApi, UserAttentionRequest } from '../../../shared/types.js'

/**
 * What an agent is waiting on the person for, if anything. Changes arrive as events; the first read fills in only
 * when no change has arrived since it was asked, so a late answer never replaces a newer request.
 */
export function useUserAttention(browser: Pick<HronautApi, 'getUserAttention' | 'onUserAttentionChanged'>) {
  const request = ref<UserAttentionRequest | null>(null)
  let revision = 0
  const dispose = browser.onUserAttentionChanged((next) => {
    revision += 1
    request.value = next
  })
  const initialRevision = revision
  // Main answers only the main window; a detached panel's window never shows the request.
  if (!resolveDetachedPanelId(window.location.search)) void browser.getUserAttention().then((initial) => {
    if (revision === initialRevision) request.value = initial
  })
  return { request, dispose }
}
