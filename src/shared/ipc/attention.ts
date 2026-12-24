import type { UserAttentionRequest } from '../types.js'
import type { EventChannel, InvokeChannel } from './channel.js'

/** Agents' requests for the person's attention, shown in the main window. */
export const ATTENTION_IPC = {
  /** Main window → main: the open requests as the shell shows them, oldest first. */
  get: 'attention:get' as InvokeChannel<[], UserAttentionRequest[]>,
  /**
   * Main window → main: answers an open plain request from its agent's card; false when it is no longer open. Skipped
   * tells the agent to go on without the person.
   */
  answer: 'attention:answer' as InvokeChannel<[id: string, answer: 'resolved' | 'skipped' | 'dismissed'], boolean>,
  /** Main → main window: the open requests changed. */
  changed: 'attention:changed' as EventChannel<[requests: UserAttentionRequest[]]>,
  /** Main → main window: an agent's new request has just opened. */
  requested: 'attention:requested' as EventChannel<[]>
} as const
