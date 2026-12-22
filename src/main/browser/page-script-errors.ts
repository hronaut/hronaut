import { Script } from 'node:vm'
import type { WebContents } from 'electron'

type ScriptedPage = Pick<WebContents, 'executeJavaScript' | 'executeJavaScriptInIsolatedWorld'>

/** How every script `pageScript` and `pageFunctionExpression` build starts, so those need no check. */
const PAGE_FUNCTION_START = '(() => { \'use strict\'; return '
/** What a script may open with and still be an expression in brackets, though on its own it is a statement. */
const STATEMENT_START = /^(?:\s|\/\/[^\n]*\n|\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/)*(?:\{|(?:async\s+)?function\b|class\b)/

/** The script without the semicolons it ends with, when it is one expression; undefined when it is statements. */
function expressionOf(script: string): string | undefined {
  if (script.startsWith(PAGE_FUNCTION_START)) return script
  if (STATEMENT_START.test(script)) return undefined
  const expression = script.replace(/[\s;]+$/, '')
  try {
    // Compiled to be checked, and never run here.
    void new Script(`(${expression}\n)`)
    return expression
  } catch {
    return undefined
  }
}

/**
 * The script with whatever it throws handed back as a rejection. The value it returns stays its own. Electron passes
 * an Error's message on, but shows a DOMException, or a thrown value that is no Error, as "[object Object]".
 */
function rejectingWhatItThrows(script: string): string {
  const expression = expressionOf(script)
  if (expression === undefined) return script
  return `(() => { const rejection = async (error) => { if (error instanceof Error && !(error instanceof DOMException)) throw error; `
    + `throw new Error(error instanceof DOMException ? error.name + ': ' + error.message : String(error)) }; `
    + `try { const result = (${expression}\n); `
    + `return result instanceof Promise ? (async () => { try { return await result } catch (error) { return rejection(error) } })() : result `
    + `} catch (error) { return rejection(error) } })()`
}

/**
 * When a page script throws, Electron rejects the call with "Script failed to execute" and nothing more, and the page
 * gets the error as its own uncaught one: its `window.onerror` and error reporting saw Hronaut's "no element for this
 * ref", the tab's console and an agent's page errors blamed it on the website, and the agent never read the reason.
 * Installed once on each tab's page, below the other guards, this makes a script that is an expression, as every one
 * of Hronaut's is, reject the call with its own error and leave the page out of it. A script of several statements,
 * which only an agent or a person writes, runs as it is.
 */
export function keepPageScriptErrorsFromPage(page: ScriptedPage): void {
  const executeJavaScript = page.executeJavaScript.bind(page)
  const executeJavaScriptInIsolatedWorld = page.executeJavaScriptInIsolatedWorld.bind(page)
  page.executeJavaScript = (script, ...rest) => executeJavaScript(rejectingWhatItThrows(script), ...rest)
  page.executeJavaScriptInIsolatedWorld = (worldId, scripts, ...rest) => executeJavaScriptInIsolatedWorld(
    worldId,
    scripts.map(source => ({ ...source, code: rejectingWhatItThrows(source.code) })),
    ...rest
  )
}
