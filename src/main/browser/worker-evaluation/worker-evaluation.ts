import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import { pageScript } from '../../../shared/page-script.js'
import type { DebuggerOperationOptions } from '../debugger-queue.js'
import { RendererExitedError } from '../renderer-exit-guard.js'
import { SERVICE_WORKER_AUTO_ATTACH } from '../service-worker-capture/service-worker-capture.js'
import {
  WORKER_EVALUATION_CAVEATS,
  WORKER_EVALUATION_LIMITS,
  type WorkerEvaluationReport,
  type WorkerListReport,
  type WorkerSummary
} from '../../../shared/worker-evaluation.js'
import { workerResultInPage } from './worker-evaluation.page.js'

interface WorkerTab {
  id: string
  url: string
  observationGeneration: number
  webContents: WebContents
}

/** The calling agent's authority over the tab, checked before each dispatch and before a result is kept. */
export interface WorkerEvaluationAuthority { assertCurrent(): void }

export interface WorkerEvaluationHost<T> {
  isCurrent(tab: T): boolean
  /** Runs in the tab's debugger queue after attaching; rejects while Developer Tools are open. */
  withDebugger<R>(tab: T, operation: () => Promise<R>, options?: DebuggerOperationOptions): Promise<R>
}

/** How long an evaluation waits for its script, and the call's cancellation. */
export interface WorkerEvaluationDeadline {
  timeoutMs: number
  signal?: AbortSignal
}

type StopReason = 'SCRIPT_TIMEOUT' | 'CANCELLED' | 'WORKER_ENDED'

/** An evaluation that stopped waiting for its script: its deadline passed, its call was cancelled or its worker ended. */
export class WorkerEvaluationStoppedError extends Error {
  readonly reason: StopReason
  /** Whether the script reached the worker; false when the evaluation stopped before sending it. */
  readonly sent: boolean

  constructor(reason: StopReason, sent: boolean, timeoutMs: number) {
    super(stopMessage(reason, sent, timeoutMs))
    this.name = 'WorkerEvaluationStoppedError'
    this.reason = reason
    this.sent = sent
  }
}

function stopMessage(reason: StopReason, sent: boolean, timeoutMs: number): string {
  if (!sent) {
    return reason === 'SCRIPT_TIMEOUT' ? `The ${timeoutMs} ms deadline passed before the script was sent; nothing ran.`
      : reason === 'CANCELLED' ? 'The call was cancelled before the script was sent; nothing ran.'
        : 'The page\'s renderer exited before the script was sent; nothing ran.'
  }
  if (reason === 'WORKER_ENDED') return 'The worker ended, the page\'s renderer exited or Hronaut\'s debugger left the page before the script finished, so its effects are unknown.'
  const stopped = reason === 'SCRIPT_TIMEOUT' ? `The script did not finish within ${timeoutMs} ms` : 'The call was cancelled before the script finished'
  return `${stopped}. Hronaut then stops the code still running in the worker, but callbacks it scheduled may still run, so its effects are unknown.`
}

/** The worker a handle stands for. */
interface ListedWorker {
  summary: WorkerSummary
  targetId: string
  url: string
}

/** One listing of a tab's workers: the document it was taken in and the handles it issued. */
interface Listing {
  webContents: WebContents
  origin: string
  mainFrameId: string
  loaderId: string
  observationGeneration: number
  workers: Map<string, ListedWorker>
}

interface AttachedWorker {
  sessionId: string
  targetId: string
  url: string
  title: string
  parentFrameId: string | undefined
}

interface EvaluateResponse {
  result?: { value?: unknown }
  exceptionDetails?: { text?: string; exception?: { description?: string } }
}

const UNKNOWN_HANDLE = 'Unknown worker handle for this tab. Handles last until the tab\'s next listing, so list its workers again; nothing ran.'
const STALE_HANDLE = 'The worker handle expired: the page loaded another document or reloaded, the workspace\'s agent control changed, or Hronaut\'s debugger left the page. List the tab\'s workers again; nothing ran.'
const PAGE_CHANGED = 'The page changed while its workers were being listed; list them again'
/** How long a command in a worker's session may take before Hronaut stops waiting for it. */
const SESSION_COMMAND_MS = 1_000
const ENDED_HANDLE = 'The worker behind this handle ended. List the tab\'s workers again; nothing ran.'
// Control, formatting and line-separator characters, which a page-chosen name could use to break or disguise text.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g

function httpOrigin(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : undefined
  } catch {
    return undefined
  }
}

/** The worker's name as the page gave it, or undefined for an unnamed worker, which Chromium titles with its address. */
function workerName(title: string, url: string): string | undefined {
  const name = title.replace(CONTROL_CHARACTERS, '').trim()
  if (!name || name === url || /^[a-z][a-z\d+.-]*:/i.test(name)) return undefined
  return name.slice(0, WORKER_EVALUATION_LIMITS.maxNameChars)
}

function workerPath(url: string): string {
  return new URL(url).pathname.slice(0, WORKER_EVALUATION_LIMITS.maxPathChars)
}

async function mainFrame(contents: WebContents): Promise<{ id: string; loaderId: string; url: string }> {
  const tree = await contents.debugger.sendCommand('Page.getFrameTree') as { frameTree?: { frame?: { id?: unknown; loaderId?: unknown; url?: unknown } } }
  const frame = tree.frameTree?.frame
  if (typeof frame?.id !== 'string' || typeof frame.loaderId !== 'string' || typeof frame.url !== 'string') throw new Error('Could not read the page\'s top-level document')
  return { id: frame.id, loaderId: frame.loaderId, url: frame.url }
}

/**
 * Sends a command to a worker's session and waits at most until the session
 * ends or a second passes: a command pending when its session detaches never
 * answers, and the tab's debugger queue waits for this call.
 */
async function sessionCommand(contents: WebContents, method: string, sessionId: string, ended: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      contents.debugger.sendCommand(method, {}, sessionId).catch(() => undefined),
      ended,
      new Promise(resolve => { timer = setTimeout(resolve, SESSION_COMMAND_MS) })
    ])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Attaches the tab's debugger session to the page's dedicated workers for one
 * operation and detaches them again after it, also when it fails. Chromium
 * attaches the workers that exist before it answers, and only the page's own:
 * not another tab's, shared or service workers, or workers other workers
 * started. Nothing is paused or enabled in them, so the only event their
 * sessions send is Inspector.workerScriptLoaded, which carries no page state.
 * `ended` settles once a session detaches, the debugger leaves the page or
 * the renderer exits: a command pending in a detached session never answers.
 * Reactions wait until the event's dispatch has returned: turning auto-attach
 * off from inside the dispatch of a detach crashes Electron's main process.
 */
async function withAttachedWorkers<R>(
  contents: WebContents,
  use: (attached: Map<string, AttachedWorker>, ended: (sessionId: string) => Promise<void>) => Promise<R>
): Promise<R> {
  const attached = new Map<string, AttachedWorker>()
  const gone = new Set<string>()
  const endings = new Map<string, () => void>()
  let allGone = false
  const message = (_event: unknown, method: string, params: Record<string, unknown> | undefined, sessionId?: string): void => {
    if (sessionId) return
    if (method === 'Target.attachedToTarget') {
      const info = params?.targetInfo as Record<string, unknown> | undefined
      const session = params?.sessionId
      if (typeof session !== 'string' || info?.type !== 'worker' || typeof info.targetId !== 'string' || typeof info.url !== 'string') return
      attached.set(session, {
        sessionId: session, targetId: info.targetId, url: info.url,
        title: typeof info.title === 'string' ? info.title : '',
        parentFrameId: typeof info.parentFrameId === 'string' ? info.parentFrameId : undefined
      })
    } else if (method === 'Target.detachedFromTarget' && typeof params?.sessionId === 'string') {
      gone.add(params.sessionId)
      const end = endings.get(params.sessionId)
      if (end) setImmediate(end)
    }
  }
  const leave = (): void => {
    allGone = true
    for (const end of endings.values()) setImmediate(end)
  }
  const ended = (sessionId: string): Promise<void> => new Promise(resolve => {
    if (allGone || gone.has(sessionId)) setImmediate(resolve)
    else endings.set(sessionId, resolve)
  })
  contents.debugger.on('message', message)
  contents.debugger.on('detach', leave)
  contents.on('render-process-gone', leave)
  try {
    // The page's service workers stay attached for its network and console capture.
    await contents.debugger.sendCommand('Target.setAutoAttach', {
      autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'worker' }, { type: 'service_worker' }]
    })
    return await use(attached, ended)
  } finally {
    leave()
    if (!contents.isDestroyed()) {
      contents.debugger.removeListener('message', message)
      contents.debugger.removeListener('detach', leave)
      contents.removeListener('render-process-gone', leave)
      // Chromium detaches every dedicated worker session before it answers, in
      // the browser process, so also while the renderer is gone; auto-attach
      // would otherwise outlive it and attach the next renderer's workers. The
      // service workers' capture then attaches them again. A failure leaves it
      // to the next listing or evaluation, which ends it too.
      await new Promise(resolve => setImmediate(resolve))
      if (!contents.isDestroyed() && contents.debugger.isAttached()) {
        await contents.debugger.sendCommand('Target.setAutoAttach', { autoAttach: false, waitForDebuggerOnStart: false, flatten: true }).catch(() => undefined)
        if (!contents.isDestroyed() && contents.debugger.isAttached()) {
          await contents.debugger.sendCommand('Target.setAutoAttach', SERVICE_WORKER_AUTO_ATTACH).catch(() => undefined)
        }
      }
    }
  }
}

/** Wraps the script so the worker returns its value as bounded JSON text, which crosses the protocol whatever its size. */
function workerScript(script: string): string {
  return pageScript(workerResultInPage, script, WORKER_EVALUATION_LIMITS.maxResultChars)
}

/** Reads the wrapper's answer again in the main process, since worker code can replace what the wrapper calls. */
function readResult(value: unknown): Pick<WorkerEvaluationReport, 'resultKind' | 'result' | 'resultPreview' | 'resultChars'> {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const limit = WORKER_EVALUATION_LIMITS.maxResultChars
  if (record.kind === 'undefined') return { resultKind: 'undefined' }
  if ((record.kind !== 'json' && record.kind !== 'truncated') || typeof record.text !== 'string') return { resultKind: 'unserializable' }
  if (record.kind === 'json' && record.text.length <= limit) {
    try {
      return { resultKind: 'json', result: JSON.parse(record.text) }
    } catch {
      return { resultKind: 'unserializable' }
    }
  }
  const total = typeof record.totalChars === 'number' && Number.isSafeInteger(record.totalChars) ? record.totalChars : 0
  return { resultKind: 'truncated', resultPreview: record.text.slice(0, limit), resultChars: Math.max(total, record.text.length) }
}

function stopSignal(deadline: WorkerEvaluationDeadline): AbortSignal {
  const timeout = AbortSignal.timeout(deadline.timeoutMs)
  return deadline.signal ? AbortSignal.any([deadline.signal, timeout]) : timeout
}

function stopReason(stop: AbortSignal): 'SCRIPT_TIMEOUT' | 'CANCELLED' {
  return stop.reason instanceof DOMException && stop.reason.name === 'TimeoutError' ? 'SCRIPT_TIMEOUT' : 'CANCELLED'
}

/** The pending outcome, or the stop error once the stop signal fires first. */
function untilStopped<R>(pending: Promise<R>, stop: AbortSignal, stopped: () => Error | undefined): Promise<R> {
  // An outcome that settles after the stop has nobody waiting for it.
  pending.catch(() => undefined)
  const early = stopped()
  if (early) return Promise.reject(early)
  return new Promise<R>((resolve, reject) => {
    const onStop = (): void => reject(stopped())
    stop.addEventListener('abort', onStop, { once: true })
    pending.then(resolve, reject).finally(() => stop.removeEventListener('abort', onStop))
  })
}

/**
 * Lists a tab's own dedicated workers and evaluates scripts in them. A listing
 * attaches Hronaut's debugger session to the page's workers only for the
 * call, keeps the workers the top-level document created from scripts of its
 * own origin, and issues each an opaque handle bound to the tab, its document,
 * the worker's target and its script address. An evaluation names one handle,
 * attaches again, finds that same worker or refuses, and runs the script in it
 * alone. A new listing, a navigation or reload, a workspace control change,
 * Hronaut's debugger leaving the page, the tab closing or the worker ending
 * retires handles; nothing ever falls back to another worker or the page.
 * Nothing is persisted, and workers are never paused, created or terminated.
 */
export class WorkerEvaluations<T extends WorkerTab> {
  private readonly listings = new Map<T, Listing>()
  private readonly watched = new WeakSet<WebContents>()

  constructor(private readonly host: WorkerEvaluationHost<T>) {}

  forget(tab: T): void {
    this.listings.delete(tab)
  }

  async list(tab: T, authority: WorkerEvaluationAuthority): Promise<WorkerListReport> {
    const contents = tab.webContents
    const origin = httpOrigin(tab.url)
    if (!origin || contents.isDestroyed() || httpOrigin(contents.getURL()) !== origin) throw new Error('Workers can be listed only on an HTTP(S) page')
    authority.assertCurrent()
    const observationGeneration = tab.observationGeneration
    const unchanged = (): void => {
      // A detached debugger, as when Developer Tools opened, would leave handles its detach no longer retires.
      if (!this.host.isCurrent(tab) || tab.webContents !== contents || contents.isDestroyed() || !contents.debugger.isAttached()
        || tab.observationGeneration !== observationGeneration || httpOrigin(tab.url) !== origin) {
        throw new Error(PAGE_CHANGED)
      }
    }
    // A new listing retires the tab's earlier handles, also when it fails.
    this.listings.delete(tab)
    this.watch(contents)
    const omitted = { frameWorkers: 0, otherScripts: 0, overLimit: 0 }
    const listing = await this.host.withDebugger(tab, async (): Promise<Listing> => {
      unchanged()
      const main = await mainFrame(contents)
      if (httpOrigin(main.url) !== origin) throw new Error(PAGE_CHANGED)
      return withAttachedWorkers(contents, async attached => {
        // The main frame keeps its id across documents: the attached workers are this document's only if it stayed.
        if ((await mainFrame(contents)).loaderId !== main.loaderId) throw new Error(PAGE_CHANGED)
        const workers = new Map<string, ListedWorker>()
        for (const worker of attached.values()) {
          if (worker.parentFrameId !== main.id) omitted.frameWorkers++
          else if (httpOrigin(worker.url) !== origin) omitted.otherScripts++
          else if (workers.size >= WORKER_EVALUATION_LIMITS.maxWorkers) omitted.overLimit++
          else {
            const handle = randomUUID()
            const name = workerName(worker.title, worker.url)
            workers.set(handle, { targetId: worker.targetId, url: worker.url, summary: { handle, path: workerPath(worker.url), ...(name ? { name } : {}) } })
          }
        }
        return { webContents: contents, origin, mainFrameId: main.id, loaderId: main.loaderId, observationGeneration, workers }
      })
    })
    unchanged()
    authority.assertCurrent()
    this.listings.set(tab, listing)
    return {
      action: 'list', tabId: tab.id, origin,
      workers: [...listing.workers.values()].map(worker => worker.summary),
      omitted, caveats: [...WORKER_EVALUATION_CAVEATS]
    }
  }

  async evaluate(tab: T, handle: string, script: string, deadline: WorkerEvaluationDeadline, authority: WorkerEvaluationAuthority): Promise<WorkerEvaluationReport> {
    const listing = this.listings.get(tab)
    const worker = listing?.workers.get(handle)
    if (!listing || !worker) throw new Error(UNKNOWN_HANDLE)
    const contents = tab.webContents
    const current = (): void => {
      if (this.listings.get(tab) !== listing || !listing.workers.has(handle)) throw new Error(STALE_HANDLE)
      // Same-document navigations keep the document; another document's loader is checked in the debugger turn.
      if (!this.host.isCurrent(tab) || contents !== listing.webContents || contents.isDestroyed()
        || tab.observationGeneration !== listing.observationGeneration || httpOrigin(tab.url) !== listing.origin) {
        this.listings.delete(tab)
        throw new Error(STALE_HANDLE)
      }
    }
    current()
    authority.assertCurrent()
    const stop = stopSignal(deadline)
    let sent = false
    const stopped = (): WorkerEvaluationStoppedError | undefined => stop.aborted ? new WorkerEvaluationStoppedError(stopReason(stop), sent, deadline.timeoutMs) : undefined
    const unstopped = (): void => {
      const error = stopped()
      if (error) throw error
    }
    unstopped()
    const operation = this.host.withDebugger(tab, async () => {
      unstopped()
      current()
      const main = await mainFrame(contents)
      if (main.id !== listing.mainFrameId || main.loaderId !== listing.loaderId) {
        if (this.listings.get(tab) === listing) this.listings.delete(tab)
        throw new Error(STALE_HANDLE)
      }
      return withAttachedWorkers(contents, async (attached, ended) => {
        const target = [...attached.values()].find(candidate => candidate.targetId === worker.targetId)
        if (!target || target.parentFrameId !== listing.mainFrameId || target.url !== worker.url) {
          listing.workers.delete(handle)
          throw new Error(ENDED_HANDLE)
        }
        unstopped()
        current()
        authority.assertCurrent()
        sent = true
        const sessionEnded = ended(target.sessionId)
        const command = contents.debugger.sendCommand('Runtime.evaluate', {
          expression: workerScript(script), awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: true
        }, target.sessionId) as Promise<EvaluateResponse>
        const workerEnded = sessionEnded.then((): never => { throw new WorkerEvaluationStoppedError('WORKER_ENDED', true, deadline.timeoutMs) })
        let response: EvaluateResponse
        try {
          response = await untilStopped(Promise.race([command, workerEnded]), stop, stopped)
        } catch (error) {
          if (error instanceof WorkerEvaluationStoppedError) {
            // Stops code still running, such as a loop; the worker itself keeps running.
            if (error.reason !== 'WORKER_ENDED') await sessionCommand(contents, 'Runtime.terminateExecution', target.sessionId, sessionEnded)
            throw error
          }
          // The exit guard refused it unsent, as the renderer had already exited.
          if (error instanceof RendererExitedError && !error.sent) {
            sent = false
            throw new WorkerEvaluationStoppedError('WORKER_ENDED', false, deadline.timeoutMs)
          }
          // Anything else ended a script already sent: the renderer exited, or the debugger detached and Electron
          // failed the command, while the script may still run.
          throw new WorkerEvaluationStoppedError('WORKER_ENDED', true, deadline.timeoutMs)
        }
        return readResponse(response)
      })
    }, { waitMs: deadline.timeoutMs })
    // Also stops waiting for the debugger queue; the queued operation then finds the stop and sends nothing.
    const outcome = await untilStopped(operation, stop, stopped)
    authority.assertCurrent()
    return { action: 'evaluate', tabId: tab.id, worker: worker.summary, ...outcome }
  }

  /** Retires the page's handles once Hronaut's debugger leaves it, as when Developer Tools open. */
  private watch(contents: WebContents): void {
    if (this.watched.has(contents)) return
    this.watched.add(contents)
    contents.debugger.on('detach', () => {
      for (const [tab, listing] of this.listings) if (listing.webContents === contents) this.listings.delete(tab)
    })
  }
}

/**
 * The script's outcome. A thrown exception's handle is not released one by
 * one: it belongs to the worker's session, which detaching discards whole.
 */
function readResponse(response: EvaluateResponse): ReturnType<typeof readResult> {
  if (response.exceptionDetails) {
    const detail = response.exceptionDetails.exception?.description ?? response.exceptionDetails.text ?? 'unknown error'
    throw new Error(`The worker script threw: ${detail.slice(0, WORKER_EVALUATION_LIMITS.maxExceptionChars)}`)
  }
  return readResult(response.result?.value)
}
