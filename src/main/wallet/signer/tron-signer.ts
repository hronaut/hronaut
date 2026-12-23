import { TronWeb, utils } from 'tronweb'
import { validatedTronTransaction } from '../tron-transaction.js'
import { messageBytes, type ChainSigner } from './chain-signer.js'

export const tronSigner: ChainSigner = {
  async fromMnemonic(mnemonic) {
    const account = TronWeb.fromMnemonic(mnemonic, "m/44'/195'/0'/0/0")
    const privateKey = Buffer.from(account.privateKey.replace(/^0x/i, ''), 'hex')
    if (privateKey.length !== 32 || !TronWeb.isAddress(account.address)) {
      privateKey.fill(0)
      throw new Error('Invalid wallet recovery material')
    }
    return { publicAddress: account.address, privateKey }
  },
  parsePrivateKey: () => undefined,
  async addressOf(privateKey) {
    const publicAddress = TronWeb.address.fromPrivateKey(privateKey.toString('hex'))
    if (!publicAddress) throw new Error('Invalid wallet recovery material')
    return publicAddress
  },
  sameAddress: (left, right) => left === right,
  async signMessage(privateKey, input) {
    // TronWeb wants a node's address to construct; signing a message asks no node.
    const tron = new TronWeb({ fullHost: 'http://127.0.0.1:9090' })
    return tron.trx.signMessageV2(Buffer.from(messageBytes(input)), privateKey.toString('hex'))
  },
  async signTransaction(account, transaction) {
    const raw = validatedTronTransaction(transaction.raw)
    const signed = utils.crypto.signTransaction(account.privateKey.toString('hex'), raw)
    return Buffer.from(JSON.stringify(signed), 'utf8').toString('base64')
  }
}
