import { redactNetworkUrl } from '../../../shared/network-details.js'

const MAX_DOWNLOAD_URL_CHARS = 4_096

/**
 * The download address a record keeps, with credentials and secret query values redacted. A `data:` address holds the
 * file itself, often generated from the page's own data, so only its media type is kept, as `data:text/csv,`; any other
 * address is cut at 4,096 characters. Every list, MCP result and panel update carries this address.
 */
export function retainedDownloadUrl(downloadUrl: string): string {
  // Checked after redaction, which parses the address, so leading spaces cannot hide a `data:` scheme.
  const redacted = redactNetworkUrl(downloadUrl)
  if (/^data:/i.test(redacted)) {
    const mediaType = /^data:([a-z\d!#$&^_.+-]{1,127}\/[a-z\d!#$&^_.+-]{1,127})[;,]/i.exec(redacted)?.[1]
    return `data:${mediaType?.toLowerCase() ?? ''},`
  }
  return redacted.slice(0, MAX_DOWNLOAD_URL_CHARS)
}

/** Retry downloads an address again only over HTTP(S): a `blob:` address ends with its page and a `data:` one is not kept. */
export function isRetryableUrl(downloadUrl: string): boolean {
  return /^https?:/i.test(downloadUrl)
}
