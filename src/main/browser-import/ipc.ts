import type { IpcMainInvokeEvent } from 'electron'
import type { TypedIpcMain } from '../typed-ipc.js'
import type { BrowserImportResponse } from '../../shared/browser-import.js'
import { BrowserImportService, type ImportDestination } from './service.js'
import { BrowserImportError } from './contracts.js'
import { homedir } from 'node:os'
import { discoverImportProfiles, linuxChromeConfigHome, linuxConfigHome, readImportCookies } from './source.js'
import type { BrowserImportProfile, BrowserImportResult } from '../../shared/browser-import.js'
import type { Cookie } from 'electron'
import { BROWSER_IMPORT_IPC } from '../../shared/ipc/browser-import.js'

interface Options {
  /** Where the handlers register; createRuntime passes the one that gives Hronaut's pages errors in the interface language. */
  ipcMain: Pick<TypedIpcMain, 'handle'>
  assertSender(event: IpcMainInvokeEvent): void
  destination(id: string): ImportDestination
  consent(profile: BrowserImportProfile, destination: ImportDestination): Promise<boolean>
  write(destination: ImportDestination, cookies: Cookie[]): Promise<BrowserImportResult>
}
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 256) throw new BrowserImportError('expired')
  return value
}
export function registerBrowserImportIpc(options: Options): () => void {
  const service = new BrowserImportService({ ...options, discover: () => discoverImportProfiles(homedir(), process.platform, linuxConfigHome(), linuxChromeConfigHome()), read: (profile, signal) => readImportCookies(profile, undefined, signal) })
  const handle = <T>(channel: string, run: (...values: unknown[]) => Promise<T>): void => {
    options.ipcMain.handle(channel, async (event, ...values: unknown[]): Promise<BrowserImportResponse<T>> => {
      options.assertSender(event)
      try { return { ok: true, value: await run(...values) } }
      catch (error) { return { ok: false, error: error instanceof BrowserImportError ? error.code : 'failed' } }
    })
  }
  handle(BROWSER_IMPORT_IPC.list, id => service.list(identifier(id)))
  handle(BROWSER_IMPORT_IPC.preview, (id, profile) => service.preview(identifier(id), identifier(profile)))
  handle(BROWSER_IMPORT_IPC.commit, (id, domains) => {
    if (!Array.isArray(domains) || domains.length > 20_000 || domains.some(d => typeof d !== 'string' || d.length > 253)) throw new BrowserImportError('expired')
    return service.commit(identifier(id), domains as string[])
  })
  options.ipcMain.handle(BROWSER_IMPORT_IPC.cancel, event => { options.assertSender(event); service.cancel() })
  return () => service.cancel()
}
