import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron'
import type { EventChannel, InvokeChannel, SendChannel, SyncChannel } from '../shared/ipc/channel.js'

/**
 * Answers an invoke channel with the channel's result. What the renderer sent arrives as unknown, since any page can
 * send anything, so the handler checks it before use.
 */
export type IpcHandler<Result> = (event: IpcMainInvokeEvent, ...args: unknown[]) => Result | Promise<Result>

/**
 * The check an invoke channel runs before its handler: it throws unless the sender may use the channel. It returns
 * undefined rather than void so that a check whose answer would go unread, a boolean or a promise, does not compile.
 */
export type SenderCheck = (event: IpcMainInvokeEvent) => undefined

/**
 * The check a send or sync channel runs before its listener: false drops the message, since nobody waits for an error.
 * It may throw for a sender that should never reach the channel.
 */
export type SenderFilter = (event: IpcMainEvent) => boolean

/**
 * Main's ipcMain as the registrations see it. Every channel names who may send on it, so a handler nobody guards does
 * not compile, and each listener is checked against its channel's result. senderCheckedIpc makes one.
 */
export interface TypedIpcMain {
  handle<Args extends unknown[], Result>(channel: InvokeChannel<Args, Result>, sender: SenderCheck, listener: NoInfer<IpcHandler<Result>>): void
  on<Args extends unknown[]>(channel: SendChannel<Args>, sender: SenderFilter, listener: (event: IpcMainEvent, ...args: unknown[]) => void): void
  /** The page waits for the answer, so a sender the filter turns away gets `refused` instead of none. */
  onSync<Args extends unknown[], Result>(
    channel: SyncChannel<Args, Result>,
    sender: SenderFilter,
    refused: NoInfer<Result>,
    answer: NoInfer<(event: IpcMainEvent, ...args: unknown[]) => Result>
  ): void
}

/** Electron's ipcMain, which takes any listener. Only senderCheckedIpc and withTranslatedIpcErrors register on it. */
export interface UncheckedIpcMain {
  handle(channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void
  on(channel: string, listener: (event: IpcMainEvent, ...args: unknown[]) => void): void
}

/** Registers on Electron's ipcMain so that each channel's sender check runs before anything of its handler does. */
export function senderCheckedIpc(ipcMain: UncheckedIpcMain): TypedIpcMain {
  return {
    handle(channel, sender, listener) {
      ipcMain.handle(channel, (event, ...args) => {
        sender(event)
        return listener(event, ...args)
      })
    },
    on(channel, sender, listener) {
      ipcMain.on(channel, (event, ...args) => {
        if (sender(event)) listener(event, ...args)
      })
    },
    onSync(channel, sender, refused, answer) {
      ipcMain.on(channel, (event, ...args) => {
        event.returnValue = sender(event) ? answer(event, ...args) : refused
      })
    }
  }
}

/** Sends an event on a channel to one renderer, with the arguments the channel takes. */
export function sendTo<Args extends unknown[]>(contents: Pick<WebContents, 'send'>, channel: EventChannel<Args>, ...args: NoInfer<Args>): void {
  contents.send(channel, ...args)
}
