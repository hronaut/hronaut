import { session } from 'electron'
import type { BrowserWorkspaceSite } from '../../../shared/types.js'
import { cookieHost } from '../../browser-import/sites.js'
import type { WorkspaceCookie } from './cookies.js'

/** The website each host belongs to, as asking Chromium again would answer. */
const knownSites = new Map<string, string>()
const MAX_KNOWN_SITES = 10_000

/**
 * The website a host belongs to: `shop.example` for `auth.shop.example`, `me.github.io` for itself. Chromium takes a
 * cookie for every subdomain of a domain except of a public suffix, such as `co.uk` or `github.io`, so the shortest
 * parent it takes one for is the website. The question is asked in a session that keeps nothing on the disk.
 */
async function siteOfHost(host: string): Promise<string> {
  const known = knownSites.get(host)
  if (known !== undefined) return known
  const labels = host.split('.')
  let site = host
  if (labels.length > 1 && !/^[\d.]+$/.test(host) && !host.startsWith('[')) {
    const { cookies } = session.fromPartition('hronaut-site-boundaries')
    for (let start = labels.length - 2; start > 0 && site === host; start--) {
      const domain = labels.slice(start).join('.')
      const taken = await cookies.set({ url: `https://${host}/`, domain, name: 'site', value: '1', secure: true }).then(() => true, () => false)
      if (taken) site = domain
    }
  }
  if (knownSites.size >= MAX_KNOWN_SITES) knownSites.clear()
  knownSites.set(host, site)
  return site
}

/** Local addresses hold a project per port, so each stays a website of its own. */
function standsAlone(url: URL): boolean {
  return !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname) || url.hostname.startsWith('[')
}

/** Groups origins into websites, so one choice covers a sign-in that spans `shop.example` and `auth.shop.example`. */
export async function groupWorkspaceSites(origins: readonly string[]): Promise<BrowserWorkspaceSite[]> {
  const sites = new Map<string, BrowserWorkspaceSite>()
  for (const origin of origins) {
    const url = new URL(origin)
    const site = standsAlone(url) ? origin : await siteOfHost(url.hostname)
    const entry = sites.get(site) ?? { site, origins: [] }
    entry.origins.push(origin)
    sites.set(site, entry)
  }
  return [...sites.values()].sort((first, second) => first.site.localeCompare(second.site))
}

/** The person's choice of a workspace's websites, without those it no longer keeps; all of them without a choice. */
export async function chosenWorkspaceSites(origins: readonly string[], chosen: readonly string[] | undefined): Promise<BrowserWorkspaceSite[]> {
  const sites = await groupWorkspaceSites(origins)
  return chosen ? sites.filter(({ site }) => chosen.includes(site)) : sites
}

/**
 * Picks the cookies of whole websites: those of any of their hosts, and those another site embedded in them keeps for
 * them only.
 */
export async function cookieChooser(sites: readonly string[]): Promise<(cookie: WorkspaceCookie) => Promise<boolean>> {
  // A website that is an origin of its own shares its cookies between ports, as a browser does.
  const chosen = new Set(sites.map((site) => URL.canParse(site) ? new URL(site).hostname : site))
  return async (cookie) => {
    if (cookie.domain && chosen.has(await siteOfHost(cookieHost(cookie)))) return true
    const top = cookie.partitionKey && URL.parse(cookie.partitionKey.topLevelSite)
    return Boolean(top && chosen.has(await siteOfHost(top.hostname)))
  }
}

/**
 * Which of the listed websites these copied cookies and origins with data belong to. Without a list, such as for a
 * workspace no page opened in yet, those of the cookies.
 */
export async function sitesWithData(
  listed: readonly BrowserWorkspaceSite[],
  cookieHosts: readonly string[],
  storedOrigins: readonly string[]
): Promise<string[]> {
  const cookieSites = new Set(await Promise.all(cookieHosts.map(siteOfHost)))
  if (!listed.length) return [...cookieSites].sort()
  return listed.filter(({ site, origins }) => (
    cookieSites.has(URL.canParse(site) ? new URL(site).hostname : site) || origins.some((origin) => storedOrigins.includes(origin))
  )).map(({ site }) => site)
}
