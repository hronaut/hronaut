import { expect, it } from 'vitest'
import { withoutRoutineHeaders } from '../src/main/mcp/tools/browser-network-request/routine-headers.js'
import type { BrowserNetworkRequestDetails } from '../src/shared/types.js'

const details = (request: Record<string, string>, response: Record<string, string>) => ({
  id: 'one', request: { headers: request, body: { text: 'kept' } }, response: { headers: response, mimeType: 'text/plain' }
}) as unknown as BrowserNetworkRequestDetails

it('leaves out the headers every browser sends and names them', () => {
  const full = details({ 'sec-ch-ua': 'x', 'Sec-CH-UA-Platform': 'x', 'sec-fetch-mode': 'cors', 'User-Agent': 'x', 'x-app': '1', accept: '*/*' }, { 'alt-svc': 'h3', etag: 'y' })
  expect(withoutRoutineHeaders(full)).toEqual({
    id: 'one', request: { headers: { 'x-app': '1', accept: '*/*' }, body: { text: 'kept' } }, response: { headers: { etag: 'y' }, mimeType: 'text/plain' },
    omittedHeaders: ['sec-ch-ua', 'Sec-CH-UA-Platform', 'sec-fetch-mode', 'User-Agent', 'alt-svc']
  })
  expect(full.request.headers).toHaveProperty('sec-ch-ua')
})

it('adds nothing when there is nothing to leave out', () => {
  const full = details({ accept: '*/*' }, {})
  expect(withoutRoutineHeaders(full)).toBe(full)
})
