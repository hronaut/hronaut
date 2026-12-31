import type { WebContents } from 'electron'
import type { Browser } from '../browser.js'
import { findTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { ISOLATED_WORLDS } from '../isolated-worlds.js'
import { withRenderableTab } from '../renderable-tab/renderable-tab.js'
import { commentMarksScript, type PageCommentMark } from '../page-scripts.js'

// While the comments panel is open, the shown page carries each open comment's number at its element. The marks are the
// person's: no screenshot, PDF or visual comparison shows them.

interface CommentMarks {
  /** The tab each window of the shell shows the comments of, by the window's page id. */
  shownBy: Map<number, string>
  /** How many captures of a page are under way. */
  captures: Map<WebContents, number>
  /** The pages whose reloads are followed. */
  followed: WeakSet<WebContents>
}

const marksOf = new WeakMap<Browser, CommentMarks>()

function commentMarks(browser: Browser): CommentMarks {
  let marks = marksOf.get(browser)
  if (!marks) marksOf.set(browser, marks = { shownBy: new Map(), captures: new Map(), followed: new WeakSet() })
  return marks
}

/** The page a comment was written on, without the query and fragment its saved address leaves out. */
const pagePath = (url: string): string => url.split(/[?#]/u, 1)[0]!

function marksFor(browser: Browser, tab: BrowserTab): PageCommentMark[] {
  const marks = commentMarks(browser)
  if (![...marks.shownBy.values()].includes(tab.id) || marks.captures.has(tab.webContents)) return []
  return (tab.elementComments?.comments ?? [])
    .filter(comment => !comment.resolved && pagePath(comment.url) === pagePath(tab.url))
    .flatMap(({ number, element }) => element ? [{ number, selector: element.selector, tag: element.tag }] : [])
}

async function draw(browser: Browser, tab: BrowserTab): Promise<void> {
  const { webContents } = tab
  if (webContents.isDestroyed()) return
  await webContents.executeJavaScriptInIsolatedWorld(
    ISOLATED_WORLDS.commentMarks, [{ code: commentMarksScript(marksFor(browser, tab)) }], false
  ).catch(() => undefined)
}

/** Draws the marks of the tab's comments again, after one was added, resolved or deleted. */
export function drawCommentMarks(browser: Browser, tab: BrowserTab): void {
  if ([...commentMarks(browser).shownBy.values()].includes(tab.id)) void draw(browser, tab)
}

/** A window of the shell shows the comments of the tab, or of none. */
export function showCommentMarks(browser: Browser, shellId: number, tabId: string | null): void {
  const marks = commentMarks(browser)
  const before = marks.shownBy.get(shellId)
  if (tabId === null) marks.shownBy.delete(shellId)
  else marks.shownBy.set(shellId, tabId)
  for (const id of new Set([before, tabId])) {
    const tab = id ? findTab(browser, id) : undefined
    if (!tab || tab.webContents.isDestroyed()) continue
    void draw(browser, tab)
    if (marks.followed.has(tab.webContents)) continue
    marks.followed.add(tab.webContents)
    const redraw = (): void => drawCommentMarks(browser, tab)
    tab.webContents.on('dom-ready', redraw)
    tab.webContents.on('did-navigate-in-page', redraw)
  }
}

/** Runs a capture of the tab's page without the marks on it. */
async function withoutCommentMarks<T>(browser: Browser, tab: BrowserTab, capture: () => Promise<T>): Promise<T> {
  const { shownBy, captures } = commentMarks(browser)
  if (![...shownBy.values()].includes(tab.id)) return capture()
  const { webContents } = tab
  captures.set(webContents, (captures.get(webContents) ?? 0) + 1)
  try {
    await draw(browser, tab)
    return await capture()
  } finally {
    const left = captures.get(webContents)! - 1
    if (left) captures.set(webContents, left)
    else captures.delete(webContents)
    drawCommentMarks(browser, tab)
  }
}

/** Runs a capture of the tab's page as withRenderableTab does, without the marks on the page. */
export function captureTabPage<T>(browser: Browser, tab: BrowserTab, capture: () => Promise<T>,
  mode?: Parameters<typeof withRenderableTab>[3]): Promise<T> {
  return withoutCommentMarks(browser, tab, () => withRenderableTab(browser, tab, capture, mode))
}
