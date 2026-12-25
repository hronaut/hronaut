const HEADER = 'Connection-Allowlist'

/** The URL patterns that cover the pages and WebSockets of one Site access rule. */
function rulePatterns(rule: string): string[] {
  // A subdomain rule without a scheme allows every scheme and port.
  if (rule.startsWith('*.')) return [`*://${rule}:*/*`]
  return [`${rule}/*`, `${rule.replace(/^http/, 'ws')}/*`]
}

/**
 * The Connection-Allowlist header value that lets a document connect to the listed websites only, and never over WebRTC,
 * which names no website. Redirects are allowed here because each address they go on to is checked as a request.
 */
export function connectionAllowlist(rules: readonly string[]): string {
  return `(${rules.flatMap(rulePatterns).map((pattern) => `"${pattern}"`).join(' ')});redirects=allow;webrtc=block`
}

/** Response headers with the allowlist added beside one the website sent itself: Chromium applies both. */
export function withConnectionAllowlist(
  headers: Record<string, string[]> | undefined, allowlist: string
): Record<string, string[]> {
  const own = Object.keys(headers ?? {}).find((name) => name.toLowerCase() === HEADER.toLowerCase())
  return { ...headers, [own ?? HEADER]: [...(own ? headers![own]! : []), allowlist] }
}
