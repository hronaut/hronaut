import { pageScript } from '../../../shared/page-script.js'
import { fillFormScript, targetActionScript, type BrowserFormField } from '../page-scripts.js'
import { targetElementInPage } from '../page-scripts/target-action.page.js'
import { assertFormFieldWritten, assertNativeEditability, assertTypedTextAccepted } from '../input-targets/target-checks.js'
import { MULTI_SELECT_WORLD_ID, multiSelectScript, normalizeSelectValues } from '../semantic-multi-select.js'
import type { Browser } from '../browser.js'
import { withBackgroundAgentFocusGuard } from '../agent-input-scope/focus-isolation.js'
import { getTab } from '../browser-core.js'
import { withAgentInput } from '../agent-input-scope/agent-input-scope.js'
import { nativeInputAuthority } from '../native-input-authority/native-input-authority.js'
import { frameRefParts, validateTarget } from '../input-targets/input-targets.js'
import { targetDocument } from '../page-frames/page-frames.js'
import { scrollTargetInPage } from './form-input-and-scroll.page.js'

/** Types text into a control in the tab's page, submitting its form when asked. */
export async function type(browser: Browser, target: {
  tabId?: string
  ref?: string
  selector?: string
  text: string
  submit?: boolean
}): Promise<unknown> {
  validateTarget(target, 'frames')
  const tab = getTab(browser, target.tabId)
  const page = targetDocument(tab.webContents, target)
  const result = await withAgentInput(browser, tab.webContents, () =>
    page.run(targetActionScript('type', page.target, target.text, target.submit), true))
  assertNativeEditability(result)
  assertTypedTextAccepted(result)
  return result
}

/**
 * Selects one option of a control in the tab's page, or several by value in
 * an isolated world, rechecking the agent's input authority around that
 * dispatch; a multiple selection whose outcome became uncertain reports so
 * rather than throwing.
 */
export async function select(browser: Browser, target: { tabId?: string; ref?: string; selector?: string; value?: string; values?: string[] }, validateSelect?: (validateContext: () => void) => void, retainSelection?: (authority: { validate: () => void; dispose: () => void }) => void, markSelectionSubmitted?: () => void): Promise<unknown> {
  validateTarget(target, target.values === undefined ? 'frames' : 'page-only')
  if ((target.value !== undefined) === (target.values !== undefined)) throw new Error('Provide exactly one of value or values')
  const tab = getTab(browser, target.tabId)
  if (target.values === undefined) {
    const page = targetDocument(tab.webContents, target)
    const result = await withAgentInput(browser, tab.webContents, () => page.run(targetActionScript('select', page.target, target.value), true))
    assertNativeEditability(result)
    return result
  }
  const values = normalizeSelectValues(target.values)
  const authority = nativeInputAuthority(browser, tab, validateSelect)
  retainSelection?.(authority)
  let submitted = false
  try {
    authority.validate()
    return await withAgentInput(browser, tab.webContents, async () => {
      authority.validate()
      submitted = true
      markSelectionSubmitted?.()
      const result = await tab.webContents.executeJavaScriptInIsolatedWorld(MULTI_SELECT_WORLD_ID, [{ code: multiSelectScript(target, values) }], true)
      authority.validate()
      return result
    })
  } catch {
    return { ok: false, status: submitted ? 'OUTCOME_UNKNOWN' : 'REJECTED', effects: submitted ? 'possible' : 'none', retrySafe: false,
      reason: submitted ? 'Selection dispatch or publication became uncertain; inspect fresh state without automatic replay' : 'Selection authority changed before dispatch' }
  } finally { if (!retainSelection) authority.dispose() }
}

/** The fields in runs that share a document, as a payment form can have each of its fields in a frame of its own. */
function fieldRuns(fields: BrowserFormField[]): BrowserFormField[][] {
  const runs: BrowserFormField[][] = []
  let last: string | undefined
  for (const field of fields) {
    const frame = frameRefParts(field.ref)?.frame
    if (runs.length && frame === last) runs.at(-1)!.push(field)
    else runs.push([field])
    last = frame
  }
  return runs
}

/** Fills up to fifty form fields in the tab's page and its frames, in order. */
export async function fillForm(browser: Browser, tabId: string | undefined, fields: BrowserFormField[]): Promise<unknown> {
  if (!fields.length || fields.length > 50) throw new Error('Provide between 1 and 50 form fields')
  for (const field of fields) validateTarget(field, 'frames')
  const webContents = getTab(browser, tabId).webContents
  const runs = fieldRuns(fields).map(run => run.map(field => targetDocument(webContents, field)))
  return withAgentInput(browser, webContents, async () => {
    const filled: unknown[] = []
    for (const run of runs) {
      const answer = await run[0]!.run(fillFormScript(run.map(({ target }) => target)), true)
      // The page counts the fields of its own document, and the agent all of them.
      const result = Array.isArray(answer) ? answer : { ...answer as { fieldIndex?: number } }
      if (!Array.isArray(result) && typeof result.fieldIndex === 'number') result.fieldIndex += filled.length
      assertNativeEditability(result)
      assertTypedTextAccepted(result)
      assertFormFieldWritten(result)
      if (!Array.isArray(result)) return answer
      const before = filled.length
      filled.push(...result.map((field: { index: number }) => ({ ...field, index: field.index + before })))
    }
    return filled
  })
}

/** Scrolls a control in the tab's page, or the page itself, by the deltas given or one screenful down. */
export async function scroll(browser: Browser, options: {
  tabId?: string
  ref?: string
  selector?: string
  deltaX?: number
  deltaY?: number
}): Promise<unknown> {
  if (options.ref || options.selector) validateTarget(options, 'frames')
  const tab = getTab(browser, options.tabId)
  const target = options.ref || options.selector ? { ref: options.ref, selector: options.selector } : null
  const hasExplicitDelta = options.deltaX !== undefined || options.deltaY !== undefined
  const deltaX = Math.min(Math.max(options.deltaX ?? 0, -100_000), 100_000)
  const deltaY = Math.min(Math.max(options.deltaY ?? (hasExplicitDelta ? 0 : 600), -100_000), 100_000)
  const page = targetDocument(tab.webContents, target ?? {})
  return withBackgroundAgentFocusGuard(browser, () => page.run(
    pageScript(scrollTargetInPage, target && page.target, deltaX, deltaY, targetElementInPage),
    false
  ))
}
