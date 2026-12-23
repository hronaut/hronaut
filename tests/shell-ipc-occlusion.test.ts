import type { IpcMainEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { registerShellIpc } from '../src/main/shell-ipc.js'
import { checkedIpc } from './helpers/checked-ipc.js'

// The fake browser below stubs the functions the code under test calls; these reach its stubs.
vi.mock('../src/main/browser/trusted-chrome-occlusion/trusted-chrome-occlusion.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/trusted-chrome-occlusion/trusted-chrome-occlusion.js')>(),
  setBrowserContentOccluded: (browser: { setBrowserContentOccluded: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.setBrowserContentOccluded(...args)
}))

type Listener = (event: IpcMainEvent, ...args: unknown[]) => void

function shellIpc(tabs: { setBrowserContentOccluded: ReturnType<typeof vi.fn> }) {
  const listeners = new Map<string, Listener>()
  const ipcMain = checkedIpc((channel: string, listener: Listener) => { listeners.set(channel, listener) })
  const host = {
    handleBrowserIpc: vi.fn(),
    acceptMainShellMessage: vi.fn(() => true),
    tabs: () => tabs,
    sidebarOverlay: () => ({ occlusionChanged: vi.fn() })
  }
  registerShellIpc(ipcMain as never, host as never)
  const sender = { isDestroyed: () => false, send: vi.fn() }
  return {
    sender,
    occlude: (occluded: boolean, request: unknown) => listeners.get('browser:content-occluded')!({ sender } as unknown as IpcMainEvent, occluded, request)
  }
}

describe('covering the pages with trusted chrome', () => {
  it('leaves the report to the tab runtime, with the request it answers', () => {
    const tabs = { setBrowserContentOccluded: vi.fn() }
    const { sender, occlude } = shellIpc(tabs)
    occlude(true, 2)
    expect(tabs.setBrowserContentOccluded).toHaveBeenCalledExactlyOnceWith(true, 2)
    expect(sender.send).not.toHaveBeenCalled()
  })

  it('refuses a request that is not a whole number it can echo', () => {
    const tabs = { setBrowserContentOccluded: vi.fn() }
    const { occlude } = shellIpc(tabs)
    for (const request of [undefined, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '2']) {
      expect(() => occlude(true, request)).toThrow('Invalid browser content occlusion request')
    }
    expect(tabs.setBrowserContentOccluded).not.toHaveBeenCalled()
  })
})
