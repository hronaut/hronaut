import { beforeEach, describe, expect, it, vi } from 'vitest'

const { initializeBrowser } = vi.hoisted(() => ({ initializeBrowser: vi.fn<() => Promise<void>>() }))
vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('../src/main/browser/browser-lifecycle/initialize-browser.js', () => ({ initializeBrowser }))
vi.mock('../src/main/browser/mcp-tab-groups/mcp-tab-groups.js', () => ({ listMcpTabGroups: () => [{ id: 'open' }] }))

const { WorkspaceMetadataError } = await import('../src/main/browser/tab-store.js')
const { openWorkspaces } = await import('../src/main/startup/open-workspaces.js')
const { createNativeBrowserActions } = await import('../src/main/workspace-startup.js')

function setup() {
  const workspaceStartup: Parameters<typeof openWorkspaces>[0]['workspaceStartup'] = { initialization: null, initialized: false, failure: undefined }
  const quit = { quitting: false }
  const forgetRemovedWorkspacesSitePermissions = vi.fn(async (_currentWorkspaces: () => Iterable<string> | null) => undefined)
  const loadFile = vi.fn(async () => undefined)
  const open = () => openWorkspaces({
    window: { loadFile } as never,
    browser: { listSavedTabGroups: () => [{ id: 'saved' }], options: { profilePath: '/nonexistent/profile' } } as never,
    workspaceStartup,
    quit,
    forgetRemovedWorkspacesSitePermissions
  })
  const ran = vi.fn()
  const runNativeBrowserAction = createNativeBrowserActions({ workspaceStartup, reportBrowserActionFailure: vi.fn() })
  return { workspaceStartup, quit, forgetRemovedWorkspacesSitePermissions, open, ran, act: () => runNativeBrowserAction('open a tab', ran) }
}

beforeEach(() => { initializeBrowser.mockReset() })

describe('opening the saved workspaces', () => {
  it('holds reads and skips native actions until the restore ends, from the moment it is called', async () => {
    let restored!: () => void
    initializeBrowser.mockImplementation(() => new Promise<void>((resolve) => { restored = resolve }))
    const { workspaceStartup, open, act, ran } = setup()
    act()
    const opening = open()
    // Nothing runs between creating the runtime and this, so no read finds workspaces that are neither starting nor up.
    const { initialization } = workspaceStartup
    expect(initialization).toBeInstanceOf(Promise)
    await vi.waitFor(() => expect(initializeBrowser).toHaveBeenCalledOnce())
    act()
    expect(ran).not.toHaveBeenCalled()
    expect(workspaceStartup.initialized).toBe(false)

    restored()
    await opening
    await initialization
    expect(workspaceStartup).toEqual({ initialization: null, initialized: true, failure: undefined })
    act()
    expect(ran).toHaveBeenCalledOnce()
  })

  it('names the workspaces whose site permissions stay, and none once Hronaut quits', async () => {
    initializeBrowser.mockResolvedValue(undefined)
    const { open, quit, forgetRemovedWorkspacesSitePermissions } = setup()
    await open()
    const currentWorkspaces = forgetRemovedWorkspacesSitePermissions.mock.calls[0]![0]
    expect(currentWorkspaces()).toEqual(['open', 'saved'])
    quit.quitting = true
    expect(currentWorkspaces()).toBeNull()
  })

  it.each([
    ['rejected metadata, which it keeps for the answers to the shell', new WorkspaceMetadataError('invalid-json'), true],
    ['any other failure', new Error('disk full'), false]
  ])('ends the wait and keeps the workspaces down after %s', async (_name, error, kept) => {
    initializeBrowser.mockRejectedValue(error)
    const { workspaceStartup, open, act, ran, forgetRemovedWorkspacesSitePermissions } = setup()
    await expect(open()).rejects.toBe(error)
    expect(workspaceStartup).toEqual({ initialization: null, initialized: false, failure: kept ? error : undefined })
    act()
    expect(ran).not.toHaveBeenCalled()
    expect(forgetRemovedWorkspacesSitePermissions).not.toHaveBeenCalled()
  })
})
