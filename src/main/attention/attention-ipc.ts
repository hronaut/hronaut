import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import type { McpHttpServer } from '../mcp/server.js'
import type { TakeOverOffers } from '../agents/take-over-offers.js'
import type { UserAttentionLifecycle } from './user-attention-lifecycle.js'
import { findAttention, type UserAttentionState } from './open-attention.js'
import type { UserAttentionRequest } from '../../shared/types.js'
import { ATTENTION_IPC } from '../../shared/ipc/attention.js'

interface AttentionIpcHost {
  /** Admits only the main window's shell document, not a detached panel window. */
  assertMainShellSender: SenderCheck
  /** The open requests as the shell shows them. */
  shellUserAttentions(): UserAttentionRequest[]
  /** The requests open now. */
  userAttention: UserAttentionState
  userAttentionLifecycle(): Pick<UserAttentionLifecycle, 'answer'>
  mcpServer(): Pick<McpHttpServer, 'recordAgentAnswer'> | null
  /** Ends an open request. */
  endUserAttention(id: string, disposition?: 'acknowledged' | 'dismissed'): void
  takeOvers(): Pick<TakeOverOffers, 'resolvedOn'>
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerAttentionIpc(ipcMain: Pick<TypedIpcMain, 'handle'>, host: AttentionIpcHost): void {
  ipcMain.handle(ATTENTION_IPC.get, host.assertMainShellSender, () => {
    return host.shellUserAttentions()
  })
  ipcMain.handle(ATTENTION_IPC.answer, host.assertMainShellSender, (_event, id: unknown, answer: unknown) => {
    if (typeof id !== 'string' || id.length > 128 || (answer !== 'resolved' && answer !== 'skipped' && answer !== 'dismissed')) {
      throw new TypeError('Invalid attention answer')
    }
    // A card still open for a request that ended answers nothing. A decision is answered as a decision.
    const open = findAttention(host.userAttention, id)
    if (!open || open.decisionId) return false
    host.userAttentionLifecycle().answer(id, answer)
    host.mcpServer()?.recordAgentAnswer(id, answer === 'resolved' ? 'handedBack' : answer)
    host.endUserAttention(id, answer === 'dismissed' ? 'dismissed' : 'acknowledged')
    // Done, hand back on a tab the person took over also hands the tab back to its agents.
    if (answer === 'resolved') host.takeOvers().resolvedOn(open.request.tabId)
    return true
  })
}
