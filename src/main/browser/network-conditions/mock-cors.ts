// What a mock response needs so that a page of another origin may read it. Chromium checks CORS on fulfilled responses
// too, and sends a preflight before a request that needs one, which interception pauses like any other request.

export interface HeaderEntry { name: string; value: string }

/** A header of a paused request, whose names Chromium gives in the case they were set in. */
function requestHeader(headers: Record<string, string> | undefined, name: string): string | undefined {
  return Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name)?.[1]
}

/** The method a paused CORS preflight asks about, or undefined for any other request. */
export function preflightMethod(method: string, headers: Record<string, string> | undefined): string | undefined {
  if (method !== 'OPTIONS' || requestHeader(headers, 'origin') === undefined) return undefined
  return requestHeader(headers, 'access-control-request-method')?.toUpperCase()
}

/** The headers that let the requesting page read a mock with this allowOrigin; none for a request without an Origin. */
export function mockCorsHeaders(allowOrigin: string | undefined, headers: Record<string, string> | undefined): HeaderEntry[] {
  if (allowOrigin === undefined) return []
  if (allowOrigin !== 'request') return [{ name: 'Access-Control-Allow-Origin', value: allowOrigin }]
  const origin = requestHeader(headers, 'origin')
  if (origin === undefined) return []
  return [
    { name: 'Access-Control-Allow-Origin', value: origin },
    { name: 'Access-Control-Allow-Credentials', value: 'true' },
    { name: 'Vary', value: 'Origin' }
  ]
}

/** The headers that answer a preflight for a mock with this allowOrigin: the method and headers it asks about, and no caching. */
export function mockPreflightHeaders(allowOrigin: string, headers: Record<string, string> | undefined): HeaderEntry[] {
  const requested = requestHeader(headers, 'access-control-request-headers')
  return [
    ...mockCorsHeaders(allowOrigin, headers),
    { name: 'Access-Control-Allow-Methods', value: requestHeader(headers, 'access-control-request-method') ?? '*' },
    ...(requested ? [{ name: 'Access-Control-Allow-Headers', value: requested }] : []),
    { name: 'Access-Control-Max-Age', value: '0' }
  ]
}
