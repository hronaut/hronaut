import { expect, it } from 'vitest'
import { mockCorsHeaders, mockPreflightHeaders, preflightMethod } from '../src/main/browser/network-conditions/mock-cors.js'

const headers = { Origin: 'https://app.example', 'Access-Control-Request-Method': 'put', 'Access-Control-Request-Headers': 'x-trace,content-type' }

it('tells a CORS preflight from a page\'s own OPTIONS request', () => {
  expect(preflightMethod('OPTIONS', headers)).toBe('PUT')
  expect(preflightMethod('OPTIONS', { Origin: 'https://app.example' })).toBeUndefined()
  expect(preflightMethod('OPTIONS', undefined)).toBeUndefined()
  expect(preflightMethod('PUT', headers)).toBeUndefined()
})

it('names the requesting origin with credentials, or the given one without', () => {
  expect(mockCorsHeaders(undefined, headers)).toEqual([])
  expect(mockCorsHeaders('*', headers)).toEqual([{ name: 'Access-Control-Allow-Origin', value: '*' }])
  expect(mockCorsHeaders('request', {})).toEqual([])
  expect(mockCorsHeaders('request', headers)).toEqual([
    { name: 'Access-Control-Allow-Origin', value: 'https://app.example' },
    { name: 'Access-Control-Allow-Credentials', value: 'true' },
    { name: 'Vary', value: 'Origin' }
  ])
})

it('answers a preflight with the method and headers it asks about', () => {
  expect(mockPreflightHeaders('https://app.example', headers)).toEqual([
    { name: 'Access-Control-Allow-Origin', value: 'https://app.example' },
    { name: 'Access-Control-Allow-Methods', value: 'put' },
    { name: 'Access-Control-Allow-Headers', value: 'x-trace,content-type' },
    { name: 'Access-Control-Max-Age', value: '0' }
  ])
})
