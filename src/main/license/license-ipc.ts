import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import { commercialLicensePurchaseHandler, trialFeedbackHandler } from './commercial-license-links.js'
import type { CommercialLicenseState } from '../../shared/types.js'
import { LICENSE_IPC } from '../../shared/ipc/license.js'

interface LicenseIpcHost {
  assertTrustedSender: SenderCheck
  currentCommercialLicenseState(): CommercialLicenseState
  activateCommercialLicense(value: unknown): Promise<CommercialLicenseState>
  refreshCommercialLicense(): Promise<CommercialLicenseState>
  deactivateCommercialLicense(): Promise<CommercialLicenseState>
  openExternal(url: string): Promise<void>
}

/** Dependencies stay lazy because handlers are registered before the window loads. */
export function registerLicenseIpc(ipcMain: Pick<TypedIpcMain, 'handle'>, host: LicenseIpcHost): void {
  ipcMain.handle(LICENSE_IPC.getState, host.assertTrustedSender, () => {
    return host.currentCommercialLicenseState()
  })
  ipcMain.handle(LICENSE_IPC.activate, host.assertTrustedSender, (_event, licenseKey: unknown) => {
    return host.activateCommercialLicense(licenseKey)
  })
  ipcMain.handle(LICENSE_IPC.refresh, host.assertTrustedSender, () => {
    return host.refreshCommercialLicense()
  })
  ipcMain.handle(LICENSE_IPC.deactivate, host.assertTrustedSender, () => {
    return host.deactivateCommercialLicense()
  })
  ipcMain.handle(LICENSE_IPC.openPurchase, host.assertTrustedSender, commercialLicensePurchaseHandler((url) => host.openExternal(url)))
  ipcMain.handle(LICENSE_IPC.openTrialFeedback, host.assertTrustedSender, trialFeedbackHandler((url) => host.openExternal(url)))
}
