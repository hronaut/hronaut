import type { WalletCreateInput, WalletDescriptor } from '../../shared/wallet.js'
import type { WalletSecretPort } from './signer-rpc.js'
import { LocalizedError } from '../localized-error.js'

interface WalletOnboardingService {
  generate(input: WalletCreateInput, phrase: WalletSecretPort): Promise<WalletDescriptor>
  confirmRecovery(walletId: string): Promise<WalletDescriptor>
  remove(walletId: string): Promise<boolean>
}

/** The English message the error keeps when the person did not confirm that they saved the recovery phrase. */
export const WALLET_RECOVERY_CANCELLED_MESSAGE = 'Wallet creation cancelled before recovery confirmation'

async function discardUnconfirmedWallet(service: WalletOnboardingService, walletId: string): Promise<void> {
  try {
    if (await service.remove(walletId)) return
  } catch {
    // Replace storage errors with a stable non-secret message below.
  }
  throw new LocalizedError('appErrors.wallet.recoveryRollbackFailed')
}

/** Keeps a new wallet only once the person confirms that they saved the recovery phrase the signer sent to the port. */
export async function generateWalletWithRecoveryConfirmation(
  service: WalletOnboardingService,
  input: WalletCreateInput,
  phrase: WalletSecretPort,
  requestConfirmation: (wallet: WalletDescriptor) => Promise<boolean>
): Promise<WalletDescriptor> {
  const generated = await service.generate(input, phrase)
  let accepted: boolean
  try {
    accepted = await requestConfirmation(generated)
  } catch {
    await discardUnconfirmedWallet(service, generated.id)
    throw new LocalizedError('appErrors.wallet.recoveryFailed')
  }

  if (!accepted) {
    await discardUnconfirmedWallet(service, generated.id)
    throw new LocalizedError('appErrors.wallet.recoveryCancelled')
  }

  try {
    return await service.confirmRecovery(generated.id)
  } catch {
    await discardUnconfirmedWallet(service, generated.id)
    throw new LocalizedError('appErrors.wallet.recoveryFailed')
  }
}
