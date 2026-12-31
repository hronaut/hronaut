import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseStorageState, readStorageStateFile } from '../src/main/browser/saved-sign-in/storage-state-file.js'

describe('a Playwright storage state file', () => {
  let directory: string
  beforeAll(async () => { directory = await mkdtemp(join(tmpdir(), 'hronaut-state-')) })
  afterAll(() => rm(directory, { recursive: true }))

  it('keeps each cookie\'s scope, expiry and partition', () => {
    const { cookies, origins } = parseStorageState(JSON.stringify({
      cookies: [
        { name: 'a', value: '1', domain: '.example.test', path: '/', expires: -1, httpOnly: true, secure: true, sameSite: 'None' },
        { name: 'b', value: '2', domain: 'app.example.test', path: '/x', expires: 4_000_000_000, partitionKey: 'https://top.test', _crHasCrossSiteAncestor: true }
      ],
      origins: [{ origin: 'https://app.example.test/', localStorage: [{ name: 'k', value: 'v' }], indexedDB: [{}] }, { origin: 'nonsense', localStorage: [] }]
    }))
    expect(cookies[0]).toMatchObject({ domain: '.example.test', hostOnly: false, session: true, httpOnly: true, secure: true, sameSite: 'no_restriction' })
    expect(cookies[0]).not.toHaveProperty('expirationDate')
    expect(cookies[1]).toMatchObject({
      hostOnly: true, path: '/x', sameSite: 'unspecified', expirationDate: 4_000_000_000, partitionKey: { topLevelSite: 'https://top.test', hasCrossSiteAncestor: true }
    })
    expect(origins).toEqual([{ origin: 'https://app.example.test', localStorage: [['k', 'v']], hasDatabases: true }])
  })

  it.each(['secret-text', '{"token":"secret-text"}', '[]', '{"cookies":[{"name":"secret-text"}]}'])('refuses %s without repeating it', content => {
    expect(() => parseStorageState(content)).toThrow(/^The file is not (?:JSON|a Playwright storage state)/)
    expect(() => parseStorageState(content)).not.toThrow(/secret-text/)
  })

  it('refuses a relative path, a directory and a file over the limit without naming them', async () => {
    const large = join(directory, 'large.json')
    await writeFile(large, '')
    await truncate(large, 16 * 1024 * 1024 + 1)
    await expect(readStorageStateFile('state.json')).rejects.toThrow('The file path must be absolute.')
    await expect(readStorageStateFile(directory)).rejects.toThrow(/^The (?:path is not a regular file|file cannot be read)\.$/)
    await expect(readStorageStateFile(large)).rejects.toThrow('The file is larger than 16 MiB.')
  })
})
