import { shallowRef } from 'vue'
import { resolveDetachedPanelId } from '../detached-panel-window.js'
import type { HronautApi, UserAttentionRequest } from '../../../shared/types.js'

/**
 * What agents are waiting on the person for, oldest first. Changes arrive as events; the first read fills in only
 * when no change has arrived since it was asked, so a late answer never replaces a newer request.
 */
export function useUserAttention(browser: Pick<HronautApi, 'getUserAttentions' | 'onUserAttentionsChanged'>) {
  const requests = shallowRef<readonly UserAttentionRequest[]>([])
  let revision = 0
  const dispose = browser.onUserAttentionsChanged((next) => {
    revision += 1
    requests.value = next
  })
  const initialRevision = revision
  // Main answers only the main window; a detached panel's window never shows requests.
  if (!resolveDetachedPanelId(window.location.search)) void browser.getUserAttentions().then((initial) => {
    if (revision === initialRevision) requests.value = initial
  })
  return { requests, dispose }
}
