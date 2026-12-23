import { join } from 'node:path'
import { app, autoUpdater as nativeAutoUpdater, dialog, protocol } from 'electron'
import { registerAppLifecycle, type AppQuitState } from './app-lifecycle.js'
import { WorkspaceMetadataError } from './browser/tab-store.js'
import { applySavedGraphicsAcceleration } from './graphics-acceleration.js'
import { enableNativeWebMcp } from './native-webmcp-switch.js'
import { applySavedSecureDns } from './settings/secure-dns.js'
import { createSettingsState, openSettings } from './settings/settings-runtime.js'
import { shouldStartMinimized } from './startup-launch.js'
import { showStartupFailureNotice, showWorkspaceRecoveryNotice } from './startup-notices.js'
import { createRuntime, type Runtime } from './startup/create-runtime.js'
import { openProfile } from './startup/open-profile.js'
import { logMainProcessErrors } from './uncaught-exceptions.js'
import { resolvedTheme, THEME_BACKGROUND } from './windows/appearance.js'
import { showStartupNoticeWindow } from './windows/startup-notice-window.js'
import { translate, type MessageKey, type MessageParameters } from '../shared/i18n.js'
import { isLoopbackHost } from '../shared/mcp-network.js'

logMainProcessErrors()

// What Chromium and Electron take only before Electron is ready.
enableNativeWebMcp(app.commandLine)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hronaut',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
])
if (process.env.HRONAUT_USER_DATA_DIR) {
  app.setPath('userData', process.env.HRONAUT_USER_DATA_DIR)
} else if (!app.isPackaged) {
  app.setPath('userData', join(app.getPath('appData'), 'hronaut-dev'))
}
const graphicsAccelerationInUse = applySavedGraphicsAcceleration(app, join(app.getPath('userData'), 'settings.json'))

const mcpHost = process.env.HRONAUT_MCP_HOST || '127.0.0.1'
if (!isLoopbackHost(mcpHost)) {
  throw new Error('HRONAUT_MCP_HOST must be a loopback host. Use an authenticated TLS proxy for remote access.')
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

const quit: AppQuitState = { quitting: false }
// Installing an update on macOS closes every window before before-quit. Those closes must quit rather than hide the
// window in the tray, which stopped the install, or ask again about the downloads the person already chose to cancel.
if (process.platform === 'darwin') nativeAutoUpdater.on('before-quit-for-update', () => { quit.quitting = true })

const settings = createSettingsState()
/** The running app, once startup created it; until then only `showRequested` waits for it. */
let runtime: Runtime | null = null
/** Whether the person asked to see the window before there was one, as by opening Hronaut again while it starts. */
let showRequested = false

/**
 * Startup once Electron is ready and this process owns the profile, in stages that each start from what the one before
 * finished: read the settings; read the rest of the profile; create the window, the browser and their services
 * together; load the shell and the saved workspaces; then serve agents. A stage's result has no part missing, so a new
 * dependency belongs in the stage that can hand it over complete rather than in a field that is filled later.
 */
async function startRuntime(): Promise<void> {
  await openSettings(settings, { mcpAuthDisabled: process.env.HRONAUT_DISABLE_MCP_AUTH === '1' })
  // Before any page or request looks up an address.
  applySavedSecureDns(app, settings.current)
  const startMinimized = shouldStartMinimized(settings.current, {
    platform: process.platform, argv: process.argv, wasOpenedAtLogin: settings.startupLaunchManager.wasOpenedAtLogin()
  })
  try {
    const profile = await openProfile(settings, mcpHost)
    runtime = createRuntime({ profile, quit, graphicsAccelerationInUse, showRequested })
    await runtime.open(startMinimized)
  } catch (error) {
    if (!(error instanceof WorkspaceMetadataError)) throw error
    await showWorkspaceRecoveryNotice(notices, error)
    return
  }
  await runtime.serve(startMinimized)
}

const notices: Parameters<typeof showStartupFailureNotice>[0] = {
  text: (key: MessageKey, parameters?: MessageParameters) => translate(settings.resolvedLocale, key, parameters),
  showStartupNotice: (notice) => {
    const theme = resolvedTheme(settings.current.theme)
    return showStartupNoticeWindow(notice, { theme, background: THEME_BACKGROUND[theme], locale: settings.resolvedLocale })
  },
  showMessageBox: (options) => runtime ? runtime.showMessageBox(options) : dialog.showMessageBox(options)
}

registerAppLifecycle(app, {
  gotLock,
  quitRequestedAtStartup: process.argv.includes('--quit'),
  quit,
  settings: () => settings.current,
  showWindow: () => {
    if (runtime) runtime.showWindow()
    else showRequested = true
  },
  startRuntime,
  startupFailed: (error) => showStartupFailureNotice(notices, error),
  runtime: () => runtime
})
