import type { ShellTabField } from '../../../shared/tab-field.js'
import { perBrowser } from '../per-browser.js'

/**
 * The field that had the keyboard as the person picked a tab that wakes before it is shown, which the tab shown then
 * keeps when it is left: the click on the picked tab's row gives the field up as soon as it is over.
 */
export const pickedFieldOf = perBrowser((): { current?: { tabId: string; field: ShellTabField } } => ({}))
