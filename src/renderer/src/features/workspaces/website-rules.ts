/**
 * The rules that text typed or pasted as websites stands for. People write `example.com` or paste a page's address; main
 * takes an origin or a wildcard. Anything else goes on as written, so main can say what is wrong with it.
 */
export function websiteRules(text: string): string[] {
  return text.split(/[\s,;]+/).filter(Boolean).map((entry) => {
    if (entry.includes('*')) return entry
    const local = /^(?:localhost|127(?:\.\d+){3}|\[::1\])(?=[:/]|$)/i.test(entry)
    const address = /^[a-z][a-z\d+.-]*:\/\//i.test(entry) ? entry : `${local ? 'http' : 'https'}://${entry}`
    const url = URL.parse(address)
    return url && /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.origin : entry
  })
}

/** A rule as people read it: the scheme shows only where it is not https. */
export function websiteLabel(rule: string): string {
  return rule.replace(/^https:\/\//, '')
}
