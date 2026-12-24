import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CookiesSetDetails } from 'electron'

// Chromium's answer for these: it takes no cookie for all subdomains of a public suffix.
const PUBLIC_SUFFIXES = new Set(['example', 'uk', 'co.uk', 'io', 'github.io'])
const asked = vi.fn(async ({ domain }: CookiesSetDetails) => {
  if (PUBLIC_SUFFIXES.has(domain!)) throw new Error('Failed to set cookie with an invalid domain attribute')
})
vi.mock('electron', () => ({ session: { fromPartition: () => ({ cookies: { set: asked } }) } }))
const { chosenWorkspaceSites, cookieChooser, groupWorkspaceSites, sitesWithData } = await import('../src/main/browser/workspace-copy/sites.js')

const cookie = (domain: string, topLevelSite?: string) => ({
  name: 'session', value: '1', domain, sameSite: 'lax' as const, ...(topLevelSite ? { partitionKey: { topLevelSite, hasCrossSiteAncestor: true } } : {})
})

describe('websites of a workspace', () => {
  beforeEach(() => { asked.mockClear() })

  it('groups hosts into the website they belong to, and keeps local projects apart', async () => {
    expect(await groupWorkspaceSites([
      'https://auth.shop.example', 'https://shop.example', 'https://app.shop.example', 'https://me.github.io', 'https://you.github.io',
      'https://www.bank.co.uk', 'http://localhost:3000', 'http://localhost:4000', 'http://127.0.0.1:3000', 'http://[::1]:3000'
    ])).toEqual([
      { site: 'bank.co.uk', origins: ['https://www.bank.co.uk'] },
      { site: 'http://[::1]:3000', origins: ['http://[::1]:3000'] },
      { site: 'http://127.0.0.1:3000', origins: ['http://127.0.0.1:3000'] },
      { site: 'http://localhost:3000', origins: ['http://localhost:3000'] },
      { site: 'http://localhost:4000', origins: ['http://localhost:4000'] },
      { site: 'me.github.io', origins: ['https://me.github.io'] },
      { site: 'shop.example', origins: ['https://auth.shop.example', 'https://shop.example', 'https://app.shop.example'] },
      { site: 'you.github.io', origins: ['https://you.github.io'] }
    ].sort((first, second) => first.site.localeCompare(second.site)))
    asked.mockClear()
    await groupWorkspaceSites(['https://auth.shop.example'])
    expect(asked).not.toHaveBeenCalled()
  })

  it('keeps only chosen websites the workspace still has', async () => {
    const origins = ['https://shop.example', 'https://mail.example']
    expect(await chosenWorkspaceSites(origins, ['shop.example', 'gone.example'])).toEqual([{ site: 'shop.example', origins: ['https://shop.example'] }])
    expect(await chosenWorkspaceSites(origins, undefined)).toHaveLength(2)
  })

  it('picks the cookies of every host of a chosen website and those kept for its pages', async () => {
    const chosen = await cookieChooser(['shop.example', 'http://localhost:3000'])
    expect(await Promise.all([
      cookie('.shop.example'), cookie('auth.shop.example'), cookie('localhost'), cookie('embed.example', 'https://shop.example')
    ].map(chosen))).toEqual([true, true, true, true])
    expect(await Promise.all([
      cookie('notshop.example'), cookie('embed.example'), cookie('embed.example', 'https://mail.example')
    ].map(chosen))).toEqual([false, false, false])
  })

  it('names the listed websites that had data, or those of the cookies when none is listed', async () => {
    const listed = await groupWorkspaceSites(['https://shop.example', 'https://mail.example', 'https://news.example', 'http://localhost:3000'])
    expect(await sitesWithData(listed, ['auth.shop.example', 'tracker.example', 'localhost'], ['https://mail.example']))
      .toEqual(['http://localhost:3000', 'mail.example', 'shop.example'])
    expect(await sitesWithData([], ['auth.shop.example', 'shop.example'], [])).toEqual(['shop.example'])
  })
})
