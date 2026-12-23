import { afterEach, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => ({ app: { quit: vi.fn() } }))
vi.mock('electron', () => electron)

import { WorkspaceMetadataError } from '../src/main/browser/tab-store.js'
import { showStartupFailureNotice, showWorkspaceRecoveryNotice } from '../src/main/startup-notices.js'
import { translate, type MessageKey, type MessageParameters } from '../src/shared/i18n.js'

function startup(options: { window?: () => Promise<void>; dialog?: () => Promise<Electron.MessageBoxReturnValue> } = {}) {
  const host = {
    text: (key: MessageKey, parameters?: MessageParameters) => translate('de-DE', key, parameters),
    showStartupNotice: vi.fn(options.window ?? (async () => undefined)),
    showMessageBox: vi.fn(options.dialog ?? (async () => ({ response: 0, checkboxChecked: false })))
  }
  return { host, showStartupNotice: host.showStartupNotice, showMessageBox: host.showMessageBox }
}

const notice = {
  title: translate('de-DE', 'native.dialog.workspaceRecoveryTitle'),
  message: translate('de-DE', 'native.dialog.workspaceRecoveryMessage'),
  detail: translate('de-DE', 'native.dialog.workspaceRecoveryDetail'),
  quit: translate('de-DE', 'native.menu.quit')
}

afterEach(() => {
  vi.restoreAllMocks()
  electron.app.quit.mockReset()
})

describe('workspace recovery notice', () => {
  it('tells the person in Hronaut\'s own window, in the interface language, and quits once it closes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let close!: () => void
    const { host, showStartupNotice, showMessageBox } = startup({ window: () => new Promise<void>((resolve) => { close = resolve }) })
    const error = new WorkspaceMetadataError('invalid-json')
    const shown = showWorkspaceRecoveryNotice(host, error)
    expect(showStartupNotice).toHaveBeenCalledExactlyOnceWith(notice)
    await Promise.resolve()
    expect(electron.app.quit).not.toHaveBeenCalled()

    close()
    await shown
    expect(electron.app.quit).toHaveBeenCalledOnce()
    expect(showMessageBox).not.toHaveBeenCalled()
  })

  it('falls back to the system dialog with the same notice when its window cannot show it, then quits', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { host, showMessageBox } = startup({ window: async () => { throw new Error('synthetic /private/profile/tabs.json failure') } })
    await showWorkspaceRecoveryNotice(host, new WorkspaceMetadataError('invalid-json'))
    expect(showMessageBox).toHaveBeenCalledExactlyOnceWith({
      type: 'error', title: notice.title, message: notice.message, detail: notice.detail,
      buttons: [notice.quit], defaultId: 0, cancelId: 0, noLink: true
    })
    expect(electron.app.quit).toHaveBeenCalledOnce()
    // Neither the failure's text nor a path reaches the log.
    expect(JSON.stringify(logged.mock.calls)).not.toContain('private')
  })

  it('still quits when neither the window nor the system dialog can show the notice', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { host } = startup({
      window: async () => { throw new Error('synthetic window failure') },
      dialog: async () => { throw new Error('synthetic dialog failure') }
    })
    await showWorkspaceRecoveryNotice(host, new WorkspaceMetadataError('invalid-json'))
    expect(electron.app.quit).toHaveBeenCalledOnce()
  })
})

describe('startup failure notice', () => {
  const failed = {
    title: translate('de-DE', 'native.dialog.startupFailedTitle'),
    message: translate('de-DE', 'native.dialog.startupFailedMessage'),
    detail: translate('de-DE', 'native.dialog.startupFailedDetail'),
    quit: translate('de-DE', 'native.menu.quit')
  }

  it('says in Hronaut\'s own window, in the interface language, that Hronaut could not start, and quits once it closes', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let close!: () => void
    const { host, showStartupNotice, showMessageBox } = startup({ window: () => new Promise<void>((resolve) => { close = resolve }) })
    const error = new Error('EACCES: /private/profile/settings.json')
    const shown = showStartupFailureNotice(host, error)
    expect(showStartupNotice).toHaveBeenCalledExactlyOnceWith(failed)
    // The notice names no file; the log keeps the error for whoever investigates.
    expect(JSON.stringify(showStartupNotice.mock.calls)).not.toContain('private')
    expect(logged).toHaveBeenCalledWith('[startup] Hronaut could not start:', error)
    await Promise.resolve()
    expect(electron.app.quit).not.toHaveBeenCalled()

    close()
    await shown
    expect(electron.app.quit).toHaveBeenCalledOnce()
    expect(showMessageBox).not.toHaveBeenCalled()
  })

  it('falls back to the system dialog, and quits even when that cannot show either', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { host, showMessageBox } = startup({
      window: async () => { throw new Error('synthetic window failure') },
      dialog: async () => { throw new Error('synthetic dialog failure') }
    })
    await showStartupFailureNotice(host, new Error('synthetic startup failure'))
    expect(showMessageBox).toHaveBeenCalledExactlyOnceWith({
      type: 'error', title: failed.title, message: failed.message, detail: failed.detail,
      buttons: [failed.quit], defaultId: 0, cancelId: 0, noLink: true
    })
    expect(electron.app.quit).toHaveBeenCalledOnce()
  })
})
