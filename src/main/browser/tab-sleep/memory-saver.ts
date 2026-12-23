import {
  DEFAULT_MEMORY_SAVER_TIMEOUT_MINUTES,
  isMemorySaverTimeoutMinutes,
  memorySaverCutoff,
  type MemorySaverTimeoutMinutes
} from '../../../shared/memory-saver.js'
import type { BrowserState } from '../../../shared/types.js'
import type { Browser } from '../browser.js'
import { putTabToSleep } from './tab-sleep.js'
import { findTab } from '../browser-core.js'
import { browserState } from '../browser-state/browser-state.js'
import { MemorySaverSweepQueue } from '../../memory-saver-sweep.js'
import { perBrowser } from '../per-browser.js'

interface MemorySaverState {
  enabled: boolean
  timeoutMinutes: MemorySaverTimeoutMinutes
  readonly sweeps: MemorySaverSweepQueue
  settingsGeneration: number
}

const memorySaverOf = perBrowser(({ options }): MemorySaverState => ({
  enabled: options.memorySaverEnabled !== false,
  timeoutMinutes: isMemorySaverTimeoutMinutes(options.memorySaverTimeoutMinutes)
    ? options.memorySaverTimeoutMinutes
    : DEFAULT_MEMORY_SAVER_TIMEOUT_MINUTES,
  sweeps: new MemorySaverSweepQueue(),
  settingsGeneration: 0
}))

/**
 * Turns Memory Saver on or off and sets its timeout. A change ends any sweep
 * started before it. Turning Memory Saver off leaves the sleeping tabs asleep,
 * as Chrome does, until each is shown or used: waking them all at once, such as
 * the tabs restored asleep, would load every page together.
 */
export function setMemorySaverSettings(browser: Browser, enabled: boolean, timeoutMinutes: MemorySaverTimeoutMinutes): void {
  if (!isMemorySaverTimeoutMinutes(timeoutMinutes)) throw new TypeError('Unsupported Memory Saver timeout')
  if (memorySaverOf(browser).enabled !== enabled || memorySaverOf(browser).timeoutMinutes !== timeoutMinutes) {
    memorySaverOf(browser).settingsGeneration += 1
  }
  memorySaverOf(browser).enabled = enabled
  memorySaverOf(browser).timeoutMinutes = timeoutMinutes
}

/** Puts every tab that may sleep to sleep now, whatever its last activity, after any sweep already running. */
export async function sleepInactiveTabs(browser: Browser): Promise<BrowserState> {
  await sweepMemorySaver(browser, true)
  return browserState(browser)
}

/**
 * Runs a sleep sweep after any sweep already running. Unless force is set,
 * only tabs inactive for longer than the timeout go to sleep.
 */
export async function sweepMemorySaver(browser: Browser, force: boolean): Promise<void> {
  return memorySaverOf(browser).sweeps.run(() => runMemorySaverSweep(browser, force))
}

/**
 * Puts each awake tab to sleep in turn while Memory Saver stays on, its
 * settings unchanged and the tab manager alive.
 */
async function runMemorySaverSweep(browser: Browser, force: boolean): Promise<void> {
  if (!memorySaverOf(browser).enabled) return
  const generation = memorySaverOf(browser).settingsGeneration
  const isCurrent = () => !browser.destroyed && memorySaverOf(browser).enabled && generation === memorySaverOf(browser).settingsGeneration
  const cutoff = memorySaverCutoff(performance.now(), memorySaverOf(browser).timeoutMinutes)
  // A copy, since a page can open a tab beside another while one goes to sleep, which puts the tabs in a new order.
  for (const tab of [...browser.tabs.values()]) {
    if (!isCurrent()) return
    if (findTab(browser, tab.id) !== tab || tab.sleeping || (!force && tab.lastActiveAt > cutoff)) continue
    await putTabToSleep(browser, tab, false, isCurrent)
  }
}
