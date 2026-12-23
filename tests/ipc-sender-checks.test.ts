import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InvokeChannel, SendChannel, SyncChannel } from '../src/shared/ipc/channel.js'
import { checkedIpc } from './helpers/checked-ipc.js'

vi.mock('electron', () => ({ app: { isPackaged: false } }))

const { createIpcGuards } = await import('../src/main/ipc-guards.js')
const { registerHomeIpc } = await import('../src/main/home/home-ipc.js')
const { registerLicenseIpc } = await import('../src/main/license/license-ipc.js')

const SHELL_URL = 'http://127.0.0.1:5173/'
const PANEL_URL = 'http://127.0.0.1:5173/#panel'
const ASK = 'ask' as InvokeChannel<[number], number>
const TELL = 'tell' as SendChannel<[number]>
const WAIT = 'wait' as SyncChannel<[number], number>

function registered() {
  const listeners = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  return { listeners, ipc: checkedIpc((channel, listener) => { listeners.set(channel, listener) }) }
}

describe('a channel\'s sender check', () => {
  it('runs before its handler, which a refused sender never reaches', () => {
    const { ipc, listeners } = registered()
    const handler = vi.fn((_event: IpcMainInvokeEvent, value: unknown) => Number(value) + 1)
    ipc.handle(ASK, (event) => { if (event.sender.id !== 1) throw new Error('Refused') }, handler)
    expect(() => listeners.get('ask')!({ sender: { id: 2 } }, 1)).toThrow('Refused')
    expect(handler).not.toHaveBeenCalled()
    expect(listeners.get('ask')!({ sender: { id: 1 } }, 1)).toBe(2)
  })

  it('drops a message it turns away', () => {
    const { ipc, listeners } = registered()
    const listener = vi.fn()
    ipc.on(TELL, (event) => event.sender.id === 1, listener)
    listeners.get('tell')!({ sender: { id: 2 } }, 7)
    expect(listener).not.toHaveBeenCalled()
    const event = { sender: { id: 1 } }
    listeners.get('tell')!(event, 7)
    expect(listener).toHaveBeenCalledExactlyOnceWith(event, 7)
  })

  it('still answers a page that waits, without asking the listener for a sender it turns away', () => {
    const { ipc, listeners } = registered()
    const answer = vi.fn((_event: IpcMainEvent, value: unknown) => Number(value) + 1)
    ipc.onSync(WAIT, (event) => event.sender.id === 1, 0, answer)
    const ask = (id: number) => {
      const event = { sender: { id }, returnValue: undefined }
      listeners.get('wait')!(event, 1)
      return event.returnValue
    }
    expect(ask(2)).toBe(0)
    expect(answer).not.toHaveBeenCalled()
    expect(ask(1)).toBe(2)
  })

  it('cannot be left out, answer something nobody reads, or be waited for', () => {
    const { ipc } = registered()
    const listener = () => 1
    // Typecheck covers this file, so each line fails it if the registration starts to compile.
    // @ts-expect-error -- no sender check
    ipc.handle(ASK, listener)
    // @ts-expect-error -- a boolean, which handle would ignore, letting every sender in
    ipc.handle(ASK, () => false, listener)
    // @ts-expect-error -- a promise, whose rejection would come after the handler ran
    ipc.handle(ASK, async () => undefined, listener)
    // @ts-expect-error -- no sender check
    ipc.on(TELL, () => undefined)
    // @ts-expect-error -- a promise is truthy, letting every sender in
    ipc.on(TELL, async () => false, () => undefined)
    // @ts-expect-error -- no sender check
    ipc.onSync(WAIT, 0, listener)
  })
})

describe('the shell and browser checks', () => {
  beforeEach(() => { vi.stubEnv('ELECTRON_RENDERER_URL', SHELL_URL) })
  afterEach(() => { vi.unstubAllEnvs() })

  function guards(startup: { initialized: boolean; failure?: Error }) {
    const { ipc, listeners } = registered()
    const main = {}
    const panel = {}
    const checks = createIpcGuards({
      ipcMain: ipc,
      workspaceStartup: { initialization: null, initialized: startup.initialized, failure: startup.failure as never },
      mainWindowRefs: { window: { webContents: main } as never },
      panelWindowRefs: { window: { webContents: panel } as never, url: PANEL_URL },
      workspaceStartupReads: { run: vi.fn() as never }
    })
    const from = (sender: object, url: string) => ({ sender, senderFrame: { url } }) as unknown as IpcMainInvokeEvent & IpcMainEvent
    return { checks, listeners, shell: from(main, SHELL_URL), panel: from(panel, PANEL_URL), page: from({}, 'https://site.example/') }
  }

  it('refuse a browser change from a website, and from the shell until workspaces are up', () => {
    const change = vi.fn(() => 1)
    const up = guards({ initialized: true })
    up.checks.handleBrowserIpc(ASK, up.checks.assertTrustedShellSender, change)
    expect(() => up.listeners.get('ask')!(up.page)).toThrow('Rejected IPC from an untrusted renderer')
    expect(change).not.toHaveBeenCalled()
    expect(up.listeners.get('ask')!(up.shell)).toBe(1)
    expect(up.listeners.get('ask')!(up.panel)).toBe(1)

    const starting = guards({ initialized: false })
    starting.checks.handleBrowserIpc(ASK, starting.checks.assertTrustedShellSender, change)
    expect(() => starting.listeners.get('ask')!(starting.shell)).toThrow()
    expect(change).toHaveBeenCalledTimes(2)
  })

  it('hear the main window\'s messages only, and none after a failed startup', () => {
    const up = guards({ initialized: true })
    expect(up.checks.acceptMainShellMessage(up.shell)).toBe(true)
    expect(() => up.checks.acceptMainShellMessage(up.panel)).toThrow('Rejected IPC from a non-primary renderer')
    expect(() => up.checks.acceptMainShellMessage(up.page)).toThrow('Rejected IPC from a non-primary renderer')
    // Nobody waits for an answer to a message, so an error here would only be an uncaught exception in main.
    const failed = guards({ initialized: false, failure: new Error('workspaces did not start') })
    expect(failed.checks.acceptMainShellMessage(failed.shell)).toBe(false)
    expect(failed.checks.acceptMainShellMessage(failed.page)).toBe(false)
  })
})

describe('Hronaut\'s fixed links', () => {
  it('open for Home and the shell only', () => {
    const { ipc, listeners } = registered()
    const openExternal = vi.fn(async () => undefined)
    registerHomeIpc({ handleBrowserIpc: ipc.handle, workspaceStartupFailure: () => undefined, openExternal } as never)
    registerLicenseIpc(ipc, { assertTrustedSender: () => { throw new Error('Rejected IPC from an untrusted renderer') }, openExternal } as never)
    const page = { sender: {}, senderFrame: { url: 'https://site.example/' } }
    for (const channel of ['hronaut-home:open-setup-help', 'hronaut-home:open-setup-feedback', 'hronaut-home:open-agent-guide', 'license:open-purchase', 'license:open-trial-feedback']) {
      expect(() => listeners.get(channel)!(page, 'codex'), channel).toThrow(/^Rejected IPC from/)
    }
    expect(openExternal).not.toHaveBeenCalled()
  })
})
