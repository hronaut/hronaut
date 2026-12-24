import { describe, expect, it } from 'vitest'
import { sites } from './workspace-sites.js'
import type { BrowserWorkspaceSite } from '../../src/shared/types.js'
import { createWorkspaceSiteLoader } from '../../src/renderer/src/features/workspaces/useWorkspaceSiteLoader.js'

function deferred<Value>() {
  let resolve!: (value: Value) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<Value>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('workspace website loader', () => {
  it('ignores an older website list that resolves after the transfer direction changes', async () => {
    const defaultSites = deferred<BrowserWorkspaceSite[]>()
    const workspaceSites = deferred<BrowserWorkspaceSite[]>()
    const loader = createWorkspaceSiteLoader((workspaceId) => (
      workspaceId === 'default' ? defaultSites.promise : workspaceSites.promise
    ))

    const importing = loader.load('default')
    const saving = loader.load('workspace')
    workspaceSites.resolve(sites('https://workspace.example'))
    expect(await saving).toEqual({ status: 'ready', sites: sites('https://workspace.example') })

    defaultSites.resolve(sites('https://default.example'))
    expect(await importing).toEqual({ status: 'stale' })
  })

  it('ignores a rejected request after the workspace editor closes', async () => {
    const pending = deferred<BrowserWorkspaceSite[]>()
    const loader = createWorkspaceSiteLoader(() => pending.promise)
    const loading = loader.load('workspace')

    loader.invalidate()
    pending.reject(new Error('late IPC failure'))

    expect(await loading).toEqual({ status: 'stale' })
  })
})
