/** Runs in the page: the first of these texts the page's body shows, or null. */
export function pageTextMatchInPage(candidates: string[]): string | null {
  const pageText = document.body?.innerText ?? ''
  return candidates.find((candidate) => pageText.includes(candidate)) ?? null
}

/**
 * Runs in the page: resolves at the page's next change that a document-wide observer sees, or once `waitMs` pass. What
 * it cannot see, such as a finished animation or a change inside a shadow root, is found when the wait passes.
 */
export function nextPageChangeInPage(waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      observer.disconnect()
      clearTimeout(timer)
      resolve()
    }
    const observer = new MutationObserver(done)
    const timer = setTimeout(done, waitMs)
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  })
}
