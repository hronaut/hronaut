import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import type { BrowserImportResponse } from '../../shared/browser-import.js'
import { BrowserImportService, type ImportDestination } from './service.js'
import { BrowserImportError, type DestinationSites, type ImportSite } from './contracts.js'
import { homedir } from 'node:os'
import { discoverImportProfiles, linuxChromeConfigHome, linuxConfigHome, readImportCookies } from './source.js'
import type { BrowserImportExistingChoice, BrowserImportProfile, BrowserImportResult } from '../../shared/browser-import.js'
import { BROWSER_IMPORT_IPC } from '../../shared/ipc/browser-import.js'

interface Options {
  /** Where the handlers register; createRuntime passes the one that gives Hronaut's pages errors in the interface language. */
  ipcMain: Pick<TypedIpcMain, 'handle'>
  assertSender: SenderCheck
  destination(id: string): ImportDestination
  consent(profile: BrowserImportProfile, destination: ImportDestination): Promise<boolean>
  inspect(destination: ImportDestination): Promise<DestinationSites>
  write(destination: ImportDestination, sites: ImportSite[], existing: BrowserImportExistingChoice): Promise<BrowserImportResult>
}
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 256) throw new BrowserImportError('expired')
  return value
}
export function registerBrowserImportIpc(options: Options): () => void {
  const service = new BrowserImportService({ ...options, discover: () => discoverImportProfiles(homedir(), process.platform, linuxConfigHome(), linuxChromeConfigHome()), read: (profile, signal) => readImportCookies(profile, undefined, signal) })
  const handle = <T>(channel: string, run: (...values: unknown[]) => Promise<T>): void => {
    options.ipcMain.handle(channel, options.assertSender, async (_event, ...values: unknown[]): Promise<BrowserImportResponse<T>> => {
      try { return { ok: true, value: await run(...values) } }
      catch (error) { return { ok: false, error: error instanceof BrowserImportError ? error.code : 'failed' } }
    })
  }
  handle(BROWSER_IMPORT_IPC.list, id => service.list(identifier(id)))
  handle(BROWSER_IMPORT_IPC.preview, (id, profile) => service.preview(identifier(id), identifier(profile)))
  handle(BROWSER_IMPORT_IPC.commit, (id, domains, existing) => {
    if (!Array.isArray(domains) || domains.length > 20_000 || domains.some(d => typeof d !== 'string' || d.length > 253)) throw new BrowserImportError('expired')
    if (existing !== 'replace' && existing !== 'keep') throw new BrowserImportError('expired')
    return service.commit(identifier(id), domains as string[], existing)
  })
  options.ipcMain.handle(BROWSER_IMPORT_IPC.cancel, options.assertSender, () => { service.cancel() })
  return () => service.cancel()
}
