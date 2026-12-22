import type { ElectronApplication } from '@playwright/test'

type ElectronPages = Pick<typeof Electron.CrossProcessExports, 'app' | 'webContents'>

/**
 * Keeps getAllWebContents, in the main process of a launched app, from listing a page Electron is still constructing.
 *
 * Playwright's evaluate goes through the inspector, which may interrupt the app in the middle of `new WebContentsView`.
 * The new page is listed by then but has no contents yet, so asking it for its URL crashes the whole browser. The app's
 * own code is never interrupted there. Electron announces each page with web-contents-created once it is usable.
 */
export async function listOnlyFinishedPages(electron: ElectronPages): Promise<void> {
  // This function is evaluated too, so it lets whatever it interrupted finish before it takes the pages there are.
  await new Promise<void>((resolve) => setImmediate(resolve))
  const { app, webContents } = electron
  const listAll = webContents.getAllWebContents.bind(webContents)
  const finished = new WeakSet<Electron.WebContents>(listAll())
  app.prependListener('web-contents-created', (_event, contents) => { finished.add(contents) })
  webContents.getAllWebContents = () => listAll().filter((contents) => finished.has(contents))
}

/** Installs listOnlyFinishedPages in a launched app, before its test looks for pages. */
export async function installFinishedPages(app: ElectronApplication): Promise<void> {
  await app.evaluate(listOnlyFinishedPages)
}
