import type { BrowserNetworkRequestDetails } from '../../../../shared/types.js'

type Headers = BrowserNetworkRequestDetails['request']['headers']

/** Request headers the browser itself puts on nearly every request, which say nothing about this one. */
const ROUTINE_REQUEST_HEADERS = /^(?:sec-ch-ua(?:-.+)?|sec-fetch-.+|user-agent|accept-encoding|accept-language|upgrade-insecure-requests|connection)$/i
/** Response headers that only set up the connection or error reporting. */
const ROUTINE_RESPONSE_HEADERS = /^(?:alt-svc|nel|report-to|reporting-endpoints)$/i

function split(headers: Headers, routine: RegExp): { kept: Headers; omitted: string[] } {
  const names = Object.keys(headers)
  return {
    kept: Object.fromEntries(Object.entries(headers).filter(([name]) => !routine.test(name))),
    omitted: names.filter(name => routine.test(name))
  }
}

/** The request without the headers an agent rarely needs, naming the ones left out. */
export function withoutRoutineHeaders(details: BrowserNetworkRequestDetails): BrowserNetworkRequestDetails & { omittedHeaders?: string[] } {
  const request = split(details.request.headers, ROUTINE_REQUEST_HEADERS)
  const response = split(details.response.headers, ROUTINE_RESPONSE_HEADERS)
  const omittedHeaders = [...request.omitted, ...response.omitted]
  if (!omittedHeaders.length) return details
  return {
    ...details,
    request: { ...details.request, headers: request.kept },
    response: { ...details.response, headers: response.kept },
    omittedHeaders
  }
}
