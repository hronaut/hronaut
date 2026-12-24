import { ATTENTION_IPC } from '../../shared/ipc/attention.js'
import type { HronautAttentionApi } from '../../shared/types.js'
import { invoke, subscribe } from './ipc.js'

/** window.hronaut's view of agents' requests for the person's attention. */
export const attentionApi: HronautAttentionApi = {
  getUserAttentions: () => invoke(ATTENTION_IPC.get),
  answerUserAttention: (id, answer) => invoke(ATTENTION_IPC.answer, id, answer),
  onUserAttentionsChanged: (listener) => subscribe(ATTENTION_IPC.changed, (requests) => listener(requests)),
  onUserAttentionRequested: (listener) => subscribe(ATTENTION_IPC.requested, () => listener())
}
