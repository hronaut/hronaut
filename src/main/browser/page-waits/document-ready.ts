import type { WebContents } from 'electron'

/**
 * How long a page whose document is ready may go on loading its images, styles and frames before whoever opened it
 * goes on. Most pages finish well within it, so they are read complete; one slow image no longer holds the rest.
 */
export const DOCUMENT_READY_GRACE_MS = 1_000

// Chromium's code for a navigation that ended without a page, as a download or a 204 response does.
const ABORTED_NAVIGATION = -3

/**
 * Follows the page the tab opens from now on. `ready` resolves once that page's document is ready (its
 * DOMContentLoaded, by which its scripts ran) and it had DOCUMENT_READY_GRACE_MS to finish loading. A page that
 * moves on to another one meanwhile, as a sign-in redirect does, is ready once the other one is. It never rejects,
 * and never resolves when no page opens, so it is raced against the load itself; `stop` ends it.
 */
export function watchDocumentReady(webContents: WebContents): { ready: Promise<void>; stop(): void } {
  let resolveReady!: () => void
  const ready = new Promise<void>((resolve) => { resolveReady = resolve })
  let grace: ReturnType<typeof setTimeout> | undefined
  // The document shown while the watch runs, and whether its scripts ran. The page left behind counts as neither.
  let shown = false
  let documentReady = false
  const startGrace = (): void => {
    clearTimeout(grace)
    grace = setTimeout(resolveReady, DOCUMENT_READY_GRACE_MS)
  }
  const onNavigationStart = (_event: unknown, _url: string, isSameDocument: boolean, isMainFrame: boolean): void => {
    if (isMainFrame && !isSameDocument) clearTimeout(grace)
  }
  const onShown = (): void => {
    clearTimeout(grace)
    shown = true
    documentReady = false
  }
  const onFailed = (_event: unknown, code: number, _description: string, _url: string, isMainFrame: boolean): void => {
    if (!isMainFrame) return
    if (code !== ABORTED_NAVIGATION) onShown()
    else if (documentReady) startGrace()
  }
  const onDocumentReady = (): void => {
    if (!shown) return
    documentReady = true
    startGrace()
  }
  webContents.on('did-start-navigation', onNavigationStart)
  webContents.on('did-navigate', onShown)
  webContents.on('did-fail-provisional-load', onFailed)
  webContents.on('dom-ready', onDocumentReady)
  return {
    ready,
    stop: () => {
      clearTimeout(grace)
      webContents.removeListener('did-start-navigation', onNavigationStart)
      webContents.removeListener('did-navigate', onShown)
      webContents.removeListener('did-fail-provisional-load', onFailed)
      webContents.removeListener('dom-ready', onDocumentReady)
    }
  }
}
