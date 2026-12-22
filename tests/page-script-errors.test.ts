import { createContext, runInContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { keepPageScriptErrorsFromPage } from '../src/main/browser/page-script-errors.js'
import { pageScript } from '../src/shared/page-script.js'

// An agent's stale ref reached the website: Electron answered only "Script failed to execute", and fired Hronaut's own
// error as the page's uncaught one, for the page's error reporting and the agent's page errors to blame on the site.

/** A page as Electron runs scripts in it: a script that throws is the page's uncaught error, and the call says no more. */
function fakePage() {
  const uncaught: string[] = []
  const sent: string[] = []
  const world = createContext({ DOMException })
  const run = async (script: string): Promise<unknown> => {
    sent.push(script)
    let result: unknown
    try {
      result = runInContext(script, world)
    } catch (error) {
      uncaught.push(String(error))
      throw new Error('Script failed to execute')
    }
    return result
  }
  const page = {
    executeJavaScript: run,
    executeJavaScriptInIsolatedWorld: (_worldId: number, scripts: Array<{ code: string }>) => run(scripts[0]!.code)
  }
  keepPageScriptErrorsFromPage(page as never)
  return { page, uncaught, sent }
}

describe('errors a page script throws', () => {
  it('rejects the call with the script\'s own error, and leaves the page out of it, in either world', async () => {
    const { page, uncaught } = fakePage()
    const script = pageScript((ref: string) => { throw new Error(`No element ${ref}`) }, 'e4')
    await expect(page.executeJavaScript(script)).rejects.toMatchObject({ message: 'No element e4' })
    await expect(page.executeJavaScriptInIsolatedWorld(7, [{ code: script }])).rejects.toMatchObject({ message: 'No element e4' })
    await expect(page.executeJavaScript('missing.value;')).rejects.toMatchObject({ message: 'missing is not defined' })
    expect(uncaught).toEqual([])
  })

  it('names a DOMException and a thrown value, which Electron would show as an object', async () => {
    const { page } = fakePage()
    await expect(page.executeJavaScript('(() => { throw new DOMException("bad selector", "SyntaxError") })()'))
      .rejects.toMatchObject({ message: 'SyntaxError: bad selector' })
    await expect(page.executeJavaScript('(async () => { throw "plain" })()')).rejects.toMatchObject({ message: 'plain' })
  })

  it('returns what the script does, as it is', async () => {
    const { page } = fakePage()
    await expect(page.executeJavaScript('({ width: 3 })')).resolves.toEqual({ width: 3 })
    await expect(page.executeJavaScript('Promise.resolve(5) // later')).resolves.toBe(5)
    await expect(page.executeJavaScript('1 + 1;\n')).resolves.toBe(2)
  })

  it('leaves a script that is no expression unchanged', async () => {
    const { page, sent } = fakePage()
    const scripts = ['const a = 1; a + 1', '{ a: 1 }', '/* f */ function f() { return 1 }', 'class A {}', 'if (true) 4']
    for (const script of scripts) await page.executeJavaScript(script)
    expect(sent).toEqual(scripts)
  })

  it('reads a script that opens with a long run of comment marks at once', async () => {
    const { page } = fakePage()
    const startedAt = performance.now()
    await expect(page.executeJavaScript('/*' + '*//*'.repeat(5_000) + '*/ 7')).resolves.toBe(7)
    expect(performance.now() - startedAt).toBeLessThan(1_000)
  })
})
