import { app, type MessageBoxOptions, type MessageBoxReturnValue } from 'electron'
import type { WorkspaceMetadataError } from './browser/tab-store.js'
import type { MessageKey, MessageParameters } from '../shared/i18n.js'
import type { StartupNotice } from './windows/startup-notice-window.js'

interface StartupNoticesHost {
  /** Translates into the interface language, or English while the settings could not be read. */
  text(key: MessageKey, parameters?: MessageParameters): string
  /** Shows a notice in a Hronaut window of its own until the person closes it; rejects when the window cannot. */
  showStartupNotice(notice: StartupNotice): Promise<void>
  /** Asks on the main window, or on its own while there is none. */
  showMessageBox(options: MessageBoxOptions): Promise<MessageBoxReturnValue>
}

/** Tells the person why saved workspaces could not start and how to recover, and quits once they read it. */
export async function showWorkspaceRecoveryNotice(host: StartupNoticesHost, error: WorkspaceMetadataError): Promise<void> {
  // Do not publish raw metadata, paths or filesystem/parser errors.
  console.error(`[startup] Workspace metadata rejected: ${error.reason}`)
  const notice = {
    title: host.text('native.dialog.workspaceRecoveryTitle'),
    message: host.text('native.dialog.workspaceRecoveryMessage'),
    detail: host.text('native.dialog.workspaceRecoveryDetail'),
    quit: host.text('native.menu.quit')
  }
  try {
    await host.showStartupNotice(notice)
  } catch {
    // The system dialog still tells the person when Hronaut's own window cannot.
    console.error('[startup] Could not open the workspace recovery window; showing the system dialog instead.')
    try {
      await host.showMessageBox({ type: 'error', title: notice.title, message: notice.message, detail: notice.detail,
        buttons: [notice.quit], defaultId: 0, cancelId: 0, noLink: true })
    } catch { console.error('[startup] Could not display workspace recovery notice.') }
  } finally { app.quit() }
}

/**
 * Tells the person Hronaut could not start, and quits once they read it. A process that stayed without its window
 * would keep the profile, so opening Hronaut again would only ask it to show a window it does not have. The error
 * goes to the log only, as it can name files in the profile.
 */
export async function showStartupFailureNotice(host: StartupNoticesHost, error: unknown): Promise<void> {
  console.error('[startup] Hronaut could not start:', error)
  const notice = {
    title: host.text('native.dialog.startupFailedTitle'),
    message: host.text('native.dialog.startupFailedMessage'),
    detail: host.text('native.dialog.startupFailedDetail'),
    quit: host.text('native.menu.quit')
  }
  try {
    await host.showStartupNotice(notice)
  } catch {
    console.error('[startup] Could not open the startup failure window; showing the system dialog instead.')
    try {
      await host.showMessageBox({ type: 'error', title: notice.title, message: notice.message, detail: notice.detail,
        buttons: [notice.quit], defaultId: 0, cancelId: 0, noLink: true })
    } catch { console.error('[startup] Could not display the startup failure notice.') }
  } finally { app.quit() }
}
