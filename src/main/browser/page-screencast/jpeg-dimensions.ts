/** The largest screencast frame Hronaut asks Chromium for. */
const MAX_WIDTH = 1280
const MAX_HEIGHT = 720
const MAX_BYTES = 4 * 1024 * 1024

/** Bounded baseline JPEG header preflight for internally captured JPEGs, not an import decoder. */
export function jpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength < 4 || bytes.byteLength > MAX_BYTES || bytes[0] !== 255 || bytes[1] !== 216) throw new Error('Invalid JPEG size or signature')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  let dimensions: { width: number; height: number } | undefined
  for (let markers = 0; markers < 128 && offset < Math.min(bytes.byteLength, 65536); markers += 1) {
    if (bytes[offset++] !== 255) break
    const marker = bytes[offset++]
    if (marker === undefined || marker === 0 || marker === 255 || (marker >= 0xd0 && marker <= 0xd9) || offset + 2 > bytes.byteLength) break
    const length = view.getUint16(offset)
    if (length < 2 || offset + length > Math.min(bytes.byteLength, 65536)) break
    if (marker === 0xc0) {
      if (dimensions || length < 8 || bytes[offset + 2] !== 8) break
      const height = view.getUint16(offset + 3), width = view.getUint16(offset + 5), channels = bytes[offset + 7]!
      if (![1, 3].includes(channels) || length !== 8 + 3 * channels || !width || !height || width > MAX_WIDTH || height > MAX_HEIGHT) break
      dimensions = { width, height }
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) break
    if (marker === 0xda) {
      if (!dimensions || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) break
      return dimensions
    }
    offset += length
  }
  throw new Error('Unsupported or malformed JPEG header')
}
