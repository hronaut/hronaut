import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { DEFAULT_FONT_SIZE_LIMITS } from '../../../../shared/default-font-size.js'
import type { BrowserPageProblem } from '../../../../shared/types.js'
import { MAX_TAB_LABEL_INPUT_LENGTH, normalizeTabLabel } from '../../../../shared/tab-label.js'
import { classifyMcpActivityResult, mcpWorkspaceState, textResult, toolDescription, urlDetailOmitted } from '../../tool-results.js'
import type { McpToolContext, WorkspaceToolCall } from '../tool-context.js'
import { type LabeledCreationSettlement, labeledCreationSettlement } from './labeled-creation-settlement.js'
import { getMcpGroupState, tabBelongsToMcpGroup } from '../../../browser/workspace-scope/workspace-scope.js'
import { newLabeledAgentTab } from '../../../browser/new-tabs/new-tabs.js'
import { firstLoadProblem } from '../../../browser/new-tabs/first-load-problem.js'
import { newAgentTab } from '../../../browser/new-tabs/open-new-tab.js'

function pageProblemNote(problem: BrowserPageProblem | undefined): { loadProblem?: string } {
  if (!problem) return {}
  const code = problem.errorDescription ? ` (${problem.errorDescription})` : ''
  return { loadProblem: `The tab opened, but its page did not load${code}. Correct the address with browser_navigate, or start its server and load it again.` }
}

export function registerBrowserNewTab(context: McpToolContext): void {
  const { manager, onTabActivity, registerWorkspaceTool, tool, workspaceAuthorizationError } = context
  registerWorkspaceTool(
    'browser_new_tab',
    {
      description: toolDescription('browser_new_tab'),
      inputSchema: {
        url: z.string().optional(),
        label: z.string().max(MAX_TAB_LABEL_INPUT_LENGTH).refine(value => { try { normalizeTabLabel(value); return true } catch { return false } }, 'Invalid tab label').optional().describe('Your label for the tab, at most 100 characters; not a verified page identity.'),
        active: z.boolean().optional().describe('Select the tab within your workspace, without taking the view.'),
        zoomIsolated: z.boolean().optional().describe('Own page zoom from 100% instead of the zoom shared by same-origin tabs. Set only at creation.'),
        defaultFontSize: z.number().int().min(DEFAULT_FONT_SIZE_LIMITS.min).max(DEFAULT_FONT_SIZE_LIMITS.max).optional()
          .describe(`Browser default font size in CSS px for accessibility checks, normally ${DEFAULT_FONT_SIZE_LIMITS.browserDefault}: changes default-sized text and em/rem media queries, unlike zoom. Set only at creation.`)
      }
    },
    tool(async ({ workspaceId, url, active, label, zoomIsolated, defaultFontSize }: { workspaceId?: string; url?: string; active?: boolean; label?: string; zoomIsolated?: boolean; defaultFontSize?: number }, call: WorkspaceToolCall<LabeledCreationSettlement | undefined>) => {
      const construction = { ...(zoomIsolated ? { zoomIsolated: true } : {}), ...(defaultFontSize === undefined ? {} : { defaultFontSize }) }
      // An address that cannot be opened, such as a server that is not running, is told now rather than on the next call.
      let problem: Promise<BrowserPageProblem | undefined> | undefined
      const followFirstLoad = (tabId: string): void => { if (url !== undefined) problem = firstLoadProblem(manager, tabId) }
      const loadProblem = async () => pageProblemNote(await problem)
      if (label !== undefined) {
        const creation = call.settlement!
        const validate = creation.publication()!
        validate()
        const saved = await newLabeledAgentTab(manager, { url, active, mcpGroupId: workspaceId!, focus: false, ...construction }, label, () => creation.publication()!(), tabId => {
          followFirstLoad(tabId)
          const activityId = randomUUID()
          onTabActivity?.({ activityId, tabId, toolName: 'browser_new_tab', phase: 'started', occurredAt: Date.now() }, workspaceId!)
          creation.retainPublication(() => {
            validate()
            if (!tabBelongsToMcpGroup(manager, workspaceId!, tabId)) throw workspaceAuthorizationError()
          })
          creation.retainFinish(result => onTabActivity?.({ activityId, tabId, toolName: 'browser_new_tab', phase: result.isError ? 'failed' : 'finished', occurredAt: Date.now(), result: classifyMcpActivityResult({ readOnly: false, dispatched: true, cancelled: creation.cancelled(), timedOut: false, threw: false, isError: result.isError === true, invalidatedOutcome: result.structuredContent?.status === 'OUTCOME_UNKNOWN' ? 'outcome-unknown' : undefined }) }, workspaceId!))
        }, creation.markAttempted)
        const knownNotSaved = saved.labelPersistence === 'not-saved'
        creation.recordLabelNotSaved(knownNotSaved)
        const note = await loadProblem()
        const outcome = { ...note, ...mcpWorkspaceState(getMcpGroupState(manager, workspaceId!), urlDetailOmitted(manager)), ...saved,
          status: knownNotSaved ? 'LABEL_NOT_SAVED' : 'CREATED', retrySafe: false,
          ...(knownNotSaved ? { nextAction: 'The tab was created but its label was not saved. Inspect current state; do not repeat creation to retry the label.' } : {}) }
        return { ...textResult(outcome), structuredContent: { status: outcome.status }, ...(knownNotSaved ? { isError: true } : {}) }
      }
      // The tab this call opened, named as it is made: before the call settles, another agent or the person can open
      // tabs too, in this workspace or another.
      let createdTabId: string | undefined
      await newAgentTab(manager, { url, active, mcpGroupId: workspaceId!, focus: false, ...construction }, (tabId) => {
        createdTabId = tabId
        followFirstLoad(tabId)
      })
      const note = await loadProblem()
      if (createdTabId && tabBelongsToMcpGroup(manager, workspaceId!, createdTabId)) {
        const activityId = randomUUID()
        onTabActivity?.({ activityId, tabId: createdTabId, toolName: 'browser_new_tab', phase: 'started', occurredAt: Date.now() }, workspaceId!)
        onTabActivity?.({ activityId, tabId: createdTabId, toolName: 'browser_new_tab', phase: 'finished', occurredAt: Date.now() }, workspaceId!)
      }
      return textResult({ ...note, ...mcpWorkspaceState(getMcpGroupState(manager, workspaceId!), urlDetailOmitted(manager)) })
    }),
    {
      settlement: input => input.label !== undefined ? labeledCreationSettlement(manager, input) : undefined,
      tabTarget: 'none',
      pageOrigins: 'none',
      stepTarget: input => ({ url: input.url }),
      publicObserverAllowed: true
    }
  )
}
