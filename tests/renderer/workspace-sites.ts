import type { BrowserWorkspaceSite } from '../../src/shared/types.js'

/** Websites of one origin each, named by it, as main lists local addresses. */
export function sites(...origins: string[]): BrowserWorkspaceSite[] {
  return origins.map((origin) => ({ site: origin, origins: [origin] }))
}
