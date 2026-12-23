import type { BrowserState } from '../../../shared/types.js'
import { LocalizedError } from '../../localized-error.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { findTab, getTab } from '../browser-core.js'
import { browserState, publishChange } from '../browser-state/browser-state.js'
import { syncHumanInteractionInputGuard } from './human-input-guard.js'
import { tabInputLock } from './input-lock-state.js'
import { perBrowser } from '../per-browser.js'
import { globalInputLockOf } from './input-lock-state.js'

interface InteractionLockState {
  tail: Promise<void>
}

const interactionLockOf = perBrowser((): InteractionLockState => ({ tail: Promise.resolve() }))

/**
 * How long a lock change waits for a page's native guard before it settles. The guard waits its turn behind the page's
 * queued debugger work, as an agent's call that runs long, so a change that waited for it held every later lock and
 * unlock, also of other tabs, until that work ended: Lock and Unlock seemed to do nothing. The tab shows the lock at
 * once, and its guard still follows in the page's turn.
 */
export const INPUT_GUARD_WAIT_MS = 3_000

/**
 * The page's guard sync, settled for the lock change: it resolves once the sync does or after INPUT_GUARD_WAIT_MS, and
 * rejects only when the sync failed within that time. A sync still running then is applied again after it ends, from
 * the lock as it is by then, so a late failure leaves no guard behind the tab's lock.
 */
async function settleGuard(browser: Browser, tab: BrowserTab): Promise<void> {
  const sync = syncHumanInteractionInputGuard(browser, tab)
  let timer: ReturnType<typeof setTimeout> | undefined
  const waited = new Promise<'waited'>((resolve) => {
    timer = setTimeout(() => resolve('waited'), INPUT_GUARD_WAIT_MS)
    timer.unref?.()
  })
  try {
    if (await Promise.race([sync.then(() => 'synced' as const), waited]) === 'waited') {
      void sync.catch(() => syncHumanInteractionInputGuard(browser, tab)).catch(() => undefined)
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Runs the lock change after every earlier one, and its rollback, has settled. */
function enqueueInteractionLockMutation(browser: Browser, operation: () => Promise<BrowserState>): Promise<BrowserState> {
  const result = interactionLockOf(browser).tail.then(() => {
    if (browser.destroyed) throw new Error('Browser tabs manager has been destroyed')
    return operation()
  })
  // Keep each mutation and any rollback together across tab and global requests.
  interactionLockOf(browser).tail = result.then(() => undefined, () => undefined)
  return result
}

/**
 * Locks or unlocks the person's input in a tab, as an exception to a global
 * lock when there is one. Changes run one at a time in the order asked, and a
 * failed native guard update rolls the tab back. Key holds and sequences on the page stop at once,
 * and native input tools on the page refuse until the change settles.
 */
export function setTabHumanInteractionLocked(browser: Browser, tabId: string, locked: boolean): Promise<BrowserState> {
  const tab = findTab(browser, tabId)
  const lockState = tab ? tabInputLock(tab) : undefined
  if (tab) tab.nativeInputEnvironmentGeneration += 1
  if (lockState) lockState.pendingChanges += 1
  return enqueueInteractionLockMutation(browser, () => applyTabHumanInteractionLocked(browser, tabId, locked))
    .finally(() => { if (lockState) lockState.pendingChanges -= 1 })
}

/**
 * Applies a tab's lock change: the tab shows the lock asked for at once, and
 * its page's native guard follows in the page's turn, after the debugger work
 * already queued there. A public observer workspace's pages stay locked, and
 * locking closes Developer Tools.
 */
async function applyTabHumanInteractionLocked(browser: Browser, tabId: string, locked: boolean): Promise<BrowserState> {
  const tab = getTab(browser, tabId)
  if (!locked && tab.mcpGroupId && browser.mcpTabGroups.get(tab.mcpGroupId)?.contextClass === 'public-observer') {
    throw new LocalizedError('appErrors.inputLock.observer')
  }
  if (tab.webContents.isDestroyed()) throw new LocalizedError('appErrors.inputLock.tabClosed')
  const previousLocked = tab.humanInteractionLocked
  const wasGloballyUnlocked = globalInputLockOf(browser).unlockedTabIds.has(tabId)
  if (browser.allHumanInteractionLocked) {
    if (locked) globalInputLockOf(browser).unlockedTabIds.delete(tabId)
    else globalInputLockOf(browser).unlockedTabIds.add(tabId)
  } else {
    tab.humanInteractionLocked = locked
  }
  if (browser.isHumanInteractionLocked(tab)) {
    if (tab.webContents.isDevToolsOpened()) tab.webContents.closeDevTools()
  }
  publishChange(browser)
  try {
    // Waits its turn behind the page's queued debugger work, for a bounded time, rather than failing.
    await settleGuard(browser, tab)
  } catch (error) {
    tab.humanInteractionLocked = previousLocked
    if (wasGloballyUnlocked) globalInputLockOf(browser).unlockedTabIds.add(tabId)
    else globalInputLockOf(browser).unlockedTabIds.delete(tabId)
    try {
      await settleGuard(browser, tab)
    } catch (rollbackError) {
      publishChange(browser)
      // The message names the tab for logs; a person reads that this tab's lock is in doubt.
      throw new LocalizedError('appErrors.inputLock.tabNotRestored', undefined, {
        message: `Tab ${tab.id} interaction lock could not be updated or restored.`,
        cause: new AggregateError([error, rollbackError])
      })
    }
    publishChange(browser)
    throw error
  }
  return browserState(browser)
}

/**
 * Locks or unlocks the person's input in every tab, clearing the tabs
 * unlocked as exceptions. Changes run one at a time, and a failed native guard
 * update rolls every tab back. Key holds and sequences stop at once, and
 * native input tools refuse on every page until the change settles.
 */
export function setAllHumanInteractionLocked(browser: Browser, locked: boolean): Promise<BrowserState> {
  for (const tab of browser.tabs.values()) tab.nativeInputEnvironmentGeneration += 1
  globalInputLockOf(browser).pendingChanges += 1
  return enqueueInteractionLockMutation(browser, () => applyAllHumanInteractionLocked(browser, locked))
    .finally(() => { globalInputLockOf(browser).pendingChanges -= 1 })
}

/**
 * Applies the global lock change: every tab shows it at once, and each page's
 * native guard follows in that page's turn. Locking closes Developer Tools.
 */
async function applyAllHumanInteractionLocked(browser: Browser, locked: boolean): Promise<BrowserState> {
  const previousLocked = browser.allHumanInteractionLocked
  const previousGloballyUnlockedTabIds = new Set(globalInputLockOf(browser).unlockedTabIds)
  browser.allHumanInteractionLocked = locked
  globalInputLockOf(browser).unlockedTabIds.clear()
  browser.layout()
  if (locked) {
    for (const tab of browser.tabs.values()) {
      if (tab.webContents.isDevToolsOpened()) tab.webContents.closeDevTools()
    }
  }
  publishChange(browser)
  // Each page's guard waits its turn behind that page's queued debugger work, for a bounded time.
  const results = await Promise.allSettled(
    [...browser.tabs.values()].map((tab) => settleGuard(browser, tab))
  )
  const errors = results
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map((result) => result.reason)
  if (errors.length) {
    browser.allHumanInteractionLocked = previousLocked
    for (const tabId of previousGloballyUnlockedTabIds) globalInputLockOf(browser).unlockedTabIds.add(tabId)
    browser.layout()
    const rollbackResults = await Promise.allSettled(
      [...browser.tabs.values()].map((tab) => settleGuard(browser, tab))
    )
    const rollbackErrors = rollbackResults
      .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      .map((result) => result.reason)
    publishChange(browser)
    if (rollbackErrors.length) {
      throw new LocalizedError('appErrors.inputLock.allNotRestored', undefined, { cause: new AggregateError([...errors, ...rollbackErrors]) })
    }
    if (errors.length === 1) throw errors[0]
    throw new LocalizedError('appErrors.inputLock.allNotUpdated', undefined, { cause: new AggregateError(errors) })
  }
  return browserState(browser)
}
