import { describe, expect, it, vi } from 'vitest'
import type { Cookie, CookiesSetDetails, Session } from 'electron'
vi.mock('electron', () => ({ session: {}, WebContentsView: class {} }))
import { groupImportSites } from '../src/main/browser-import/sites.js'
import { writeImportedCookies as writeSites } from '../src/main/browser-import/write.js'
/** Keeps what the workspace has, as the older cases expect; the replacing cases pass their choice. */
function writeImportedCookies(target: Session, cookies: Cookie[], origins: string[], allowed: (cookie: Cookie) => boolean, existing: 'keep' | 'replace' = 'keep') {
  return writeSites(target, groupImportSites(cookies).map(site => ({ ...site, replace: existing === 'replace' })), { origins, allowed })
}
const outcomes = (result: Awaited<ReturnType<typeof writeSites>>) => Object.fromEntries(result.sites.map(site => [site.domain, site.outcome]))
function cookie(domain: string, value = 'new'): Cookie { return { domain, value, name: 'session', path: '/', secure: true, httpOnly: true, hostOnly: !domain.startsWith('.'), session: true, sameSite: 'lax' } }
function jar(initial: Cookie[] = []) {
  const cookies = new Map(initial.map(c => [c.domain!, { ...c }]))
  const target = {
    cookies: {
      get: vi.fn(async () => [...cookies.values()].map(c => ({ ...c }))), flushStore: vi.fn(async () => {}),
      set: vi.fn(async (details: CookiesSetDetails) => {
        const domain = details.domain ?? new URL(details.url).hostname
        if (details.expirationDate === 1) cookies.delete(domain)
        else cookies.set(domain, { ...cookie(domain), ...details })
      })
    }
  }
  return { cookies, target, session: target as unknown as Session }
}
describe('workspace cookie writes', () => {
  it('skips whole overlapping sites with existing cookies or storage and policy-blocked sites', async () => {
    const { cookies, session } = jar([cookie('.existing.test', 'keep')])
    const result = await writeImportedCookies(session, [cookie('app.existing.test'), cookie('storage.test'), cookie('blocked.test'), cookie('fresh.test')], ['https://storage.test'], c => c.domain !== 'blocked.test')
    expect(outcomes(result)).toEqual({ 'app.existing.test': 'kept', 'storage.test': 'kept', 'blocked.test': 'blocked', 'fresh.test': 'imported' })
    expect(result).toMatchObject({ recoveryRequired: false, origins: ['https://fresh.test'] })
    expect([...cookies.keys()]).toEqual(['.existing.test', 'fresh.test'])
    expect(cookies.get('.existing.test')?.value).toBe('keep')
  })
  it('continues past an unreadable write without deleting successful or existing cookies', async () => {
    const { cookies, target, session } = jar([cookie('unrelated.test', 'keep')])
    const normal = target.cookies.set.getMockImplementation()!
    target.cookies.set.mockImplementation(async details => { if (details.domain === '.second.test') throw new Error('private value must not escape'); await normal(details) })
    const result = await writeImportedCookies(session, [cookie('.first.test'), cookie('.second.test'), cookie('.third.test')], [], () => true)
    expect(outcomes(result)).toEqual({ 'first.test': 'imported', 'second.test': 'failed', 'third.test': 'imported' })
    expect(result.recoveryRequired).toBe(false)
    expect([...cookies.keys()]).toEqual(['unrelated.test', '.first.test', '.third.test'])
    expect(target.cookies.set.mock.calls.every(([details]) => details.expirationDate !== 1)).toBe(true)
  })
  it('preserves a cookie changed by an open page while another write fails', async () => {
    const { cookies, target, session } = jar()
    const normal = target.cookies.set.getMockImplementation()!
    target.cookies.set.mockImplementation(async details => {
      if (details.domain === '.second.test') {
        cookies.set('.first.test', cookie('.first.test', 'live-page-value'))
        throw new Error('write failed')
      }
      await normal(details)
    })
    const result = await writeImportedCookies(session, [cookie('.first.test'), cookie('.second.test')], [], () => true)
    expect(cookies.get('.first.test')?.value).toBe('live-page-value')
    expect(outcomes(result)).toEqual({ 'first.test': 'failed', 'second.test': 'failed' })
    expect(target.cookies.set.mock.calls.every(([details]) => details.expirationDate !== 1)).toBe(true)
  })
  it('skips a domain that acquires site data while earlier domains are being imported', async () => {
    const { cookies, target, session } = jar()
    const normal = target.cookies.set.getMockImplementation()!
    target.cookies.set.mockImplementation(async details => {
      await normal(details)
      if (details.domain === '.first.test') cookies.set('.second.test', cookie('.second.test', 'live-page-value'))
    })
    const result = await writeImportedCookies(session, [cookie('.first.test'), cookie('.second.test')], [], () => true)
    expect(outcomes(result)).toEqual({ 'first.test': 'imported', 'second.test': 'kept' })
    expect(cookies.get('.second.test')?.value).toBe('live-page-value')
  })
  it('verifies attributes, detects a silently dropped write and reports failed recovery', async () => {
    const { target, session } = jar()
    target.cookies.set.mockResolvedValue(undefined)
    expect(await writeImportedCookies(session, [cookie('missing.test')], [], () => true)).toMatchObject({ sites: [{ outcome: 'failed' }], recoveryRequired: false })
    const normal = jar(); normal.target.cookies.flushStore.mockRejectedValue(new Error('disk failure'))
    expect(await writeImportedCookies(normal.session, [cookie('disk.test')], [], () => true)).toMatchObject({ sites: [{ outcome: 'failed' }], recoveryRequired: true })
  })
  it('does not demand recovery when the first destination read fails before any write', async () => {
    const { target, session } = jar()
    target.cookies.get.mockRejectedValueOnce(new Error('read unavailable'))
    expect(await writeImportedCookies(session, [cookie('first.test')], [], () => true)).toEqual({ sites: [{ domain: 'first.test', outcome: 'failed' }], recoveryRequired: false, origins: [] })
    expect(target.cookies.set).not.toHaveBeenCalled()
    expect(target.cookies.flushStore).not.toHaveBeenCalled()
  })
  it('keeps recovery required when a destination read fails after a write', async () => {
    const { target, session } = jar()
    target.cookies.get.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('read unavailable'))
    expect(await writeImportedCookies(session, [cookie('first.test'), cookie('second.test')], [], () => true)).toMatchObject({ sites: [{ outcome: 'failed' }, { outcome: 'failed' }], recoveryRequired: true, origins: ['https://first.test'] })
    expect(target.cookies.set).toHaveBeenCalledTimes(1)
  })
  it('does not flush or reread when all import sites are skipped', async () => {
    const { target, session } = jar([cookie('existing.test', 'keep')])
    target.cookies.flushStore.mockRejectedValue(new Error('unavailable'))
    target.cookies.get.mockResolvedValueOnce([cookie('existing.test', 'keep')]).mockRejectedValueOnce(new Error('unavailable'))
    expect(await writeImportedCookies(session, [cookie('existing.test')], [], () => true)).toEqual({ sites: [{ domain: 'existing.test', outcome: 'kept' }], recoveryRequired: false, origins: [] })
    expect(target.cookies.get).toHaveBeenCalledTimes(1)
    expect(target.cookies.set).not.toHaveBeenCalled()
    expect(target.cookies.flushStore).not.toHaveBeenCalled()
  })
  it('does not touch the destination when no cookies were selected', async () => {
    const { target, session } = jar()
    target.cookies.flushStore.mockRejectedValue(new Error('unavailable'))
    expect(await writeImportedCookies(session, [], [], () => true)).toEqual({ sites: [], recoveryRequired: false, origins: [] })
    expect(target.cookies.get).not.toHaveBeenCalled()
    expect(target.cookies.flushStore).not.toHaveBeenCalled()
  })
  it('replaces the sign-in a workspace has and removes its other cookies of the site', async () => {
    // A site opened once left a cookie of its own, so the import skipped it and the person stayed signed out.
    const { cookies, session } = jar([cookie('.app.test', 'old'), cookie('chat.app.test', 'anonymous'), cookie('other.test', 'keep')])
    const result = await writeImportedCookies(session, [cookie('.app.test')], ['https://app.test'], () => true, 'replace')
    expect(result).toMatchObject({ sites: [{ domain: 'app.test', outcome: 'replaced' }], recoveryRequired: false })
    expect([...cookies.values()].map(c => [c.domain, c.value])).toEqual([['.app.test', 'new'], ['other.test', 'keep']])
  })
  it('keeps the old cookies of a site whose new ones could not all be saved', async () => {
    const { cookies, target, session } = jar([cookie('chat.app.test', 'old')])
    target.cookies.set.mockRejectedValueOnce(new Error('write failed'))
    const result = await writeImportedCookies(session, [cookie('.app.test')], [], () => true, 'replace')
    expect(outcomes(result)).toEqual({ 'app.test': 'failed' })
    expect(cookies.get('chat.app.test')?.value).toBe('old')
  })
  it('does not remove a cookie an open page changed while the site was replaced', async () => {
    const { cookies, target, session } = jar([cookie('chat.app.test', 'old')])
    const normal = target.cookies.set.getMockImplementation()!
    target.cookies.set.mockImplementationOnce(async details => { await normal(details); cookies.set('chat.app.test', cookie('chat.app.test', 'live')) })
    expect(outcomes(await writeImportedCookies(session, [cookie('.app.test')], [], () => true, 'replace'))).toEqual({ 'app.test': 'replaced' })
    expect(cookies.get('chat.app.test')?.value).toBe('live')
  })
  it('leaves subdomains the import lists apart from a host that does not cover them', async () => {
    const { cookies, session } = jar([cookie('shop.test', 'old'), cookie('admin.shop.test', 'keep')])
    expect(outcomes(await writeImportedCookies(session, [cookie('shop.test')], [], () => true, 'replace'))).toEqual({ 'shop.test': 'replaced' })
    expect(cookies.get('admin.shop.test')?.value).toBe('keep')
  })
  it('imports the hosts of a site that the workspace rules allow', async () => {
    const { cookies, session } = jar()
    const result = await writeImportedCookies(session, [cookie('.app.test'), cookie('chat.app.test')], [], c => c.domain === 'chat.app.test')
    expect(outcomes(result)).toEqual({ 'app.test': 'imported' })
    expect([...cookies.keys()]).toEqual(['chat.app.test'])
  })
})
