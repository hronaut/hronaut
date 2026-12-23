import { computed, ref, shallowReactive, shallowRef } from 'vue'
import type { HronautWalletsApi } from '../../../shared/types.js'
import type { HronautTrustedDialogsApi, TrustedDialogCredentials, TrustedDialogRequest } from '../../../shared/trusted-dialogs.js'

/**
 * Mirrors the one dialog main asks this shell window to show, such as a website's permission request, and reports
 * the person's answer. Main decides which answer counts: the shell sends each request's answer at most once, and an
 * answer for a dialog main has already closed or replaced changes nothing there.
 */
export function useTrustedDialogController(
  api: HronautTrustedDialogsApi | undefined, wallets?: Pick<HronautWalletsApi, 'onRecoveryPhrase'>
) {
  const request = shallowRef<TrustedDialogRequest | null>(null)
  /** The request the person already answered, while main has not yet shown the next one. */
  const answeredId = ref<string>()
  const open = computed(() => request.value !== null)
  const answering = computed(() => Boolean(request.value && answeredId.value === request.value.id))
  /**
   * Whether a website's sign-in closed moments ago before the person answered it, as when the page that asked loads
   * another: they may still be typing their password.
   */
  const afterInterruptedSignIn = ref(false)

  /** The new recovery phrases the signer process sent this window, each until its wallet is kept or discarded. */
  const recoveryPhrases = shallowReactive(new Map<string, string[]>())
  /** The words of the phrase the shown request is about, or undefined while they are still to come. */
  const recoveryWords = computed(() => {
    const variant = request.value?.variant
    return variant?.kind === 'wallet-recovery' ? recoveryPhrases.get(variant.phraseId) : undefined
  })
  const stopPhrases = wallets?.onRecoveryPhrase((phraseId, phrase) => {
    if (phrase === null) recoveryPhrases.delete(phraseId)
    else recoveryPhrases.set(phraseId, phrase.trim().split(/\s+/u))
  })

  const stop = api?.onChanged((next, state) => {
    afterInterruptedSignIn.value = state.afterInterruptedSignIn
    request.value = next
    if (next?.id !== answeredId.value) answeredId.value = undefined
  })
  // Only now can main show dialogs here; until then it asks with the system dialog instead.
  api?.ready()

  /**
   * Answers the request with this id, if it is still the one shown and not answered yet; signing in to a website
   * sends what the person typed with it.
   */
  function respond(id: string, response: number, credentials?: TrustedDialogCredentials): void {
    const current = request.value
    if (!current || current.id !== id || answeredId.value === id) return
    if (!Number.isInteger(response) || response < 0 || response >= current.buttons.length) return
    answeredId.value = id
    if (credentials) api?.respond(id, response, credentials)
    else api?.respond(id, response)
  }

  /**
   * Closes the shown request as Escape or its close button does, if it is not answered yet: main gives it its cancel
   * answer and knows the person chose none of its buttons.
   */
  function cancel(): void {
    const current = request.value
    if (!current || answeredId.value === current.id) return
    answeredId.value = current.id
    api?.dismiss(current.id)
  }

  function dispose(): void {
    stop?.()
    stopPhrases?.()
    recoveryPhrases.clear()
  }

  return { request, open, answering, afterInterruptedSignIn, recoveryWords, respond, cancel, dispose }
}

export type TrustedDialogController = ReturnType<typeof useTrustedDialogController>
