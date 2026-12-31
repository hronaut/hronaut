import { setTimeout as delay } from 'node:timers/promises'
import type { WebContents } from 'electron'
import { cssRuleChanges, type StyleSheetText } from '../../../shared/css-rule-changes.js'
import { ELEMENT_COMMENT_LIMITS } from '../../../shared/element-comments.js'
import { redactNetworkUrl } from '../../../shared/network-details.js'
import { publishChange } from '../browser-state/browser-state.js'
import type { BrowserTab } from '../browser-tab.js'
import type { Browser } from '../browser.js'
import { withDebugger } from '../debugger-lease/debugger-lease.js'
import { commentPage, currentCommentTarget } from './element-comments-state.js'

// What a person tries out in the Styles pane of Developer Tools is lost with the page. The rules they changed there are
// offered to them as a comment for the agent, which they send, change or discard.

const MAX_SHEETS = 200
const MAX_TEXT_CHARS = 4_000_000
/** Developer Tools never wait longer than this to open, as when a script holds the page they are opened to look into. */
const READ_LIMIT_MS = 1_000

interface StyleSheetHeader { styleSheetId: string; origin: string; sourceURL?: string; startLine?: number; isMutable?: boolean }

/** The texts of the page's stylesheets by their ids, or undefined when there are too many. The debugger is the caller's. */
async function readStyleSheets(webContents: WebContents): Promise<Map<string, StyleSheetText & { mutable: boolean; added: boolean }> | undefined> {
  const headers: StyleSheetHeader[] = []
  const listener = (_event: Electron.Event, method: string, params: unknown): void => {
    if (method === 'CSS.styleSheetAdded') headers.push((params as { header: StyleSheetHeader }).header)
  }
  webContents.debugger.on('message', listener)
  try {
    await webContents.debugger.sendCommand('DOM.enable')
    await webContents.debugger.sendCommand('CSS.enable')
    const sheets = new Map<string, StyleSheetText & { mutable: boolean; added: boolean }>()
    let chars = 0
    for (const { styleSheetId, origin, sourceURL, startLine = 0, isMutable = false } of headers.slice()) {
      if (origin !== 'regular' && origin !== 'inspector') continue
      const { text } = await webContents.debugger.sendCommand('CSS.getStyleSheetText', { styleSheetId }) as { text: string }
      chars += text.length
      if (sheets.size >= MAX_SHEETS || chars > MAX_TEXT_CHARS) return undefined
      const source = origin === 'regular' && /^https?:/iu.test(sourceURL ?? '') ? redactNetworkUrl(sourceURL!) : undefined
      sheets.set(styleSheetId, { text, startLine, mutable: isMutable, added: origin === 'inspector', ...(source ? { source } : {}) })
    }
    return sheets
  } finally {
    webContents.debugger.removeListener('message', listener)
  }
}

/**
 * Notes the page's stylesheets right before Developer Tools take the debugger over. Only a tab in an agent's workspace
 * has someone to send the changes to. Opening goes on without the note when the page does not answer in time.
 */
export async function noteStylesBeforeDevTools(tab: BrowserTab): Promise<void> {
  const { webContents, documentGeneration } = tab
  if (tab.elementComments) tab.elementComments.stylesBefore = undefined
  if (!tab.mcpGroupId || tab.dialog || !webContents.debugger.isAttached()) return
  const reading = readStyleSheets(webContents).catch(() => undefined)
  const sheets = await Promise.race([reading, delay(READ_LIMIT_MS, undefined, { ref: false })])
  if (!sheets || tab.documentGeneration !== documentGeneration) return
  tab.elementComments = { comments: [], ...tab.elementComments, stylesBefore: { sheets, documentGeneration } }
}

/** Once Developer Tools closed, offers the rules changed there as what the person's next comment is about. */
export async function offerStyleEdits(browser: Browser, tab: BrowserTab): Promise<void> {
  const before = tab.elementComments?.stylesBefore
  if (!before) return
  tab.elementComments!.stylesBefore = undefined
  const { webContents } = tab
  const samePage = (): boolean => !webContents.isDestroyed() && tab.webContents === webContents && tab.documentGeneration === before.documentGeneration
  if (!samePage() || !tab.mcpGroupId) return
  const keepDomEnabled = Boolean(tab.emulation.renderingDebug && Object.values(tab.emulation.renderingDebug).some(Boolean))
  const after = await withDebugger(browser, webContents, async () => {
    try {
      return await readStyleSheets(webContents)
    } finally {
      await webContents.debugger.sendCommand('CSS.disable').catch(() => undefined)
      if (!keepDomEnabled) await webContents.debugger.sendCommand('DOM.disable').catch(() => undefined)
    }
  })
  if (!after || !samePage() || currentCommentTarget(tab)) return
  // A stylesheet the page's scripts write to, or one it loaded since, changed without the person.
  const styles = [...after].flatMap(([id, sheet]) => {
    const old = before.sheets.get(id)
    return old ? old.mutable ? [] : cssRuleChanges(old, sheet) : sheet.added ? cssRuleChanges(undefined, sheet) : []
  }).slice(0, ELEMENT_COMMENT_LIMITS.styleChanges)
  if (!styles.length) return
  tab.elementComments = {
    comments: tab.elementComments?.comments ?? [],
    target: { subject: { styles }, url: redactNetworkUrl(tab.url), documentGeneration: tab.documentGeneration, page: commentPage(tab.url) }
  }
  publishChange(browser, false)
}
