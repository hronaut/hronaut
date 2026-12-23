import type { WebContents } from 'electron'
import { perBrowser } from '../per-browser.js'

/** Pages Hronaut is closing itself, whose end is no page closing on its own. */
export const expectedClosuresOf = perBrowser(() => new WeakSet<WebContents>())
