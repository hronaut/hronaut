import { senderCheckedIpc, type TypedIpcMain } from '../../src/main/typed-ipc.js'

/**
 * An ipcMain for registration tests. `register` receives each channel with the listener Electron would call, which runs
 * the channel's sender check first, so a test that calls it goes through the same check as a renderer's message.
 */
export function checkedIpc(register: (channel: string, listener: never) => unknown): TypedIpcMain {
  const add = (channel: string, listener: unknown): void => { register(channel, listener as never) }
  return senderCheckedIpc({ handle: add, on: add })
}
