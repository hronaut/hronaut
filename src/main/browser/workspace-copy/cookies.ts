import type { Cookie, CookiesSetDetails, Session } from 'electron'
import { LocalizedError } from '../../localized-error.js'
import type { SiteDataPage } from './site-data-page.js'

/** The website a partitioned cookie belongs to: the one that embeds the cookie's own site. */
export interface CookiePartitionKey {
  topLevelSite: string
  hasCrossSiteAncestor: boolean
}

/** A cookie with its partition, which Electron's cookies API neither reports nor sets. */
export type WorkspaceCookie = Cookie & {
  partitionKey?: CookiePartitionKey
  /** Whether its partition exists only in memory, so no other profile can hold the cookie. */
  partitionKeyOpaque?: boolean
}

/** A cookie as Chromium's debugger lists it. */
export interface DebuggerCookie {
  name: string
  value: string
  domain: string
  path: string
  expires: number
  httpOnly: boolean
  secure: boolean
  session: boolean
  sameSite?: 'Strict' | 'Lax' | 'None'
  partitionKey?: CookiePartitionKey
  partitionKeyOpaque?: boolean
}

const SAME_SITE = { Strict: 'strict', Lax: 'lax', None: 'no_restriction' } as const
const DEBUGGER_SAME_SITE = { strict: 'Strict', lax: 'Lax', no_restriction: 'None', unspecified: undefined } as const

function partitionId(cookie: WorkspaceCookie): string {
  const key = cookie.partitionKey
  return key ? `${key.topLevelSite}\u0000${key.hasCrossSiteAncestor}` : ''
}

export function cookieIdentity(cookie: WorkspaceCookie): string {
  return `${cookie.domain ?? ''}\u0000${cookie.path ?? '/'}\u0000${cookie.name}\u0000${partitionId(cookie)}`
}

/** Whether both expire together; writing a cookie can round its expiry by a microsecond. */
function sameExpiry(first: number | undefined, second: number | undefined): boolean {
  return first === undefined || second === undefined ? first === second : Math.abs(first - second) < 0.001
}

export function sameCookie(first: WorkspaceCookie | undefined, second: WorkspaceCookie): boolean {
  return first !== undefined && cookieIdentity(first) === cookieIdentity(second)
    && first.value === second.value && !!first.hostOnly === !!second.hostOnly
    && !!first.secure === !!second.secure && !!first.httpOnly === !!second.httpOnly
    && first.sameSite === second.sameSite && sameExpiry(first.expirationDate, second.expirationDate)
}

function cookieUrl(cookie: Cookie): string {
  const hostname = cookie.domain?.replace(/^\./, '')
  // The cookie's name is site data, so a person reads the sentence without it.
  if (!hostname) {
    throw new LocalizedError('appErrors.workspaceData.cookieWithoutDomain', undefined, { message: `Cannot copy cookie ${cookie.name} without a domain` })
  }
  return `${cookie.secure ? 'https' : 'http'}://${hostname}${cookie.path || '/'}`
}

export function cookieDetails(cookie: Cookie): CookiesSetDetails {
  return {
    url: cookieUrl(cookie),
    name: cookie.name,
    value: cookie.value,
    ...(!cookie.hostOnly && cookie.domain ? { domain: cookie.domain } : {}),
    ...(cookie.path ? { path: cookie.path } : {}),
    ...(cookie.secure ? { secure: true } : {}),
    ...(cookie.httpOnly ? { httpOnly: true } : {}),
    ...(cookie.expirationDate !== undefined ? { expirationDate: cookie.expirationDate } : {}),
    ...(cookie.sameSite ? { sameSite: cookie.sameSite } : {})
  }
}

/** Every cookie of the page's workspace, with partitions. */
export async function readCookies(page: SiteDataPage): Promise<WorkspaceCookie[]> {
  const { cookies } = await page.send('Network.getAllCookies') as { cookies: DebuggerCookie[] }
  return cookies.map(({ name, value, domain, path, expires, httpOnly, secure, session, sameSite, partitionKey, partitionKeyOpaque }) => ({
    name, value, domain, path, httpOnly, secure, session,
    hostOnly: !domain.startsWith('.'),
    sameSite: sameSite ? SAME_SITE[sameSite] : 'unspecified',
    ...(session ? {} : { expirationDate: expires }),
    ...(partitionKey ? { partitionKey } : {}),
    ...(partitionKeyOpaque ? { partitionKeyOpaque } : {})
  }))
}

export async function writeCookie(browserSession: Session, page: SiteDataPage, cookie: WorkspaceCookie): Promise<void> {
  if (!cookie.partitionKey) return browserSession.cookies.set(cookieDetails(cookie))
  const { sameSite, expirationDate, ...details } = cookieDetails(cookie)
  const { success } = await page.send('Network.setCookie', {
    ...details,
    ...(sameSite && DEBUGGER_SAME_SITE[sameSite] ? { sameSite: DEBUGGER_SAME_SITE[sameSite] } : {}),
    ...(expirationDate !== undefined ? { expires: expirationDate } : {}),
    partitionKey: cookie.partitionKey
  }) as { success: boolean }
  if (!success) throw new Error('Chromium refused a partitioned cookie')
}

/**
 * Expires an exact cookie. cookies.remove(url, name) can match another path or domain, so it must not be used to undo
 * or finish a copy.
 */
export async function expireCookie(browserSession: Session, page: SiteDataPage, cookie: WorkspaceCookie): Promise<void> {
  await writeCookie(browserSession, page, { ...cookie, expirationDate: 1 })
}
