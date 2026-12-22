import { walletAllowsWorkspace, type WalletChainFamily, type WalletDescriptor } from '../../../shared/wallet.js'
import type { WalletService } from '../service.js'
import type { WalletBrokerContext } from './broker-types.js'

/** Which wallets a page or an agent may use: the ones attached to its workspace, and only with the person's approval. */
export class WorkspaceWallets {
  constructor(private readonly service: WalletService, private readonly now: () => Date) {}

  accessible(context: WalletBrokerContext, family: WalletChainFamily): WalletDescriptor[] {
    return this.service.list().filter((wallet) => wallet.chainFamily === family && walletAllowsWorkspace(wallet, context.workspaceId))
  }

  requireAccessible(context: WalletBrokerContext, walletId: string): WalletDescriptor {
    const wallet = this.require(walletId)
    if (!walletAllowsWorkspace(wallet, context.workspaceId)) {
      throw new Error('Wallet is not attached to the requesting workspace')
    }
    return wallet
  }

  require(walletId: string): WalletDescriptor {
    const wallet = this.service.list().find((entry) => entry.id === walletId)
    if (!wallet) throw new Error('Wallet not found')
    return wallet
  }

  select(wallets: WalletDescriptor[]): WalletDescriptor {
    const wallet = wallets.find((entry) => entry.kind !== 'watch-only') ?? wallets[0]
    if (!wallet) throw new Error('No wallet is attached to this workspace for the requested chain')
    return wallet
  }

  /** Whether the person let this requester see the wallet's address on this website. */
  hasAddressPermission(context: WalletBrokerContext, wallet: WalletDescriptor): boolean {
    return this.service.permissions.allows({
      walletId: wallet.id, workspaceId: context.workspaceId, origin: context.topLevelOrigin,
      account: wallet.publicAddress, chainFamily: wallet.chainFamily, networkId: wallet.network.id,
      requester: context.requester, capability: 'read'
    }, this.now())
  }

  assertAddressPermission(context: WalletBrokerContext, wallet: WalletDescriptor, capability: 'sign' | 'send'): void {
    if (!this.hasAddressPermission(context, wallet)) throw new Error(`Wallet account access must be approved before ${capability}`)
  }
}
