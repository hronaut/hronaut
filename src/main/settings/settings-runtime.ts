import { app, nativeTheme, type Session } from 'electron'
import { join, resolve } from 'node:path'
import { createDownloadFolder } from '../download-folder.js'
import { commitRuntimeSetting } from './runtime-setting-commit.js'
import { DEFAULT_SETTINGS, SettingsStore } from './settings-store.js'
import type { Browser, BrowserOptions } from '../browser/browser.js'
import { StartupLaunchManager } from '../startup-launch.js'
import type { MainWindowRefs } from '../windows/main-window.js'
import { translate, type MessageKey, type MessageParameters } from '../../shared/i18n.js'
import { resolveLocalePreference, resolveSupportedLocale } from '../../shared/locale.js'
import { isValidMcpPort } from '../../shared/mcp-port.js'
import type { AppSettings, RendererSettingsState, SupportedLocale } from '../../shared/types.js'
import { setDownloadPreferences } from '../browser/downloads/browser-downloads.js'
import type { EventSender } from '../../shared/ipc/channel.js'
import { SETTINGS_IPC } from '../../shared/ipc/settings.js'

/**
 * The settings the app runs with, the interface language and the operating system's launch at login setting. index.ts
 * creates it with the defaults, which a failure to read the settings is told with, and openSettings reads the saved ones
 * before anything else starts. A committed update replaces the current and saved settings together; every reader reads
 * the fields when it runs, so it always sees the committed values.
 */
export interface SettingsState {
  /** The settings file. */
  store: SettingsStore
  /** The settings as saved, without the overrides from the environment; resetting the MCP settings starts from them. */
  persisted: AppSettings
  /** The settings the app runs with: the saved ones with the environment's MCP port and authentication overrides. */
  current: AppSettings
  /** The operating system's language, read when settings load and when the language preference returns to it. */
  systemLocale: SupportedLocale
  /** The interface language: the preferred one, or the system's while the preference follows the system. */
  resolvedLocale: SupportedLocale
  /** The settings updates still running, chained so each starts from the one before; shutdown waits for them. */
  mutationQueue: Promise<void>
  /** The operating system's launch at login setting; settings IPC changes it too. */
  startupLaunchManager: StartupLaunchManager
}

/** The settings before they are read: the defaults, in English. */
export function createSettingsState(): SettingsState {
  return {
    store: new SettingsStore(join(app.getPath('userData'), 'settings.json')),
    persisted: { ...DEFAULT_SETTINGS },
    current: { ...DEFAULT_SETTINGS },
    systemLocale: 'en-US',
    resolvedLocale: 'en-US',
    mutationQueue: Promise.resolve(),
    startupLaunchManager: new StartupLaunchManager({
      platform: process.platform,
      isPackaged: app.isPackaged,
      executablePath: process.platform === 'linux' && process.env.APPIMAGE
        ? resolve(process.env.APPIMAGE)
        : process.execPath,
      autostartDirectory: join(app.getPath('appData'), 'autostart'),
      nativeLoginItems: app,
      warn: (message, error) => { console.warn(`[startup] ${message}:`, error) }
    })
  }
}

/**
 * Reads the saved settings with the environment's overrides, `HRONAUT_MCP_PORT` and, by `mcpAuthDisabled`,
 * `HRONAUT_DISABLE_MCP_AUTH`, and matches the launch at login setting to the operating system's.
 */
export async function openSettings(state: SettingsState, options: { mcpAuthDisabled: boolean }): Promise<void> {
  state.persisted = await state.store.load()
  await state.store.save(state.persisted)
  state.current = { ...state.persisted }
  state.systemLocale = resolveSupportedLocale(app.getLocale())
  state.resolvedLocale = resolveLocalePreference(state.current.languagePreference, state.systemLocale)
  if (process.env.HRONAUT_MCP_PORT !== undefined) {
    const overriddenPort = Number(process.env.HRONAUT_MCP_PORT)
    if (!isValidMcpPort(overriddenPort)) throw new Error('HRONAUT_MCP_PORT must be an integer from 1024 through 65535')
    state.current = { ...state.current, mcpPort: overriddenPort }
  }
  if (options.mcpAuthDisabled) state.current = { ...state.current, mcpAuthentication: false }
  if (app.isPackaged) await reconcileStartupSetting(state)
}

async function reconcileStartupSetting(state: SettingsState): Promise<void> {
  try {
    const launchAtStartup = await state.startupLaunchManager.isEnabled()
    if (launchAtStartup !== state.current.launchAtStartup) await commitSettings(state, { launchAtStartup })
  } catch (error) {
    console.warn('[startup] Could not read the operating-system startup setting:', error)
  }
}

/**
 * Saves updates to the settings, after `applyRuntime` applied them, and only then makes them current. Updates run one
 * after another, each from what the one before saved.
 */
function commitSettings(
  state: SettingsState,
  updates: Partial<AppSettings>,
  applyRuntime?: (value: AppSettings) => void | Promise<void>
): Promise<AppSettings> {
  let committed: AppSettings | undefined
  const operation = state.mutationQueue.then(async () => {
    const previous = state.current
    const next = { ...state.current, ...updates }
    const nextPersisted = { ...state.persisted, ...updates }
    if (applyRuntime) {
      await commitRuntimeSetting({
        previous,
        next,
        apply: applyRuntime,
        persist: () => state.store.save(nextPersisted)
      })
    } else {
      await state.store.save(nextPersisted)
    }
    state.persisted = nextPersisted
    state.current = next
    committed = { ...state.current }
  })
  state.mutationQueue = operation.catch(() => undefined)
  return operation.then(() => committed!)
}

interface SettingsRuntimeHost {
  /** The settings and the interface language, which most of the main process reads. */
  state: SettingsState
  /** The material behind the main window's tab rail, which the renderer settings state reports. */
  mainWindowRefs: Pick<MainWindowRefs, 'material'>
  sendToShellWindows: EventSender
  /** The browser profile's session, whose download folder follows the setting. */
  persistentSession: Pick<Session, 'setDownloadPath'>
  /** The tab runtime, whose downloads follow the settings. */
  tabs(): Browser
}

/** Where the browser saves downloads and whether it asks, from the settings, with the folder its save dialogs start in. */
type BrowserDownloadOptions = Pick<BrowserOptions, 'downloadDirectory' | 'askWhereToSaveDownloads' | 'getSaveDialogDirectory' | 'setSaveDialogDirectory'>

/**
 * Settings at runtime: translating into the interface language, committing updates one after another so each is saved
 * before it becomes current, telling both shell windows, and the download folder.
 */
export function createSettingsRuntime(host: SettingsRuntimeHost): {
  text(key: MessageKey, parameters?: MessageParameters): string
  defaultDownloadDirectory(): string
  effectiveDownloadDirectory(value?: AppSettings): string
  updateSettings(
    updates: Partial<AppSettings>,
    applyRuntime?: (value: AppSettings) => void | Promise<void>
  ): Promise<AppSettings>
  currentRendererSettingsState(): RendererSettingsState
  applyDownloadSettings(updates: Partial<AppSettings>): Promise<AppSettings>
  browserDownloadOptions(): BrowserDownloadOptions
  publishSettings(): void
} {
  function text(key: MessageKey, parameters?: MessageParameters): string {
    return translate(host.state.resolvedLocale, key, parameters)
  }

  function defaultDownloadDirectory(): string {
    return resolve(process.env.HRONAUT_DOWNLOAD_DIR || app.getPath('downloads'))
  }

  function effectiveDownloadDirectory(value: AppSettings = host.state.current): string {
    return resolve(value.downloadDirectory || defaultDownloadDirectory())
  }

  function updateSettings(
    updates: Partial<AppSettings>,
    applyRuntime?: (value: AppSettings) => void | Promise<void>
  ): Promise<AppSettings> {
    return commitSettings(host.state, updates, applyRuntime)
  }

  function currentRendererSettingsState(): RendererSettingsState {
    return {
      settings: { ...host.state.current },
      systemTheme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
      systemLocale: host.state.systemLocale,
      resolvedLocale: host.state.resolvedLocale,
      windowMaterial: host.mainWindowRefs.material
    }
  }

  async function applyDownloadSettings(updates: Partial<AppSettings>): Promise<AppSettings> {
    const directory = effectiveDownloadDirectory({ ...host.state.current, ...updates })
    await createDownloadFolder(directory)
    const next = await updateSettings(updates)
    const committedDirectory = effectiveDownloadDirectory(next)
    host.persistentSession.setDownloadPath(committedDirectory)
    setDownloadPreferences(host.tabs(), committedDirectory, next.askWhereToSaveDownloads)
    publishSettings()
    return { ...host.state.current }
  }

  function browserDownloadOptions(): BrowserDownloadOptions {
    return {
      downloadDirectory: effectiveDownloadDirectory(),
      askWhereToSaveDownloads: host.state.current.askWhereToSaveDownloads,
      getSaveDialogDirectory: () => host.state.current.saveDialogDirectory,
      // A folder that could not be kept only leaves the next save dialog where it would have started. The folder is left
      // out of the warning, as it can name the person.
      setSaveDialogDirectory: (folder) => {
        void updateSettings({ saveDialogDirectory: folder }).catch((error: NodeJS.ErrnoException) => {
          console.warn(`[settings] The folder the next save dialog starts in could not be saved (${error.code ?? 'error'}).`)
        })
      }
    }
  }

  function publishSettings(): void {
    host.sendToShellWindows(SETTINGS_IPC.changed, host.state.current)
    host.sendToShellWindows(SETTINGS_IPC.rendererStateChanged, currentRendererSettingsState())
  }

  return {
    text,
    defaultDownloadDirectory,
    effectiveDownloadDirectory,
    updateSettings,
    currentRendererSettingsState,
    applyDownloadSettings,
    browserDownloadOptions,
    publishSettings
  }
}
