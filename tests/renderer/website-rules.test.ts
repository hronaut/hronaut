import { expect, it } from 'vitest'
import { websiteLabel, websiteRules } from '../../src/renderer/src/features/workspaces/website-rules.js'

it.each([
  ['example.com', ['https://example.com']],
  ['  https://shop.example/cart?id=1#pay ', ['https://shop.example']],
  ['a.example, b.example\n*.c.example', ['https://a.example', 'https://b.example', '*.c.example']],
  ['localhost:3000 127.0.0.1', ['http://localhost:3000', 'http://127.0.0.1']],
  ['http://localhost:*', ['http://localhost:*']]
])('reads %j as rules main takes', (text, rules) => {
  expect(websiteRules(text)).toEqual(rules)
})

it('leaves what is not a website as written, for main to refuse', () => {
  expect(websiteRules('ftp://files.example https://me:secret@shop.example')).toEqual(['ftp://files.example', 'https://me:secret@shop.example'])
})

it('shows the scheme only where it is not https', () => {
  expect(['https://a.example', 'http://localhost:3000', '*.b.example'].map(websiteLabel)).toEqual(['a.example', 'http://localhost:3000', '*.b.example'])
})
