import { webContents as electronWebContents, type WebContents } from 'electron'
import { SHELL_IPC } from '../../../shared/ipc/shell.js'
import { sendTo } from '../../typed-ipc.js'
import type { Browser } from '../browser.js'
import type { BrowserTab } from '../browser-tab.js'
import { publishChange } from '../browser-state/browser-state.js'
import { markTabActiveInGroup, writeActiveTabId } from '../tab-selection/active-tab.js'
import { pickedFieldOf } from '../tab-selection/picked-field.js'

/**
 * Follows focus moving into the page. While trusted chrome covers the pages,
 * the page gives keyboard focus back to the window on the next turn unless
 * an agent's input put it there, and is reported so that a question over it
 * can give it back once answered. A page whose input is locked gives it back
 * too. Otherwise the tab becomes recently active
 * and wakes if it sleeps, and an agent focusing the other split pane makes
 * that pane the active tab.
 */
export function attachPageFocusEvents(browser: Browser, tab: BrowserTab, webContents: WebContents): void {
  webContents.on('focus', () => {
    if (browser.restoringLayout) return
    if (browser.browserContentOccluded && !browser.agentInputWebContents.has(webContents.id)) {
      // A page kept on screen for its snapshot must not take keyboard focus from trusted chrome.
      // Chromium can ignore a re-entrant transfer from this callback, so restore on the next turn.
      setImmediate(() => {
        if (
          browser.browserContentOccluded
          && !browser.window.isDestroyed()
          && browser.window.isFocused()
          && !webContents.isDestroyed()
          && electronWebContents.getFocusedWebContents()?.id === webContents.id
        ) {
          // Such as when the person comes back to the window they left in this page: a question over it gives it back.
          browser.options.onCoveredPageKeyboard?.(webContents)
          browser.window.webContents.focus()
        }
      })
      return
    }
    keepKeyboardFromLockedPage(browser, tab, webContents)
    tab.lastActiveAt = performance.now()
    // The person goes on in the page, which the tab gives the keyboard when it is shown again.
    tab.fieldFocusOnReturn = undefined
    pickedFieldOf(browser).current = undefined
    if (tab.sleeping) void browser.wakeTab(tab.id).catch((error) => console.error('[browser] Could not wake focused tab:', error))
    // A WebContentsView can receive a delayed programmatic focus while its
    // sibling is being restored. Human split-pane activation is handled by
    // the native mouse event below; explicit agent focus remains intentional.
    if (!browser.agentInputWebContents.has(webContents.id) || !browser.splitViewContains(tab.id) || browser.activeTabId === tab.id) return
    writeActiveTabId(browser, tab.id)
    markTabActiveInGroup(browser, tab)
    publishChange(browser)
  })
  // Electron gives a page the keyboard as it navigates, such as when F5 reloads it, without reporting its focus.
  webContents.on('did-navigate', () => {
    if (browser.activeTabId === tab.id) keepKeyboardFromLockedPage(browser, tab, webContents)
  })
}

/**
 * Gives the keyboard a locked page took back to the window, on the next turn, as above: after a click there, whose
 * press takes it from the window though the page reports no focus, as the page is focused, or as it navigates. The lock drops every key
 * in the page before Hronaut sees it, so the browser's own keys, such as F5 and Ctrl+T, were dead there.
 */
export function keepKeyboardFromLockedPage(browser: Browser, tab: BrowserTab, webContents: WebContents): void {
  if (!browser.isHumanInteractionLocked(tab) || browser.agentInputWebContents.has(webContents.id)) return
  setImmediate(() => {
    if (
      !browser.isHumanInteractionLocked(tab)
      || browser.agentInputWebContents.has(webContents.id)
      || browser.window.isDestroyed()
      || !browser.window.isFocused()
      || webContents.isDestroyed()
    ) return
    const focused = electronWebContents.getFocusedWebContents()
    if (focused && focused.id !== webContents.id) return
    // Told first, so an address field that had the keyboard before opens no suggestions.
    sendTo(browser.window.webContents, SHELL_IPC.keyboardGivenBack)
    browser.window.webContents.focus()
  })
}
