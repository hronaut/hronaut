import { app, BrowserWindow, session, webContents, type Session, type WebContents } from 'electron'
import { join } from 'node:path'
import type { EncodedVideoFrame } from '../../../shared/video.js'

/** How long the hidden page may take to load before the recording gives it up. */
const LOAD_TIMEOUT_MS = 15_000

const PARTITION = 'video-recorder'

/** The page each hidden recorder may capture, by the recorder's own webContents id. */
const capturedPages = new Map<number, WebContents>()
let recorderSession: Session | undefined

/** The recorders' in-memory session: it shares nothing but the one tab each recorder was opened for. */
function sharedSession(): Session {
  if (recorderSession) return recorderSession
  recorderSession = session.fromPartition(PARTITION)
  recorderSession.setPermissionRequestHandler((contents, permission, callback) => {
    callback(permission === 'display-capture' && capturedPages.has(contents.id))
  })
  recorderSession.setDisplayMediaRequestHandler((request, callback) => {
    const recorder = request.frame ? webContents.fromFrame(request.frame) : undefined
    const page = recorder ? capturedPages.get(recorder.id) : undefined
    // Without a video source, Electron refuses the request.
    callback(page && !page.isDestroyed() ? { video: page.mainFrame } : {})
  })
  return recorderSession
}

export interface VideoEncoderWindow {
  /** Settles once the hidden page can encode; rejects when it could not load. */
  readonly ready: Promise<void>
  /** Sets the size of the recording's frames, before the first one. */
  begin(width: number, height: number): Promise<void>
  /** Starts receiving the tab's frames; it fails while Chromium does not draw the tab. */
  listen(): Promise<void>
  /** The tab's newest frame that came at or after this epoch time, encoded; null when there is none to add, 'ended' once none will come. */
  take(since: number, still: boolean, key: boolean): Promise<EncodedVideoFrame | 'ended' | null>
  /** Encodes a picture given as a data URL. */
  picture(url: string, key: boolean): Promise<EncodedVideoFrame>
  close(): void
}

/**
 * Opens a hidden, sandboxed page of Hronaut's own that receives the tab's frames from Chromium and encodes them, so the
 * main process handles only the encoded bytes. It has no Node, preload, page scripts or network, and may capture only
 * this tab.
 */
export function openVideoEncoderWindow(page: WebContents): VideoEncoderWindow {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, session: sharedSession() }
  })
  const contents = window.webContents
  const id = contents.id
  capturedPages.set(id, page)
  let failure: Error | undefined
  let reject!: (error: Error) => void
  // Electron may leave load and script promises pending when their window goes away, so each also waits for that.
  const ended = new Promise<never>((_resolve, rejectPromise) => { reject = rejectPromise })
  void ended.catch(() => undefined)
  const end = (error: Error): void => {
    failure ??= error
    reject(failure)
    capturedPages.delete(id)
    if (!window.isDestroyed()) window.destroy()
  }
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', event => event.preventDefault())
  contents.on('render-process-gone', () => end(new Error('Video recorder stopped unexpectedly')))
  const timer = setTimeout(() => end(new Error('Video recorder did not start')), LOAD_TIMEOUT_MS)
  const load = process.env.ELECTRON_RENDERER_URL
    ? window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/video-recorder.html`)
    : window.loadFile(join(__dirname, '../renderer/video-recorder.html'))
  const ready = Promise.race([load, ended]).finally(() => clearTimeout(timer))
  void ready.catch(() => undefined)

  const call = async <T>(method: string, ...args: unknown[]): Promise<T> => {
    await ready
    if (failure) throw failure
    // Capturing a tab needs a user gesture in the page that asks; the person or the agent asked for the recording.
    const result: Promise<T> = contents.executeJavaScript(`window.hronautVideoRecorder.${method}(...${JSON.stringify(args)})`, method === 'listen')
    void result.catch(() => undefined)
    return await Promise.race([result, ended])
  }
  return {
    ready,
    begin: async (width, height) => { await call('begin', width, height, !app.getGPUFeatureStatus().gpu_compositing.startsWith('enabled')) },
    listen: async () => { await call('listen') },
    take: (since, still, key) => call<EncodedVideoFrame | 'ended' | null>('take', since, still, key),
    picture: (url, key) => call<EncodedVideoFrame>('picture', url, key),
    close: () => end(new Error('Video recorder closed'))
  }
}
