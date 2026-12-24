import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Cookie, CookiesSetDetails } from 'electron'

type StorageScript = (script: string, entries: Map<string, string>) => unknown
type DebuggerListener = (event: object, method: string, params: { requestId: string }) => void
type RuntimeCookie = Cookie & { partitionKey?: { topLevelSite: string; hasCrossSiteAncestor: boolean } }
interface MockContents {
  debugger: { attach(): void; on(name: string, callback: DebuggerListener): void; sendCommand(method: string, params?: Record<string, unknown>): Promise<unknown> }
  loadURL(url: string): Promise<void>
  executeJavaScript(script: string): Promise<unknown>
  isDestroyed(): boolean
  close(): void
}
const state = vi.hoisted(() => ({ profiles: new Map<string, ReturnType<typeof profile>>(), run: null as StorageScript | null, attach: vi.fn(), close: vi.fn(), create: vi.fn() }))
vi.mock('electron', () => ({
  session: { fromPartition: (partition: string) => state.profiles.get(partition) },
  WebContentsView: class {
    webContents: MockContents
    constructor({ webPreferences }: { webPreferences: { partition: string } }) {
      state.create()
      const profile = state.profiles.get(webPreferences.partition)!
      let origin = ''
      let initialized = false
      let listener: DebuggerListener
      this.webContents = {
        debugger: { attach() { state.attach() }, on(_name: string, callback: DebuggerListener) { listener = callback }, async sendCommand(method: string, params: Record<string, unknown> = {}) {
          if (method === 'Network.setBypassServiceWorker' && !initialized) throw new Error('Network command requires an initialized renderer')
          if (method === 'Network.getAllCookies') return { cookies: (await profile.debuggerCookies()).map(debuggerCookie) }
          if (method === 'Network.setCookie') return { success: profile.setPartitioned(params) }
          return {}
        } },
        async loadURL(url: string) { initialized = true; origin = new URL(url).origin; listener({}, 'Fetch.requestPaused', { requestId: 'request' }) },
        async executeJavaScript(script: string) {
          let entries = profile.storage.get(origin)
          if (!entries) { entries = new Map(); profile.storage.set(origin, entries) }
          return state.run!(script, entries)
        },
        isDestroyed: () => false,
        close() { state.close() }
      }
    }
  }
}))
import { transferWorkspaceStorage } from '../src/main/browser/workspace-copy/workspace-copy.js'

const origin = 'https://example.test'
function identity(cookie: Pick<Cookie, 'domain' | 'path' | 'name'> & { partitionKey?: unknown }) {
  return `${cookie.domain}|${cookie.path}|${cookie.name}|${cookie.partitionKey ? JSON.stringify(cookie.partitionKey) : ''}`
}
function cookie(value = 'source', path = '/', domain = 'example.test'): Cookie {
  return { name: 'session', value, domain, path, hostOnly: !domain.startsWith('.'), secure: true, httpOnly: true, session: true, sameSite: 'lax' }
}
function partitionedCookie(value = 'partitioned', path = '/embedded'): RuntimeCookie {
  return { ...cookie(value, path), partitionKey: { topLevelSite: 'https://container.test', hasCrossSiteAncestor: true } }
}
const SAME_SITE = { strict: 'Strict', lax: 'Lax', no_restriction: 'None', unspecified: undefined }
/** A cookie as the debugger lists it. */
function debuggerCookie({ hostOnly: _hostOnly, expirationDate, sameSite, ...entry }: RuntimeCookie) {
  return { ...entry, expires: expirationDate ?? -1, sameSite: SAME_SITE[sameSite] }
}
function profile(cookies: RuntimeCookie[] = []) {
  const jar = new Map(cookies.map(entry => [identity(entry), entry]))
  const storage = new Map<string, Map<string, string>>()
  return {
    jar, storage,
    debuggerCookies: vi.fn(async () => [...jar.values()].map(entry => ({ ...entry }))),
    setPartitioned: vi.fn((details: Record<string, unknown>) => {
      const url = new URL(details.url as string)
      const { name, value, partitionKey } = details as { name: string; value: string; partitionKey: RuntimeCookie['partitionKey'] }
      const sameSite = (Object.keys(SAME_SITE) as Array<keyof typeof SAME_SITE>).find(key => SAME_SITE[key] === details.sameSite)!
      const entry: RuntimeCookie = {
        name, value, partitionKey, sameSite, domain: (details.domain as string | undefined) ?? url.hostname, path: details.path as string,
        hostOnly: !details.domain, session: details.expires === undefined, secure: !!details.secure, httpOnly: !!details.httpOnly
      }
      if (details.expires === 1) jar.delete(identity(entry))
      else jar.set(identity(entry), entry)
      return true
    }),
    cookies: {
      // Electron reports no partition, so a partitioned cookie reads as an ordinary one.
      get: vi.fn(async () => [...jar.values()].map(({ partitionKey: _partitionKey, ...entry }) => entry)),
      set: vi.fn(async (details: CookiesSetDetails) => {
        const entry = { ...details, domain: details.domain ?? new URL(details.url).hostname, path: details.path ?? '/', hostOnly: !details.domain, session: details.expirationDate === undefined, secure: details.secure ?? false, httpOnly: details.httpOnly ?? false, sameSite: details.sameSite ?? 'unspecified' } as Cookie
        if (details.expirationDate !== undefined && details.expirationDate < Date.now() / 1000) jar.delete(identity(entry))
        else jar.set(identity(entry), entry)
      }),
      remove: vi.fn(async (_url: string, name: string) => { for (const [key, entry] of jar) if (entry.name === name) jar.delete(key) }),
      flushStore: vi.fn(async () => {})
    },
    flushStorageData: vi.fn(async () => {})
  }
}
let source: ReturnType<typeof profile>
let target: ReturnType<typeof profile>
const options = { sourcePartition: 'source', targetPartition: 'target', origins: [origin], cookies: 'of-origins' as const, allowCookieCleanup: true, allowLocalStorageCleanup: true }
beforeEach(() => {
  state.attach.mockReset(); state.close.mockReset(); state.create.mockReset()
  source = profile([cookie()]); target = profile()
  state.profiles = new Map([['source', source], ['target', target]])
  state.run = (script: string, entries: Map<string, string>) => runInNewContext(script, { indexedDB: { databases: async () => [] }, localStorage: {
    get length() { return entries.size }, key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value), removeItem: (key: string) => entries.delete(key)
  } })
})

describe('workspace data transfer', () => {
  it('closes the probe and writes nothing when debugger setup fails', async () => {
    state.attach.mockImplementationOnce(() => { throw new Error('Debugger unavailable') })
    await expect(transferWorkspaceStorage(options)).rejects.toThrow('Debugger unavailable')
    expect(state.close).toHaveBeenCalledTimes(1)
    expect(target.jar.size).toBe(0)
    expect(source.jar.get(identity(cookie()))?.value).toBe('source')
  })

  it('gives the destination its cookies back when the probe that writes local storage cannot be created', async () => {
    source.storage.set(origin, new Map([['shared', 'source']]))
    target.jar.set(identity(cookie()), cookie('target'))
    // Two probes read the source and one writes the cookies before it.
    for (let probe = 0; probe < 3; probe += 1) state.create.mockImplementationOnce(() => {})
    state.create.mockImplementationOnce(() => { throw new Error('Probe unavailable') })
    await expect(transferWorkspaceStorage(options)).rejects.toThrow('Probe unavailable')
    expect(target.jar.get(identity(cookie()))?.value).toBe('target')
    expect(target.storage.get(origin)).toBeUndefined()
    expect(state.close).toHaveBeenCalledTimes(state.create.mock.calls.length - 1)
  })

  it('still restores cookies when the local-storage rollback probe cannot be created', async () => {
    source.storage.set(origin, new Map([['shared', 'source']]))
    target.jar.set(identity(cookie()), cookie('target'))
    target.flushStorageData.mockRejectedValueOnce(new Error('flush failed'))
    // Four probes read the source and write the destination before it.
    for (let probe = 0; probe < 4; probe += 1) state.create.mockImplementationOnce(() => {})
    state.create.mockImplementationOnce(() => { throw new Error('Rollback probe unavailable') })
    await expect(transferWorkspaceStorage(options)).rejects.toThrow('destination could not be fully restored')
    expect(target.jar.get(identity(cookie()))?.value).toBe('target')
    expect(source.jar.get(identity(cookie()))?.value).toBe('source')
    expect(state.close).toHaveBeenCalledTimes(state.create.mock.calls.length - 1)
  })

  it('verifies a destination before removing source data on Move and preserves unrelated keys', async () => {
    source.storage.set(origin, new Map([['shared', 'source']]))
    target.storage.set(origin, new Map([['shared', 'old'], ['unrelated', 'keep']]))
    const result = await transferWorkspaceStorage({ ...options, mode: 'move' })
    expect(source.jar.size).toBe(0)
    expect(source.storage.get(origin)?.size).toBe(0)
    expect(target.storage.get(origin)).toEqual(new Map([['shared', 'source'], ['unrelated', 'keep']]))
    expect(result).toMatchObject({ cleanupStatus: 'complete', removedCookieCount: 1, removedLocalStorageItemCount: 1 })
    expect(source.cookies.remove).not.toHaveBeenCalled()
  })
  it('rejects silently dropped cookie writes before touching the source', async () => {
    target.cookies.set.mockImplementation(async () => {})
    await expect(transferWorkspaceStorage({ ...options, mode: 'move' })).rejects.toThrow(/verif/i)
    expect([...source.jar.values()]).toEqual([cookie()])
  })
  it('copies the latest writable cookie when Chromium reports duplicate identities', async () => {
    source.debuggerCookies.mockResolvedValue([cookie('older'), cookie('newer')])

    const result = await transferWorkspaceStorage({ ...options, origins: [], cookies: 'all' })

    expect(result.cookieCount).toBe(1)
    expect(target.jar.get(identity(cookie()))?.value).toBe('newer')
    expect(target.cookies.set).toHaveBeenCalledTimes(1)
  })
  it('rejects a localStorage read-back mismatch before touching either source category', async () => {
    source.storage.set(origin, new Map([['shared', 'source']]))
    target.flushStorageData.mockImplementation(async () => { target.storage.get(origin)?.set('shared', 'different') })
    await expect(transferWorkspaceStorage({ ...options, mode: 'move' })).rejects.toThrow(/verif/i)
    expect(source.storage.get(origin)?.get('shared')).toBe('source')
    expect(source.jar.size).toBe(1)
  })
  it('retains source entries changed during copy and reports incomplete cleanup', async () => {
    source.storage.set(origin, new Map([['shared', 'source']]))
    target.flushStorageData.mockImplementation(async () => {
      source.jar.set(identity(cookie()), cookie('new'))
      source.storage.get(origin)?.set('shared', 'new')
      source.storage.get(origin)?.set('created', 'new')
    })
    const result = await transferWorkspaceStorage({ ...options, mode: 'move' })
    expect([...source.jar.values()][0]?.value).toBe('new')
    expect(source.storage.get(origin)).toEqual(new Map([['shared', 'new'], ['created', 'new']]))
    expect(result).toMatchObject({ cleanupStatus: 'incomplete', retainedCookieCount: 1, retainedLocalStorageItemCount: 1 })
  })
  it('expires exact cookie identities without URL/name deletion of siblings', async () => {
    source.jar.set(identity(cookie('other', '/private', 'other.test')), cookie('other', '/private', 'other.test'))
    target.jar.set(identity(cookie('keep', '/private')), cookie('keep', '/private'))
    await transferWorkspaceStorage({ ...options, mode: 'move' })
    expect([...source.jar.values()]).toEqual([cookie('other', '/private', 'other.test')])
    expect(target.jar.get(identity(cookie('keep', '/private')))?.value).toBe('keep')
  })
  it('copies and moves a partitioned cookie with its partition, beside the first-party one of the same name', async () => {
    const partitioned = partitionedCookie('partitioned', '/')
    source.jar.set(identity(partitioned), partitioned)

    const copied = await transferWorkspaceStorage(options)

    expect(copied).toMatchObject({ cookieCount: 2 })
    expect(copied).not.toHaveProperty('omittedPartitionedCookieCount')
    expect([...target.jar.values()]).toEqual([expect.objectContaining(cookie()), expect.objectContaining(partitioned)])
    expect(await transferWorkspaceStorage({ ...options, mode: 'move' })).toMatchObject({ cleanupStatus: 'complete', removedCookieCount: 2 })
    expect(source.jar.size).toBe(0)
  })
  it('leaves out a partitioned cookie the destination cannot hold, rather than widening it', async () => {
    const refused = partitionedCookie()
    const opaque = { ...partitionedCookie('opaque', '/opaque'), partitionKeyOpaque: true }
    source.jar.set(identity(refused), refused)
    source.jar.set(identity(opaque), opaque)
    target.setPartitioned.mockReturnValue(false)

    const result = await transferWorkspaceStorage({ ...options, mode: 'move' })

    expect(result).toMatchObject({ cookieCount: 1, omittedPartitionedCookieCount: 2, cleanupStatus: 'incomplete', retainedCookieCount: 2 })
    expect([...target.jar.keys()]).toEqual([identity(cookie())])
    expect([...source.jar.values()]).toEqual([refused, opaque])
  })
  it('keeps a partitioned destination sibling when an unpartitioned copy rolls back', async () => {
    const partitioned = partitionedCookie('target-partitioned', '/')
    target.jar.set(identity(partitioned), partitioned)
    target.flushStorageData.mockRejectedValueOnce(new Error('flush failed'))

    await expect(transferWorkspaceStorage(options)).rejects.toThrow('Browser profile storage could not be fully flushed')

    expect(target.jar.get(identity(partitioned))).toEqual(partitioned)
    expect(target.jar.has(identity(cookie()))).toBe(false)
  })
  it('retains the verified copy and reports source cleanup errors', async () => {
    source.cookies.set.mockRejectedValue(new Error('delete failed'))
    const result = await transferWorkspaceStorage({ ...options, mode: 'move' })
    expect(result).toMatchObject({ cleanupStatus: 'incomplete', retainedCookieCount: 1 })
    expect(target.jar.get(identity(cookie()))?.value).toBe('source')
  })
  it('retains cookies unless caller guarantees writer exclusion', async () => {
    const result = await transferWorkspaceStorage({ ...options, mode: 'move', allowCookieCleanup: false })
    expect(result).toMatchObject({ cleanupStatus: 'incomplete', retainedCookieCount: 1 })
    expect(source.jar.size).toBe(1)
    expect(target.jar.size).toBe(1)
  })
  it('retains localStorage unless caller excludes document writers', async () => {
    source.storage.set(origin, new Map([['shared', 'source']]))
    const result = await transferWorkspaceStorage({ ...options, mode: 'move', allowLocalStorageCleanup: false })
    expect(result).toMatchObject({ cleanupStatus: 'incomplete', retainedLocalStorageItemCount: 1 })
    expect(source.storage.get(origin)?.get('shared')).toBe('source')
    expect(target.storage.get(origin)?.get('shared')).toBe('source')
  })
  it('reports incomplete cleanup when source flush fails without rolling back destination', async () => {
    source.flushStorageData.mockRejectedValue(new Error('flush failed'))
    const result = await transferWorkspaceStorage({ ...options, mode: 'move' })
    expect(result.cleanupStatus).toBe('incomplete')
    expect(target.jar.get(identity(cookie()))?.value).toBe('source')
  })
  it('rolls back a failed copy without deleting same-name destination sibling paths', async () => {
    target.jar.set(identity(cookie('keep', '/private')), cookie('keep', '/private'))
    target.flushStorageData.mockRejectedValueOnce(new Error('flush failed'))
    await expect(transferWorkspaceStorage(options)).rejects.toThrow('Browser profile storage could not be fully flushed')
    expect([...target.jar.values()]).toEqual([cookie('keep', '/private')])
  })
  it('restores an overwritten destination cookie when rollback expiration is silently ignored', async () => {
    target = profile([cookie('target')])
    state.profiles.set('target', target)
    const write = target.cookies.set.getMockImplementation()!
    target.cookies.set.mockImplementation(async (details) => {
      if (details.expirationDate === 1) return
      await write(details)
    })
    target.flushStorageData.mockRejectedValueOnce(new Error('flush failed'))

    await expect(transferWorkspaceStorage(options)).rejects.toThrow('Browser profile storage could not be fully flushed')

    expect(target.jar.get(identity(cookie()))?.value).toBe('target')
  })
  it('reports rollback failure when a newly copied cookie cannot be expired', async () => {
    const write = target.cookies.set.getMockImplementation()!
    target.cookies.set.mockImplementation(async (details) => {
      if (details.expirationDate === 1) return
      await write(details)
    })
    target.flushStorageData.mockRejectedValueOnce(new Error('flush failed'))

    await expect(transferWorkspaceStorage(options)).rejects.toThrow(
      'Workspace storage transfer failed and the destination could not be fully restored.'
    )

    expect(target.jar.get(identity(cookie()))?.value).toBe('source')
  })
  it('preserves destination updates and deletions made while a failed copy rolls back', async () => {
    const privateSourceCookie = cookie('source-private', '/private')
    const privateTargetCookie = cookie('target-private', '/private')
    source.jar.set(identity(privateSourceCookie), privateSourceCookie)
    source.storage.set(origin, new Map([['updated', 'source'], ['deleted', 'source']]))
    target.jar.set(identity(cookie()), cookie('target'))
    target.jar.set(identity(privateTargetCookie), privateTargetCookie)
    target.storage.set(origin, new Map([['updated', 'target'], ['deleted', 'target']]))
    target.flushStorageData.mockImplementationOnce(async () => {
      target.jar.set(identity(cookie()), cookie('concurrent'))
      target.jar.delete(identity(privateSourceCookie))
      target.storage.get(origin)?.set('updated', 'concurrent')
      target.storage.get(origin)?.delete('deleted')
      throw new Error('flush failed')
    })

    await expect(transferWorkspaceStorage(options)).rejects.toThrow('Browser profile storage could not be fully flushed')

    expect(target.jar.get(identity(cookie()))?.value).toBe('concurrent')
    expect(target.jar.has(identity(privateSourceCookie))).toBe(false)
    expect(target.storage.get(origin)).toEqual(new Map([['updated', 'concurrent']]))
  })
  it('rejects a destination flush failure before source cleanup', async () => {
    target.flushStorageData.mockRejectedValueOnce(new Error('flush failed'))
    await expect(transferWorkspaceStorage({ ...options, mode: 'move' })).rejects.toThrow('Browser profile storage could not be fully flushed')
    expect(source.jar.size).toBe(1)
    expect(source.cookies.set).not.toHaveBeenCalled()
  })
  it('defaults to Copy and leaves source entries intact', async () => {
    const result = await transferWorkspaceStorage(options)
    expect(source.jar.size).toBe(1)
    expect(target.jar.size).toBe(1)
    expect(result.cleanupStatus).toBeUndefined()
  })
  it('tells how much is done, to the end', async () => {
    const origins = Array.from({ length: 12 }, (_, index) => `https://site${index}.test`)
    for (const other of origins) source.storage.set(other, new Map([['key', other]]))
    const told: number[] = []
    const result = await transferWorkspaceStorage({ ...options, origins, onProgress: (done) => { told.push(done) } })
    expect(result).toMatchObject({ localStorageItemCount: 12, storedOrigins: expect.arrayContaining(origins), incompleteOrigins: [] })
    expect(origins.map(other => target.storage.get(other)?.get('key'))).toEqual(origins)
    expect(told).toEqual([...told].sort((first, second) => first - second))
    expect(told).toHaveLength(36)
    expect(told.at(-1)).toBe(1)
  })
})
