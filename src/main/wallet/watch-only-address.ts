import { isAddress as isSolanaAddress } from '@solana/kit'
import { TronWeb } from 'tronweb'
import { getAddress, isAddress as isEvmAddress } from 'viem'
import type { WalletChainFamily } from '../../shared/wallet.js'

export function validateWatchOnlyWalletAddress(chainFamily: WalletChainFamily, address: string): boolean {
  try {
    if (chainFamily === 'evm') {
      if (!isEvmAddress(address)) return false
      getAddress(address)
      return true
    }
    if (chainFamily === 'solana') return isSolanaAddress(address)
    return TronWeb.isAddress(address) && address.startsWith('T')
  } catch {
    return false
  }
}
