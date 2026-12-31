import type { WebContents } from 'electron'
import { pageFunctionExpression } from '../../../shared/page-script.js'
import { clickListenerPlacesInPage, type ClickListenerPlaces } from './click-listeners.page.js'

const MAX_ELEMENTS = 30_000
const MAX_PLACES = 2_000
/** A snapshot goes on without them on a page too busy to answer. */
const ANSWER_MS = 1_000

/**
 * The elements of the tab's page that listen for a press, or null when Chromium cannot tell: the console helper that
 * lists listeners needs the page's debugger, which is not attached while Developer Tools are open.
 */
export async function clickListenerPlaces(webContents: WebContents): Promise<ClickListenerPlaces | null> {
  if (!webContents.debugger?.isAttached()) return null
  const expression = `${pageFunctionExpression(clickListenerPlacesInPage)}(`
    + `typeof getEventListeners === 'function' ? getEventListeners : undefined, ${MAX_ELEMENTS}, ${MAX_PLACES})`
  let timer: NodeJS.Timeout | undefined
  try {
    const answer = await Promise.race([
      webContents.debugger.sendCommand('Runtime.evaluate', {
        expression, includeCommandLineAPI: true, returnByValue: true, silent: true
      }),
      new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), ANSWER_MS) })
    ]) as { result?: { value?: unknown } } | undefined
    return checkedPlaces(answer?.result?.value)
  } catch {
    return null
  } finally { clearTimeout(timer) }
}

/** The answer, checked: it comes from the page's own world, where the page could have made it up. */
function checkedPlaces(value: unknown): ClickListenerPlaces | null {
  if (!value || typeof value !== 'object') return null
  const { count, places } = value as Partial<ClickListenerPlaces>
  if (!Number.isSafeInteger(count) || !Array.isArray(places)) return null
  return { count: count!, places: places.slice(0, MAX_PLACES).filter(place => Number.isSafeInteger(place) && place >= 0) }
}
