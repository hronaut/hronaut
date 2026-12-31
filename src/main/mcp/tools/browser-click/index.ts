import { agentCursorIdentity } from '../../agent-presence.js'
import { browserClickSchema } from '../../browser-click-input.js'
import { textResult } from '../../tool-results.js'
import type { PostWriteRequest, PreWriteReconciliationRequest } from '../../tool-schemas.js'
import type { McpToolContext, WorkspaceToolCall } from '../tool-context.js'
import { type ClickSettlement, clickSettlement } from './click-settlement.js'
import { browserClickInputShape } from './input-shape.js'
import { requestsFromNowOn } from '../../../browser/network-inspection/requests-after-action.js'
import { pageChangesFromNowOn } from '../../../browser/page-snapshots/changes-after-action.js'
import { click } from '../../../browser/agent-page-actions/click.js'

type NotForThePage = 'postcondition' | 'reconciliation' | 'waitForRequestsMs' | 'reportChanges'

export function browserClickPageInput<T extends object>(input: T & Partial<Record<NotForThePage, unknown>>): Omit<T, NotForThePage> {
  const {
    postcondition: _postcondition, reconciliation: _reconciliation, waitForRequestsMs: _waitForRequestsMs, reportChanges: _reportChanges,
    ...pageInput
  } = input
  return pageInput
}

export function registerBrowserClick(context: McpToolContext): void {
  const { client, manager, registerWorkspaceTool, requireActiveCapabilityDispatch, tabTool } = context
  registerWorkspaceTool(
    'browser_click',
    { inputSchema: browserClickInputShape },
    tabTool('browser_click', async (input: {
      tabId?: string
      ref?: string
      selector?: string
      x?: number
      y?: number
      doubleClick?: boolean
      native?: boolean
      button?: 'left' | 'right'
      modifiers?: Array<'Shift' | 'Control' | 'Meta' | 'ControlOrMeta'>
      dialogAction?: 'accept' | 'dismiss'
      promptText?: string
      waitForRequestsMs?: number
      reportChanges?: boolean
      postcondition?: PostWriteRequest
      reconciliation?: PreWriteReconciliationRequest
    }, call: WorkspaceToolCall<ClickSettlement>) => {
      // Re-checks the call before each native input event.
      const validateNativeInput = (validateContext: () => void): void => {
        try {
          if (call.signal?.aborted) throw new Error('Native input cancelled; earlier input effects are not rolled back')
          call.requireCurrentTarget()
          call.requirePostWriteContext()
          validateContext()
          if (call.authorityRejection()) throw new Error('Native input authority changed; inspect fresh state before continuing. Earlier input effects are not rolled back')
        } catch (error) {
          // Preparation or an earlier click in a double-click may
          // already have effects. Never classify this as safe replay.
          call.rememberInputPolicy(error)
          call.setInvalidatedOutcome('outcome-unknown')
          throw error
        }
      }
      let pageChanged: Awaited<ReturnType<typeof pageChangesFromNowOn>> | undefined
      if (input.reportChanges && call.tabId) {
        // The report is what a snapshot shows, so the agent must be allowed to take one; if not, nothing is clicked.
        const scope = { workspaceId: call.workspaceId, tabId: call.tabId }
        requireActiveCapabilityDispatch('browser_snapshot', scope, scope)
        pageChanged = await pageChangesFromNowOn(manager, call.tabId)
      }
      const requestsSettled = input.waitForRequestsMs && call.tabId ? await requestsFromNowOn(manager, call.tabId) : undefined
      const result = await click(manager, browserClickPageInput(input), validateNativeInput,
        call.settlement.recordProgress, call.settlement.retainAuthority, agentCursorIdentity(client.name))
      if ((!requestsSettled && !pageChanged) || !result || typeof result !== 'object') return textResult(result)
      const requestsAfterClick = await requestsSettled?.(input.waitForRequestsMs!, call.signal)
      const changesAfterClick = await pageChanged?.()
      // The responses may have set cookies or opened another page, which the click itself led to.
      call.acceptOwnEffects('page')
      return textResult({ ...result, ...(requestsAfterClick ? { requestsAfterClick } : {}), ...(changesAfterClick ? { changesAfterClick } : {}) })
    }),
    {
      settlement: input => clickSettlement(manager, input.button === 'right'),
      preservesPresentation: input => input.button === 'right',
      postcondition: input => input.postcondition ? input.postcondition as PostWriteRequest : undefined,
      reconciliation: input => input.reconciliation ? input.reconciliation as PreWriteReconciliationRequest : undefined,
      inputSchema: browserClickSchema,
      stepTarget: input => ({ ref: input.ref })
    }
  )
}
