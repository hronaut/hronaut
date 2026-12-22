const MAX_MESSAGE_BYTES = 1_048_576

/** The bytes of the message a page asks to sign, given as bytes or text, or as hex where the chain's method allows it. */
export function messageBytes(value: unknown, encoding: 'utf8' | 'hex-or-utf8' = 'utf8'): Uint8Array {
  if (value instanceof Uint8Array) {
    if (!value.length || value.length > MAX_MESSAGE_BYTES) throw new Error('Wallet message is invalid')
    return Uint8Array.from(value)
  }
  if (typeof value !== 'string' || !value.length) throw new Error('Wallet message is invalid')
  if (encoding === 'hex-or-utf8' && /^0x(?:[a-fA-F0-9]{2})+$/.test(value)) return Buffer.from(value.slice(2), 'hex')
  const bytes = Buffer.from(value, 'utf8')
  if (bytes.length > MAX_MESSAGE_BYTES) throw new Error('Wallet message is invalid')
  return bytes
}
