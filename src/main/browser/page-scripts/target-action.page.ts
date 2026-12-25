import type { CoveringElement, CoveringElementOf, PressElement } from '../press-target.page.js'
import type { ReplaceEditableText } from '../editable-region.page.js'

/** An element as an action names it: a snapshot ref or a CSS selector. */
export interface ActionTarget { ref?: string; selector?: string }

/** Why native editing refuses the element: Chromium's own disabledness, or readonly where it applies. */
export type NativeEditabilityFailure = { nativeEditability: 'disabled' | 'readonly' }

/** A number, date or time field that does not take the text in its format. */
export type TypedTextRefusal = { typedText: 'not-accepted'; inputType: string }

/** What a field holds after the write: the text, or for a secret field only whether it differs from what was typed. */
export type HeldText = { value: string } | { heldDiffers: true }

/** A field to fill: its target and the text, or for a checkbox or radio button whether it is checked. */
export interface FormFieldInPage extends ActionTarget { value: string | boolean }

/** What typing did: the tag and the text the field holds, and why its form was not submitted when it was asked to be. */
export type TypedResult = { ok: true; tag: string } & HeldText & EnterOutcome

/** Why Enter left the field's form unsubmitted, when it did. */
export interface EnterOutcome { notSubmitted?: string }

/** The option a select element now shows. */
export interface ChosenOption { value: string; label: string }

/** Why a select element kept its option. */
export interface OptionRefusal { refused: 'missing' | 'disabled' }

type ElementOf = (target: ActionTarget) => Element | null
type EditabilityFailure = (element: Element) => NativeEditabilityFailure | null
type ValueSetter = ((this: Element, value: string) => void) | undefined
type WriteTypedText = (element: HTMLInputElement | HTMLTextAreaElement, value: string, setter: ValueSetter) => TypedTextRefusal | null
type HeldTextOf = (element: Element, value: string) => HeldText
type PressEnter = (element: HTMLElement) => Promise<EnterOutcome>
type ChooseOption = (element: HTMLSelectElement, value: string) => ChosenOption | OptionRefusal
type ReleaseDialogs = (id: string) => void

type DialogName = 'alert' | 'confirm' | 'prompt'
type DialogsPage = Window & typeof globalThis & Record<DialogName | symbol, unknown>
interface EvaluationDialogs { active: { id: string; accept: boolean }[]; originals: Record<string, PropertyDescriptor | undefined> }

/**
 * Runs in the page: the element the target names, or null. A ref can name a control in an open shadow root, as a
 * snapshot gives refs there; roots are searched outermost first, as the snapshot found them.
 */
export function targetElementInPage(target: ActionTarget): Element | null {
  if (!target.ref) return target.selector ? document.querySelector(target.selector) : null
  const selector = '[data-hronaut-ref="' + CSS.escape(target.ref) + '"]'
  const scopes: Array<Document | ShadowRoot> = [document]
  for (let index = 0; index < scopes.length && index <= 2000; index++) {
    const found = scopes[index]!.querySelector(selector)
    if (found) return found
    for (const element of scopes[index]!.querySelectorAll('*')) if (element.shadowRoot) scopes.push(element.shadowRoot)
  }
  return null
}

/**
 * Runs in the page: why native editing refuses the element, or null. Native readonly applies only to these input
 * states, not checkbox/radio/select or ARIA labels; the fieldset and first-legend rules stay delegated to Chromium.
 */
export function editabilityFailureInPage(element: Element): NativeEditabilityFailure | null {
  if (element.matches(':disabled')) return { nativeEditability: 'disabled' }
  if (element instanceof HTMLTextAreaElement && element.readOnly ||
      element instanceof HTMLInputElement && element.readOnly &&
      ['text', 'search', 'tel', 'url', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number'].includes(element.type)) {
    return { nativeEditability: 'readonly' }
  }
  return null
}

/**
 * Runs in the page: writes the text, or returns a marker and leaves the field untouched when a number, date or time
 * field does not take it in its format, which would empty it: setting the value directly left the field empty while
 * reporting the text. The text is tried on a detached field of the same type first, so the page's field, what it shows
 * and its edit state stay as they were.
 */
export function writeTypedTextInPage(element: HTMLInputElement | HTMLTextAreaElement, value: string, setter: ValueSetter): TypedTextRefusal | null {
  if (!setter) return null
  if (element instanceof HTMLInputElement && value !== ''
    && ['number', 'date', 'time', 'datetime-local', 'month', 'week'].includes(element.type)) {
    const trial = document.createElement('input')
    trial.type = element.type
    setter.call(trial, value)
    if (Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.get!.call(trial) === '') {
      return { typedText: 'not-accepted', inputType: element.type }
    }
  }
  setter.call(element, value)
  return null
}

/**
 * Runs in the page: what the field holds once the page's own input and change handlers that run at once have formatted
 * it. Reads go through the native getter, as a page can redefine the value property on its own element. Fields that
 * hold a secret never return a value the page put there: the result has the typed text when the field holds it, else
 * heldDiffers, as a page that rejects the write may restore what the person typed.
 */
export function heldTextInPage(element: Element, value: string): HeldText {
  const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype
    : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : null
  // An editable region reports the text written, not the rest of its content.
  if (!prototype) return { value }
  const held = Object.getOwnPropertyDescriptor(prototype, 'value')!.get!.call(element) as string
  const secret = element instanceof HTMLInputElement && (element.type === 'password'
    || /(?:^|\s)(?:current-password|new-password|one-time-code|cc-\S+)(?:\s|$)/i.test(element.getAttribute('autocomplete') || ''))
  if (!secret || held === value) return { value: secret ? value : held }
  return { heldDiffers: true }
}

/**
 * Runs in the page: presses the element the target names after scrolling it into view. A natively disabled element, or
 * one another element covers, returns a bounded marker instead, as executeJavaScript does not preserve thrown messages;
 * nothing was pressed then. Chromium implements fieldset inheritance and the first-legend exception, and aria-disabled
 * alone does not suppress activation.
 */
export function clickTargetInPage(
  target: ActionTarget,
  elementOf: ElementOf,
  coveringElement: CoveringElementOf,
  pressElement: PressElement
): { ok: true; tag: string } | { nativeDisabled: true } | CoveringElement {
  const element = elementOf(target) as HTMLElement | null
  if (!element) throw new Error('Element not found. Take a fresh browser_snapshot and use its ref, or provide a CSS selector.')
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  if (element.matches(':disabled')) return { nativeDisabled: true }
  const covered = coveringElement(element)
  if (covered) return covered
  if (!pressElement(element)) return { nativeDisabled: true }
  return { ok: true, tag: element.tagName.toLowerCase() }
}

/**
 * Runs in the page: presses Enter in the field as a keyboard does, and submits its form unless the page handled the key
 * itself. The form is submitted through its first submit button, so the button's own click handlers run and its name is
 * sent, and not at all while that button is disabled. Frameworks enable the button a few microtasks after the text
 * arrived, so those run first.
 */
export async function pressEnterInPage(element: HTMLElement): Promise<EnterOutcome> {
  for (let turn = 0; turn < 10; turn++) await null
  const key = (type: string, charCode: number): boolean => element.dispatchEvent(new KeyboardEvent(type, {
    key: 'Enter', code: 'Enter', keyCode: 13, which: 13, charCode, bubbles: true, cancelable: true, composed: true
  } as KeyboardEventInit))
  const submit = (): EnterOutcome => {
    if (!key('keydown', 0) || !key('keypress', 13)) return { notSubmitted: 'The page handled Enter itself, so its form was not submitted.' }
    const form = (element as Partial<HTMLInputElement>).form ?? element.closest('form')
    if (!form) return {}
    const button = [...(form.getRootNode() as Document | ShadowRoot).querySelectorAll<HTMLButtonElement | HTMLInputElement>('button,input')]
      .find((candidate) => candidate.form === form && (candidate.type === 'submit' || candidate.type === 'image'))
    if (button?.matches(':disabled')) return { notSubmitted: "The form's submit button is disabled, so the form was not submitted." }
    if (button) button.click()
    else form.requestSubmit()
    return {}
  }
  const outcome = submit()
  key('keyup', 0)
  return outcome
}

/**
 * Runs in the page: chooses the option with the given value, or else the given label or text, as input and change
 * events. The option is chosen by its position, as several can share a value. An enabled option goes before a disabled
 * one, and a disabled one is refused, as a person cannot choose it.
 */
export function chooseOptionInPage(element: HTMLSelectElement, value: string): ChosenOption | OptionRefusal {
  const options = [...element.options]
  const named = options.filter((option) => option.value === value)
    .concat(options.filter((option) => option.value !== value && (option.label === value || option.text === value)))
  const option = named.find((candidate) => !candidate.matches(':disabled'))
  if (!option) return { refused: named.length ? 'disabled' : 'missing' }
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex')?.set?.call(element, options.indexOf(option))
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
  return { value: option.value, label: option.label || option.text }
}

/**
 * Runs in the page: types the text into the field or editable region the target names, as input and change events,
 * and presses Enter to submit its form when asked. Native editability is checked before and after scrolling and focusing, and again
 * right before the write.
 */
export function typeTargetInPage(
  target: ActionTarget,
  value: string,
  submit: boolean,
  elementOf: ElementOf,
  editabilityFailure: EditabilityFailure,
  writeTypedText: WriteTypedText,
  heldText: HeldTextOf,
  replaceEditableText: ReplaceEditableText,
  pressEnter: PressEnter
): TypedResult | Promise<TypedResult> | NativeEditabilityFailure | TypedTextRefusal {
  const element = elementOf(target) as HTMLElement | null
  if (!element) throw new Error('Element not found. Take a fresh browser_snapshot and use its ref, or provide a CSS selector.')
  { const failure = editabilityFailure(element); if (failure) return failure }
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  element.focus()
  { const failure = editabilityFailure(element); if (failure) return failure }
  if (element instanceof HTMLInputElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    { const failure = editabilityFailure(element); if (failure) return failure }
    { const refused = writeTypedText(element, value, setter); if (refused) return refused }
  } else if (element instanceof HTMLTextAreaElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    { const failure = editabilityFailure(element); if (failure) return failure }
    { const refused = writeTypedText(element, value, setter); if (refused) return refused }
  } else if (element.isContentEditable) {
    { const failure = editabilityFailure(element); if (failure) return failure }
    replaceEditableText(element, value)
  } else {
    throw new Error('Target is not an editable element.')
  }
  if (!element.isContentEditable) element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
  // What the field holds once the page's own input and change handlers that run at once have formatted it.
  const held = heldText(element, value)
  const result = { ok: true as const, tag: element.tagName.toLowerCase(), ...held }
  return submit ? pressEnter(element).then((outcome) => ({ ...result, ...outcome })) : result
}

/**
 * Runs in the page: chooses the option of the select element the target names whose value, label or text is the given
 * text. Native editability is checked before and after scrolling and focusing.
 */
export function selectTargetInPage(
  target: ActionTarget,
  value: string,
  elementOf: ElementOf,
  editabilityFailure: EditabilityFailure,
  chooseOption: ChooseOption
): { ok: true; tag: 'select'; value: string; label: string } | NativeEditabilityFailure {
  const element = elementOf(target) as HTMLElement | null
  if (!element) throw new Error('Element not found. Take a fresh browser_snapshot and use its ref, or provide a CSS selector.')
  { const failure = editabilityFailure(element); if (failure) return failure }
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  element.focus()
  { const failure = editabilityFailure(element); if (failure) return failure }
  if (!(element instanceof HTMLSelectElement)) throw new Error('Target is not a select element.')
  const chosen = chooseOption(element, value)
  if ('refused' in chosen) throw new Error((chosen.refused === 'disabled' ? 'Select option is disabled: ' : 'Select option not found: ') + value)
  return { ok: true, tag: 'select', ...chosen }
}

/**
 * Runs in the page: answers the page's alert, confirm and prompt as asked until the returned function restores them.
 * A prompt gets the given text, or else its default, when accepted.
 */
export function overrideDialogsInPage(accept: boolean, hasPromptText: boolean, promptResponse: string): () => void {
  const page = window as DialogsPage
  const originalDialogs = Object.fromEntries(
    ['alert', 'confirm', 'prompt'].map((name) => [name, Object.getOwnPropertyDescriptor(window, name)])
  )
  Object.defineProperties(window, {
    alert: {
      configurable: true,
      writable: true,
      value: function () { return undefined }
    },
    confirm: {
      configurable: true,
      writable: true,
      value: function () { return accept }
    },
    prompt: {
      configurable: true,
      writable: true,
      value: function (_message: unknown, defaultValue: unknown) {
        if (!accept) return null
        if (hasPromptText) return promptResponse
        return arguments.length > 1 ? String(defaultValue) : ''
      }
    }
  })
  const restoreDialogs = function (): void {
    for (const name of ['alert', 'confirm', 'prompt'] as const) {
      const descriptor = originalDialogs[name]
      if (descriptor) Object.defineProperty(window, name, descriptor)
      else delete page[name]
    }
  }
  return restoreDialogs
}

/** Runs in the page: clicks the element the target names with the page's dialogs answered as asked during the click. */
export function dialogAwareClickInPage(
  target: ActionTarget,
  accept: boolean,
  hasPromptText: boolean,
  promptResponse: string,
  elementOf: ElementOf,
  overrideDialogs: (accept: boolean, hasPromptText: boolean, promptResponse: string) => () => void,
  coveringElement: CoveringElementOf,
  pressElement: PressElement
): { ok: true; tag: string } | { nativeDisabled: true } | CoveringElement {
  const element = elementOf(target) as HTMLElement | null
  if (!element) throw new Error('Element not found. Take a fresh browser_snapshot and use its ref, or provide a CSS selector.')
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  if (element.matches(':disabled')) return { nativeDisabled: true }
  const covered = coveringElement(element)
  if (covered) return covered
  const restoreDialogs = overrideDialogs(accept, hasPromptText, promptResponse)
  try {
    if (!pressElement(element)) return { nativeDisabled: true }
    return { ok: true, tag: element.tagName.toLowerCase() }
  } finally {
    restoreDialogs()
  }
}

/** Runs in the page: dispatches a click at a viewport point with the page's dialogs answered as asked during the click. */
export function dialogAwareCoordinateClickInPage(
  point: { x: number; y: number },
  accept: boolean,
  hasPromptText: boolean,
  promptResponse: string,
  overrideDialogs: (accept: boolean, hasPromptText: boolean, promptResponse: string) => () => void
): { ok: true; tag: string; x: number; y: number } {
  const element = document.elementFromPoint(point.x, point.y)
  if (!(element instanceof Element)) throw new Error('No element exists at the requested viewport coordinates.')
  if (element instanceof HTMLElement) element.focus()
  const restoreDialogs = overrideDialogs(accept, hasPromptText, promptResponse)
  try {
    element.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: point.x,
      clientY: point.y,
      button: 0,
      buttons: 0
    }))
    return { ok: true, tag: element.tagName.toLowerCase(), x: point.x, y: point.y }
  } finally {
    restoreDialogs()
  }
}

/**
 * Runs in the page: ends one evaluation's dialog handling, by its id, also for an evaluation whose call stopped waiting
 * while its script still runs. When no evaluation still handles dialogs, the page's own alert, confirm and prompt come
 * back.
 */
export function releaseEvaluationDialogsInPage(id: string): void {
  const page = window as DialogsPage
  const state = page[Symbol.for('hronaut.evaluationDialogs')] as EvaluationDialogs | undefined
  if (!state) return
  state.active = state.active.filter((entry) => entry.id !== id)
  if (state.active.length) return
  for (const name of ['alert', 'confirm', 'prompt'] as const) {
    const descriptor = state.originals[name]
    if (descriptor) Object.defineProperty(window, name, descriptor)
    else delete page[name]
  }
  delete page[Symbol.for('hronaut.evaluationDialogs')]
}

/**
 * Runs in the page: runs the script with the page's dialogs answered as asked until it settles. Evaluations that
 * overlap, such as one still running after its call stopped waiting, share one set of handlers that follows the latest
 * evaluation and keep the page's own dialogs to restore when the last one ends. The script runs as an indirect eval,
 * in the page's global scope.
 */
export async function dialogAwareEvaluateInPage(script: string, accept: boolean, id: string, releaseDialogs: ReleaseDialogs): Promise<unknown> {
  const page = window as DialogsPage
  const key = Symbol.for('hronaut.evaluationDialogs')
  let state = page[key] as EvaluationDialogs | undefined
  if (!state) {
    state = {
      active: [],
      originals: Object.fromEntries(['alert', 'confirm', 'prompt'].map((name) => [name, Object.getOwnPropertyDescriptor(window, name)]))
    }
    Object.defineProperty(window, key, { configurable: true, value: state })
    const accepts = (): boolean => state!.active.length > 0 && state!.active[state!.active.length - 1]!.accept
    Object.defineProperties(window, {
      alert: { configurable: true, writable: true, value: function () { return undefined } },
      confirm: { configurable: true, writable: true, value: function () { return accepts() } },
      prompt: {
        configurable: true,
        writable: true,
        value: function (_message: unknown, defaultValue: unknown) {
          if (!accepts()) return null
          return arguments.length > 1 ? String(defaultValue) : ''
        }
      }
    })
  }
  state.active.push({ id, accept })
  try {
    // An indirect eval runs the script in the page's global scope, not this function's. Bundlers keep (0, eval) as
    // written; Rolldown turns eval called through a local binding into a direct eval. It is read inside the try, so a
    // page whose eval getter throws still gets its own dialogs back.
    return await (0, eval)(script)
  } finally {
    releaseDialogs(id)
  }
}

/** Runs in the page: whether the element the target names is attached, detached, visible or hidden, as asked. */
export function targetStateInPage(target: ActionTarget, state: 'attached' | 'detached' | 'visible' | 'hidden', elementOf: ElementOf): { matches: boolean } {
  const element = elementOf(target)
  const attached = element instanceof Element && element.isConnected
  let visible = false
  if (attached) {
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    // Content of a closed details element still has a size.
    visible = (typeof element.checkVisibility !== 'function' || element.checkVisibility())
      && style.display !== 'none'
      && style.visibility !== 'hidden'
      && style.visibility !== 'collapse'
      && rect.width > 0
      && rect.height > 0
  }
  return {
    matches: state === 'attached' ? attached
      : state === 'detached' ? !attached
        : state === 'visible' ? visible
          : !visible
  }
}

/**
 * Runs in the page: fills each field in order, as typing or choosing does, and stops at the first field that is
 * missing, refuses native editing, does not take its text or has no such option. Those come back as markers, not
 * thrown errors: main names the fields already filled, and executeJavaScript may drop a thrown message.
 */
export function fillFormInPage(
  fields: FormFieldInPage[],
  elementOf: ElementOf,
  editabilityFailure: EditabilityFailure,
  writeTypedText: WriteTypedText,
  heldText: HeldTextOf,
  replaceEditableText: ReplaceEditableText,
  chooseOption: ChooseOption
): Record<string, unknown>[] | Record<string, unknown> {
  const results: Record<string, unknown>[] = []
  for (const [index, field] of fields.entries()) {
    const result = ((): Record<string, unknown> => {
      const element = elementOf(field) as HTMLElement | null
      if (!element) return { formField: 'missing' }
      { const failure = editabilityFailure(element); if (failure) return failure }
      element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      element.focus()
      { const failure = editabilityFailure(element); if (failure) return failure }
      if (element instanceof HTMLSelectElement) {
        const value = String(field.value)
        const chosen = chooseOption(element, value)
        if ('refused' in chosen) return { formField: chosen.refused === 'disabled' ? 'option-disabled' : 'option-not-found', option: value }
        return { index, tag: 'select', ...chosen }
      }
      if (element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio')) {
        const checked = typeof field.value === 'boolean' ? field.value : field.value === 'true'
        { const failure = editabilityFailure(element); if (failure) return failure }
        if (element.checked !== checked) element.click()
        return { index, tag: 'input', type: element.type, checked: element.checked }
      }
      const value = String(field.value)
      if (element instanceof HTMLInputElement) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        { const failure = editabilityFailure(element); if (failure) return failure }
        { const refused = writeTypedText(element, value, setter); if (refused) return refused }
      } else if (element instanceof HTMLTextAreaElement) {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
        { const failure = editabilityFailure(element); if (failure) return failure }
        { const refused = writeTypedText(element, value, setter); if (refused) return refused }
      } else if (element.isContentEditable) {
        { const failure = editabilityFailure(element); if (failure) return failure }
        replaceEditableText(element, value)
      } else {
        return { formField: 'not-editable' }
      }
      if (!element.isContentEditable) element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
      return { index, tag: element.tagName.toLowerCase(), ...heldText(element, value) }
    })()
    if (result.nativeEditability || result.typedText || result.formField) return { ...result, fieldIndex: index + 1 }
    results.push(result)
  }
  return results
}

/**
 * Runs in the page: the viewport center of the element the target names, after scrolling it into view. With
 * rejectNativeDisabled, a natively disabled element returns a bounded marker instead.
 */
export function targetPointInPage(target: ActionTarget, rejectNativeDisabled: boolean, elementOf: ElementOf): { x: number; y: number; tag: string } | { nativeDisabled: true } {
  const element = elementOf(target)
  if (!element) throw new Error('Element not found. Take a fresh browser_snapshot and use its ref, or provide a CSS selector.')
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) throw new Error('Element has no visible bounds.')
  if (rejectNativeDisabled && element.matches(':disabled')) return { nativeDisabled: true }
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, tag: element.tagName.toLowerCase() }
}

/**
 * Runs in the page: the viewport centers of a drag's source and destination. Destination scrolling can move the
 * source, so both are measured only after all scrolling, in one evaluation, and native input uses one viewport.
 */
export function dragPointsInPage(sourceTarget: ActionTarget, destinationTarget: ActionTarget, elementOf: ElementOf): {
  from: { x: number; y: number; tag: string }
  to: { x: number; y: number; tag: string }
} {
  const source = elementOf(sourceTarget)
  const target = elementOf(destinationTarget)
  if (!source || !target) throw new Error('Element not found. Take a fresh browser_snapshot and use its ref, or provide a CSS selector.')
  source.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  const point = (element: Element): { x: number; y: number; tag: string } => {
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) throw new Error('Element has no visible bounds.')
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, tag: element.tagName.toLowerCase() }
  }
  return { from: point(source), to: point(target) }
}
