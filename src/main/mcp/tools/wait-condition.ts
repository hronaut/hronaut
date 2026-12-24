import { URL_DETAIL_OMITTED_NOTE, urlWithoutDetail } from '../../../shared/url-detail.js'
import type { Browser } from '../../browser/browser.js'
import { waitForElement, waitForPage, waitForText, waitForUrlPattern } from '../../browser/page-waits/page-waits.js'
import { urlDetailOmitted } from '../tool-results.js'

export interface WaitCondition {
  text?: string | string[]
  textGone?: string
  ref?: string
  selector?: string
  state?: 'attached' | 'detached' | 'visible' | 'hidden'
  urlPattern?: string
}

/** Throws when the condition names more than one thing to wait for. */
export function requireOneWaitCondition({ text, textGone, ref, selector, state, urlPattern }: WaitCondition): void {
  if (text && textGone) throw new TypeError('Choose either text or textGone, not both.')
  const hasTarget = Boolean(ref || selector)
  if (urlPattern && (text || textGone || hasTarget || state)) {
    throw new TypeError('Choose one wait condition: urlPattern, page text, or an element target.')
  }
  if (hasTarget && (text || textGone)) throw new TypeError('Choose page text or an element target, not both.')
  if (state && !hasTarget) throw new TypeError('Provide ref or selector when waiting for an element state.')
}

/**
 * Waits for one condition of the page, or without one until it stops loading, and says what was met or which wait timed
 * out. It throws when the tab closes meanwhile.
 */
export async function waitForCondition(
  browser: Browser, condition: WaitCondition, tabId?: string, timeoutMs?: number
): Promise<{ met: boolean; detail: string }> {
  requireOneWaitCondition(condition)
  const { text, textGone, ref, selector, urlPattern } = condition
  if (urlPattern) {
    const matchedUrl = await waitForUrlPattern(browser, urlPattern, tabId, timeoutMs)
    if (!matchedUrl) return { met: false, detail: 'Timed out waiting for the page URL pattern.' }
    const shown = urlDetailOmitted(browser) ? `${urlWithoutDetail(matchedUrl)} ${URL_DETAIL_OMITTED_NOTE}` : matchedUrl
    return { met: true, detail: `URL matched: ${shown}` }
  }
  if (ref || selector) {
    const state = condition.state ?? 'visible'
    const targetLabel = ref ? `[${ref}]` : selector!
    const met = await waitForElement(browser, { ref, selector }, tabId, timeoutMs, state)
    return { met, detail: met ? `Element is ${state}: ${targetLabel}` : `Timed out waiting for element to become ${state}: ${targetLabel}` }
  }
  if (text) {
    const found = await waitForText(browser, text, tabId, timeoutMs, 'visible')
    if (found) return { met: true, detail: `Found text: ${found}` }
    return { met: false, detail: Array.isArray(text)
      ? `Timed out waiting for any of ${text.length} requested texts.`
      : `Timed out waiting for text: ${text}` }
  }
  if (textGone) {
    const gone = await waitForText(browser, textGone, tabId, timeoutMs, 'hidden')
    return { met: gone !== null, detail: gone !== null ? `Text disappeared: ${textGone}` : `Timed out waiting for text to disappear: ${textGone}` }
  }
  await waitForPage(browser, tabId, timeoutMs)
  return { met: true, detail: 'Page is no longer loading.' }
}
