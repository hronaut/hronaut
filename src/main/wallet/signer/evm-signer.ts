import { toHex } from 'viem'
import { mnemonicToAccount, privateKeyToAccount } from 'viem/accounts'
import { messageBytes, type ChainSigner } from './chain-signer.js'

export const evmSigner: ChainSigner = {
  async fromMnemonic(mnemonic) {
    const account = mnemonicToAccount(mnemonic, { path: "m/44'/60'/0'/0/0" })
    const privateKey = account.getHdKey().privateKey
    if (!privateKey) throw new Error('Invalid wallet recovery material')
    return { publicAddress: account.address, privateKey: Buffer.from(privateKey) }
  },
  parsePrivateKey: () => undefined,
  addressOf: async (privateKey) => privateKeyToAccount(toHex(privateKey)).address,
  sameAddress: (left, right) => left.toLowerCase() === right.toLowerCase(),
  async signMessage(privateKey, input) {
    const account = privateKeyToAccount(toHex(privateKey))
    if (input.kind === 'typed-data') return account.signTypedData(input.typedData)
    return account.signMessage({ message: { raw: toHex(messageBytes(input)) } })
  },
  async signTransaction(account, transaction) {
    const signer = privateKeyToAccount(toHex(account.privateKey))
    return signer.signTransaction(transaction.raw as Parameters<typeof signer.signTransaction>[0])
  }
}
