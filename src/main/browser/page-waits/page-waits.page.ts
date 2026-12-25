/** Runs in the page: the first of these texts the page's body or an open shadow root in it shows, or null. */
export function pageTextMatchInPage(candidates: string[]): string | null {
  const texts = [document.body?.innerText ?? '']
  // The body's rendered text leaves out what its shadow roots show.
  const scopes: Array<Document | ShadowRoot> = [document]
  for (let index = 0; index < scopes.length && index <= 2000; index++) {
    for (const element of scopes[index]!.querySelectorAll('*')) {
      if (!element.shadowRoot) continue
      scopes.push(element.shadowRoot)
      if (!element.checkVisibility()) continue
      for (const child of element.shadowRoot.children) {
        if (child instanceof HTMLElement && child.checkVisibility()) texts.push(child.innerText)
      }
    }
  }
  return candidates.find((candidate) => texts.some((text) => text.includes(candidate))) ?? null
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
