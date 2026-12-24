import type { Cookie } from 'electron'
import type { ImportSite } from './contracts.js'

export function cookieHost(cookie: Cookie): string {
  return cookie.domain!.replace(/^\./, '').toLowerCase()
}

/** Whether one host is the other, or a subdomain of it. */
export function hostsOverlap(first: string, second: string): boolean {
  return first === second || first.endsWith(`.${second}`) || second.endsWith(`.${first}`)
}

/**
 * Groups cookies into websites, so one choice brings a sign-in that spans `google.com` and `accounts.google.com`.
 * A browser never keeps a cookie for all subdomains of a public suffix such as `co.uk` or `github.io`, so a host whose
 * cookies reach its subdomains is a website, and everything below it is part of that website. Hosts without such a
 * parent stay on their own, except `www`, which joins its bare domain.
 */
export function groupImportSites(cookies: Cookie[]): ImportSite[] {
  const hosts = new Set(cookies.map(cookieHost))
  const roots = new Set(cookies.filter(cookie => !cookie.hostOnly).map(cookieHost))
  const siteOf = (host: string): string => {
    const labels = host.split('.')
    for (let start = labels.length - 1; start >= 0; start--) {
      const parent = labels.slice(start).join('.')
      if (roots.has(parent)) return parent
    }
    return host.startsWith('www.') && hosts.has(host.slice(4)) ? host.slice(4) : host
  }
  const sites = new Map<string, ImportSite>()
  for (const cookie of cookies) {
    const host = cookieHost(cookie)
    const domain = siteOf(host)
    const site = sites.get(domain) ?? { domain, hosts: [], cookies: [], replace: false }
    if (!site.hosts.includes(host)) site.hosts.push(host)
    site.cookies.push(cookie)
    sites.set(domain, site)
  }
  for (const site of sites.values()) {
    site.hosts.sort((a, b) => Number(b === site.domain) - Number(a === site.domain) || a.localeCompare(b))
  }
  return [...sites.values()]
}
