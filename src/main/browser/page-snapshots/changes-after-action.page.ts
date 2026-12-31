/** Runs in the page: resolves once its document has not changed for `quietMs`, or after `maxMs` on a page that never rests. */
export function pageAtRestInPage(quietMs: number, maxMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      observer.disconnect()
      clearTimeout(quiet)
      clearTimeout(limit)
      resolve()
    }
    const observer = new MutationObserver(() => {
      clearTimeout(quiet)
      quiet = setTimeout(done, quietMs)
    })
    let quiet = setTimeout(done, quietMs)
    const limit = setTimeout(done, maxMs)
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  })
}
