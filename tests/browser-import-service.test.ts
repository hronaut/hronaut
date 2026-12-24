import { describe, expect, it, vi } from 'vitest'
import type { Cookie } from 'electron'
import type { DestinationSites, ImportSite } from '../src/main/browser-import/contracts.js'
import { BrowserImportService, type ImportDestination } from '../src/main/browser-import/service.js'
// The orchestration protocol must work without loading native source adapters.
vi.mock('../src/main/browser-import/source.js', () => { throw new Error('Source adapter is unavailable') })

function setup() {
  const destination = { id: 'workspace', name: 'Work', fingerprint: 'one' }
  const profile = { id: 'source', name: 'Personal', browser: 'Chrome', kind: 'chromium' as const, file: '/private/profile', keyApplication: 'chrome' }
  const cookie = { domain: '.example.test', name: 'session', value: 'never-send-to-renderer', path: '/', hostOnly: false, session: true } as Cookie
  const ports = { destination: vi.fn(() => ({ ...destination })), discover: vi.fn(async () => [profile]), consent: vi.fn(async () => true), read: vi.fn(async (_profile: unknown, _signal: AbortSignal) => ({ cookies: [{ ...cookie }], skipped: 2, lastUsed: new Map([['example.test', 1_000]]) })), inspect: vi.fn(async (): Promise<DestinationSites> => ({ hosts: [], allowed: () => true })), write: vi.fn(async (..._args: [ImportDestination, ImportSite[], string]) => ({ sites: [{ domain: 'example.test', outcome: 'imported' as const }], recoveryRequired: false })) }
  return { destination, ports, service: new BrowserImportService(ports) }
}
describe('human-only import protocol', () => {
  it('does not read or write cookies when native consent is canceled', async () => {
    const { service, ports } = setup(); ports.consent.mockResolvedValue(false)
    expect(await service.list('workspace')).toEqual([{ id: 'source', name: 'Personal', browser: 'Chrome' }])
    expect(await service.preview('workspace', 'source')).toBeNull()
    expect(ports.read).not.toHaveBeenCalled(); expect(ports.write).not.toHaveBeenCalled(); service.cancel()
  })
  it('returns only summaries and requires an explicit single-use commit to the bound destination', async () => {
    const { service, ports } = setup(); await service.list('workspace')
    const preview = await service.preview('workspace', 'source')
    expect(preview).toMatchObject({ skipped: 2, sites: [{ domain: 'example.test', hosts: ['example.test'], lastUsed: 1_000, tracker: false, status: 'new' }] })
    expect(JSON.stringify(preview)).not.toMatch(/never-send|private|session/)
    expect(ports.write).not.toHaveBeenCalled()
    await service.commit(preview!.id, ['example.test'], 'replace')
    expect(ports.write.mock.calls[0]?.[0]).toMatchObject({ id: 'workspace' })
    await expect(service.commit(preview!.id, ['example.test'], 'replace')).rejects.toMatchObject({ code: 'expired' })
  })
  it('invalidates an in-flight consent when canceled, without reading the profile', async () => {
    const { service, ports } = setup(); await service.list('workspace')
    let consent!: (value: boolean) => void
    ports.consent.mockImplementation(() => new Promise(resolve => { consent = resolve }))
    const pending = service.preview('workspace', 'source'); service.cancel(); consent(true)
    await expect(pending).rejects.toMatchObject({ code: 'expired' }); expect(ports.read).not.toHaveBeenCalled()
  })
  it('rejects changed workspace storage/policy and unselected or foreign profiles', async () => {
    const { service, destination, ports } = setup(); await service.list('workspace')
    await expect(service.preview('other', 'source')).rejects.toMatchObject({ code: 'expired' })
    await expect(service.preview('workspace', '/arbitrary/path')).rejects.toMatchObject({ code: 'expired' })
    const preview = await service.preview('workspace', 'source')
    await expect(service.commit(preview!.id, ['unselected.test'], 'replace')).rejects.toMatchObject({ code: 'expired' })
    destination.fingerprint = 'replacement'
    await expect(service.commit(preview!.id, ['example.test'], 'replace')).rejects.toMatchObject({ code: 'expired' })
    expect(ports.write).not.toHaveBeenCalled(); service.cancel()
  })
  it('expires previews after five minutes, whatever the wall clock does', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] })
    try {
      const { service, ports } = setup(); await service.list('workspace')
      const kept = await service.preview('workspace', 'source')
      vi.setSystemTime(Date.now() + 3_600_000)
      await service.commit(kept!.id, ['example.test'], 'replace')
      expect(ports.write).toHaveBeenCalledTimes(1)
      await service.list('workspace')
      const preview = await service.preview('workspace', 'source')
      vi.setSystemTime(Date.now() - 7_200_000)
      vi.advanceTimersByTime(300_000)
      await expect(service.commit(preview!.id, ['example.test'], 'replace')).rejects.toMatchObject({ code: 'expired' })
      expect(ports.write).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it('does not let a stale commit discard a newer preview', async () => {
    const { service, ports } = setup(); await service.list('workspace')
    const old = await service.preview('workspace', 'source')
    const current = await service.preview('workspace', 'source')
    await expect(service.commit(old!.id, ['example.test'], 'replace')).rejects.toMatchObject({ code: 'expired' })
    await service.commit(current!.id, ['example.test'], 'replace')
    expect(ports.write).toHaveBeenCalledTimes(1)
  })
  it('discards late source reads after cancellation', async () => {
    const { service, ports } = setup(); await service.list('workspace')
    let finish!: (value: Awaited<ReturnType<typeof ports.read>>) => void
    ports.read.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const pending = service.preview('workspace', 'source')
    await vi.waitFor(() => expect(ports.read).toHaveBeenCalled())
    service.cancel()
    const snapshot = { cookies: [{ domain: 'late.test', value: 'late-secret' } as Cookie], skipped: 0, lastUsed: new Map<string, number>() }
    finish(snapshot)
    await expect(pending).rejects.toMatchObject({ code: 'expired' })
    expect(snapshot.cookies[0]!.value).toBe('')
    expect(ports.write).not.toHaveBeenCalled()
  })

  it('stops a profile read, which may wait on an unlock prompt, when another read starts or the import is cancelled', async () => {
    const { service, ports } = setup(); await service.list('workspace')
    ports.read.mockImplementation(() => new Promise(() => {}))
    void service.preview('workspace', 'source').catch(() => {})
    await vi.waitFor(() => expect(ports.read).toHaveBeenCalledTimes(1))
    const first = ports.read.mock.calls[0]![1]
    expect(first.aborted).toBe(false)
    void service.preview('workspace', 'source').catch(() => {})
    expect(first.aborted).toBe(true)
    await vi.waitFor(() => expect(ports.read).toHaveBeenCalledTimes(2))
    const second = ports.read.mock.calls[1]![1]
    expect(second.aborted).toBe(false)
    service.cancel()
    expect(second.aborted).toBe(true)
  })

  it('keeps a canceled in-flight write exclusive and clears secrets after it settles', async () => {
    const { service, ports } = setup()
    await service.list('workspace')
    const preview = await service.preview('workspace', 'source')
    let finish!: (value: Awaited<ReturnType<typeof ports.write>>) => void
    ports.write.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    const pending = service.commit(preview!.id, ['example.test'], 'replace')
    const written = ports.write.mock.calls[0]![1]
    service.cancel()
    expect(written[0]!.cookies[0]!.value).toBe('never-send-to-renderer')
    await expect(service.list('workspace')).rejects.toMatchObject({ code: 'busy' })
    await expect(service.commit(preview!.id, ['example.test'], 'replace')).rejects.toMatchObject({ code: 'busy' })
    finish({ sites: [{ domain: 'example.test', outcome: 'imported' }], recoveryRequired: false })
    await expect(pending).resolves.toMatchObject({ sites: [{ outcome: 'imported' }] })
    expect(written[0]!.cookies[0]!.value).toBe('')
    expect(ports.write).toHaveBeenCalledTimes(1)
    await service.list('workspace')
    service.cancel()
  })

  it('lists websites, recent first, with their hosts, trackers and what the workspace has', async () => {
    const { service, ports } = setup()
    const at = (domain: string) => ({ domain, name: 'a', value: 'secret', path: '/', hostOnly: !domain.startsWith('.'), session: true }) as Cookie
    ports.read.mockResolvedValue({
      cookies: ['.old.test', '.google.test', 'mail.google.test', 'accounts.google.test', '.doubleclick.net', 'user.github.io', 'www.plain.test', 'plain.test', 'barred.test'].map(at),
      skipped: 0, lastUsed: new Map([['old.test', 10], ['mail.google.test', 90], ['google.test', 20], ['plain.test', 50]])
    })
    ports.inspect.mockResolvedValue({ hosts: ['accounts.google.test'], allowed: cookie => cookie.domain !== 'barred.test' })
    await service.list('workspace')
    const preview = await service.preview('workspace', 'source')
    expect(preview!.sites).toEqual([
      { domain: 'google.test', hosts: ['google.test', 'accounts.google.test', 'mail.google.test'], lastUsed: 90, tracker: false, status: 'existing' },
      { domain: 'plain.test', hosts: ['plain.test', 'www.plain.test'], lastUsed: 50, tracker: false, status: 'new' },
      { domain: 'old.test', hosts: ['old.test'], lastUsed: 10, tracker: false, status: 'new' },
      { domain: 'barred.test', hosts: ['barred.test'], lastUsed: null, tracker: false, status: 'blocked' },
      { domain: 'doubleclick.net', hosts: ['doubleclick.net'], lastUsed: null, tracker: true, status: 'new' },
      { domain: 'user.github.io', hosts: ['user.github.io'], lastUsed: null, tracker: false, status: 'new' }
    ])
    await service.commit(preview!.id, ['google.test'], 'keep')
    expect(ports.write.mock.calls[0]!.slice(1)).toEqual([[expect.objectContaining({ domain: 'google.test' })], 'keep'])
  })
})
