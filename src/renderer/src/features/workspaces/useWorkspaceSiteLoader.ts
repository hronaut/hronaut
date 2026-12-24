import type { BrowserWorkspaceSite } from '../../../../shared/types.js'

export type WorkspaceSiteLoadResult =
  | { status: 'ready'; sites: BrowserWorkspaceSite[] }
  | { status: 'error'; error: unknown }
  | { status: 'stale' }

export function createWorkspaceSiteLoader(
  listSites: (workspaceId: string) => Promise<BrowserWorkspaceSite[]>
): {
    load: (workspaceId: string) => Promise<WorkspaceSiteLoadResult>
    invalidate: () => void
  } {
  let generation = 0

  return {
    async load(workspaceId) {
      const requestGeneration = ++generation
      try {
        const sites = await listSites(workspaceId)
        return requestGeneration === generation
          ? { status: 'ready', sites }
          : { status: 'stale' }
      } catch (error) {
        return requestGeneration === generation
          ? { status: 'error', error }
          : { status: 'stale' }
      }
    },
    invalidate() {
      generation += 1
    }
  }
}
