import { getTransactionDecoder, type Transaction } from '@solana/kit'

// Solana transactions as bytes, which the adapter in main reads and the signer process signs.

export function base64Bytes(value: string): Buffer {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('Solana transaction encoding is invalid')
  const bytes = Buffer.from(value, 'base64')
  if (!bytes.length || bytes.length > 2_048 || bytes.toString('base64') !== value) throw new Error('Solana transaction encoding is invalid')
  return bytes
}

export function transactionBytes(value: string | Uint8Array): Buffer {
  const bytes = typeof value === 'string' ? base64Bytes(value) : Buffer.from(value)
  if (!bytes.length || bytes.length > 2_048) throw new Error('Solana transaction encoding is invalid')
  return bytes
}

export function decodeOwnedTransaction(bytes: Uint8Array): Transaction {
  const decoded = getTransactionDecoder().decode(bytes)
  return {
    messageBytes: Uint8Array.from(decoded.messageBytes) as unknown as Transaction['messageBytes'],
    signatures: Object.fromEntries(Object.entries(decoded.signatures).map(([signer, signature]) => [
      signer,
      signature === null ? null : Uint8Array.from(signature)
    ])) as Transaction['signatures']
  }
}
