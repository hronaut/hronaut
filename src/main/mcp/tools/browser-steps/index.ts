import { z } from 'zod'
import { MAX_BROWSER_KEY_PRESS_LENGTH, parseBrowserKeyPress } from '../../../../shared/keyboard-input.js'
import { textResult, toolDescription } from '../../tool-results.js'
import { tabIdSchema } from '../../tool-schemas.js'
import type { McpToolContext, WorkspaceToolCall } from '../tool-context.js'
import { requireOneWaitCondition, waitForCondition } from '../wait-condition.js'
import { agentCursorIdentity } from '../../agent-presence.js'
import { click } from '../../../browser/agent-page-actions/click.js'
import { hover } from '../../../browser/agent-page-actions/hover-and-drag.js'
import { fillForm, select, type } from '../../../browser/agent-page-actions/form-input-and-scroll.js'
import { PASTE_KEY_REFUSAL, pastesClipboard, press } from '../../../browser/agent-keys/agent-keys.js'

const CANCELLED = 'Steps cancelled; steps already done are not undone'
/** A wait in a step holds the workspace, so it ends sooner than browser_wait may. */
const MAX_STEP_WAIT_MS = 30_000
const DEFAULT_STEP_WAIT_MS = 10_000

const target = { ref: z.string().optional(), selector: z.string().optional() }

const stepSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('click'), ...target, doubleClick: z.boolean().optional() }).strict(),
  z.object({ action: z.literal('type'), ...target, text: z.string().max(65_536), submit: z.boolean().optional() }).strict(),
  z.object({ action: z.literal('select'), ...target, value: z.string().max(1024) }).strict(),
  z.object({
    action: z.literal('press'),
    key: z.string().min(1).max(MAX_BROWSER_KEY_PRESS_LENGTH)
      .refine(key => { try { return !pastesClipboard(parseBrowserKeyPress(key)) } catch { return true } }, PASTE_KEY_REFUSAL)
  }).strict(),
  z.object({
    action: z.literal('fill_form'),
    fields: z.array(z.strictObject({ ...target, value: z.union([z.string(), z.boolean()]) })).min(1).max(50)
  }).strict(),
  z.object({ action: z.literal('hover'), ...target }).strict(),
  z.object({
    action: z.literal('wait'),
    ...target,
    text: z.union([z.string().min(1).max(1_000), z.array(z.string().min(1).max(1_000)).min(1).max(20)]).optional(),
    textGone: z.string().min(1).max(1_000).optional(),
    state: z.enum(['attached', 'detached', 'visible', 'hidden']).optional(),
    urlPattern: z.string().trim().min(1).max(2_048).optional(),
    timeoutMs: z.number().int().min(1).max(MAX_STEP_WAIT_MS).optional().describe('Default 10000.'),
    ms: z.number().int().min(1).max(5_000).optional().describe('A fixed pause, when nothing on the page tells.')
  }).strict().superRefine(({ action: _action, ms, timeoutMs, ...condition }, issues) => {
    try {
      if (ms !== undefined && (timeoutMs !== undefined || Object.values(condition).some(value => value !== undefined))) {
        throw new TypeError('Choose either ms or a condition to wait for, not both.')
      }
      requireOneWaitCondition(condition)
    } catch (error) {
      issues.addIssue({ code: 'custom', message: errorMessage(error) })
    }
  })
])

type Step = z.infer<typeof stepSchema>

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** The wait's result, or a rejection as soon as the call is cancelled. */
async function untilCancelled<T>(wait: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return wait
  let onAbort: () => void = () => undefined
  const cancelled = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new Error(CANCELLED))
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([wait, cancelled])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

const inputSchema = {
  tabId: tabIdSchema.optional(),
  steps: z.array(stepSchema).min(1).max(20)
}

/**
 * Several clicks, typing, choices, key presses, forms and waits on one tab in one call, each as its own tool would do
 * it, so an agent spends one round trip on a sequence it already knows. Stops at the first step that fails; steps
 * already done are not undone.
 */
export function registerBrowserSteps(context: McpToolContext): void {
  const { client, manager, registerWorkspaceTool, tabTool } = context
  registerWorkspaceTool(
    'browser_steps',
    {
      description: toolDescription('browser_steps'),
      inputSchema
    },
    tabTool('browser_steps', async ({ steps }: { tabId?: string; steps: Step[] }, call: WorkspaceToolCall) => {
      const tabId = call.tabId
      const results: Array<{ step: number; action: Step['action']; result: unknown }> = []
      const validateWait = (): void => {
        if (call.signal?.aborted) throw new Error(CANCELLED)
        call.requireCurrentTarget()
        call.requirePostWriteContext()
      }
      // Re-checks the call before every step and before each native input event within one.
      const validate = (validateContext: () => void = () => undefined): void => {
        validateWait()
        validateContext()
        // A website sets cookies as it is used, so an earlier step may have changed them.
        if (results.length) call.acceptOwnEffects('cookies')
        const rejection = call.authorityRejection()
        if (rejection) {
          const reason = String(rejection.structuredContent?.reason)
          throw new Error(reason === 'NAVIGATION_CHANGED' || reason === 'EXPECTED_STATE_CHANGED'
            ? 'The page changed under the step. After a step that opens another page, wait for something on that page first'
            : reason === 'ORIGIN_CHANGED'
              ? 'The tab went to another website, where these steps do not go on'
              : `Authority changed (${reason})`)
        }
      }
      for (const [index, step] of steps.entries()) {
        try {
          if (step.action === 'wait') validateWait()
          else validate()
          let result: unknown
          if (step.action === 'click') {
            const clickTarget = { tabId, ref: step.ref, selector: step.selector, doubleClick: step.doubleClick }
            result = await click(manager, clickTarget, validate, undefined, undefined, agentCursorIdentity(client.name))
          } else if (step.action === 'type') {
            result = await type(manager, { tabId, ref: step.ref, selector: step.selector, text: step.text, submit: step.submit })
          } else if (step.action === 'select') {
            result = await select(manager, { tabId, ref: step.ref, selector: step.selector, value: step.value })
          } else if (step.action === 'press') {
            await press(manager, step.key, tabId, validate)
            result = `Pressed ${step.key}`
          } else if (step.action === 'fill_form') {
            result = await fillForm(manager, tabId, step.fields)
          } else if (step.action === 'hover') {
            result = await hover(manager, { tabId, ref: step.ref, selector: step.selector }, validate, agentCursorIdentity(client.name))
          } else if (step.ms !== undefined) {
            await untilCancelled(new Promise<void>((resolve) => setTimeout(resolve, step.ms)), call.signal)
            result = `Waited ${step.ms} ms`
          } else {
            const { action: _action, ms: _ms, timeoutMs = DEFAULT_STEP_WAIT_MS, ...condition } = step
            const wait = await untilCancelled(waitForCondition(manager, condition, tabId, timeoutMs), call.signal)
            if (!wait.met) throw new Error(wait.detail)
            result = wait.detail
          }
          // What was waited for may be on a page an earlier step opened, and the next steps mean that page.
          if (step.action === 'wait') {
            validateWait()
            call.acceptOwnEffects('page')
          }
          results.push({ step: index + 1, action: step.action, result })
        } catch (error) {
          call.rememberInputPolicy(error)
          // Steps that ran before the failing one changed the page: replaying the whole call would repeat them.
          const outcome = {
            status: 'STOPPED',
            detail: `Step ${index + 1} (${step.action}) failed: ${errorMessage(error)}`,
            completed: results.length,
            failedStep: index + 1,
            effects: results.length > 0 ? 'possible' : 'none',
            retrySafe: false,
            nextAction: 'Read the page before continuing. Steps already done are not undone; send only the steps still needed.',
            steps: results
          }
          return { ...textResult(outcome), structuredContent: outcome, isError: true }
        }
      }
      return textResult({ completed: results.length, steps: results })
    })
  )
}
