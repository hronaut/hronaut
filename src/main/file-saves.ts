import { SerialQueue } from './serial-queue.js'

/** Every queue and delayed save of this run, which quitting waits for, so no store has to be named there. */
const fileQueues = new Set<SerialQueue>()
const delayedSaves = new Set<DelayedSave>()

/** The queue a file's changes and saves run through, one after another. Quitting waits for it. */
export function fileQueue(): SerialQueue {
  const queue = new SerialQueue()
  fileQueues.add(queue)
  return queue
}

interface DelayedSaveOptions {
  /** Saves what is there now. */
  save: () => Promise<void>
  /** How long after a change it is saved, so the changes of that time are saved together. */
  delayMs: number
  /** Waits until changes stop coming, rather than that long after the first. */
  untilQuiet?: boolean
  /** Tries a failed save again, each time after twice as long, up to this. Without it the next change does. */
  retryUpToMs?: number
  onError: (error: unknown) => void
}

/** Saves a file a while after it changed. Quitting saves at once what still waits. */
export class DelayedSave {
  private timer: NodeJS.Timeout | undefined
  private unsaved = false
  private failures = 0
  private stopped = false
  /** The save under way, which never rejects here. */
  private saving: Promise<void> = Promise.resolve()

  constructor(private readonly options: DelayedSaveOptions) {
    delayedSaves.add(this)
  }

  /** Something changed: saves it later, or once stopped, on the next flush. */
  request(): void {
    this.unsaved = true
    this.schedule(this.options.delayMs)
  }

  /** Something changed that must not stay in the file: saves it now, also once stopped. */
  requestAtOnce(): void {
    this.unsaved = true
    this.attempt()
  }

  /** Saves now what is not saved yet, also what a failed save left, and waits for a save under way. */
  async flush(): Promise<void> {
    this.clearTimer()
    let saving: Promise<void>
    do {
      saving = this.saving
      await saving
    } while (saving !== this.saving)
    if (this.unsaved) await this.saveNow()
  }

  /** Lets go of what waits to be saved. */
  cancel(): void {
    this.clearTimer()
    this.unsaved = false
  }

  /** Saves nothing by itself any more; flush still saves what changed. */
  stop(): void {
    this.stopped = true
    this.clearTimer()
  }

  /** Whether a change waits that no save has failed to write. */
  get due(): boolean {
    return this.unsaved && this.failures === 0
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return
    if (this.timer) {
      if (!this.options.untilQuiet) return
      this.clearTimer()
    }
    this.timer = setTimeout(() => this.attempt(), delayMs)
    this.timer.unref()
  }

  private attempt(): void {
    this.saveNow().catch(this.options.onError)
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
  }

  private saveNow(): Promise<void> {
    this.clearTimer()
    this.unsaved = false
    const saving = this.options.save().then(() => { this.failures = 0 }, (error: unknown) => {
      this.unsaved = true
      this.failures += 1
      const { delayMs, retryUpToMs } = this.options
      if (retryUpToMs !== undefined) this.schedule(Math.min(delayMs * 2 ** this.failures, retryUpToMs))
      throw error
    })
    this.saving = saving.catch(() => undefined)
    return saving
  }
}

/**
 * Saves every file that has changes and waits for every queue, also for what that changes in other files, such as the
 * icons a removed page lets go of. Answers why the ones that could not be saved failed.
 */
export async function finishFileSaves(): Promise<unknown[]> {
  const failures: unknown[] = []
  do {
    const saved = await Promise.allSettled([...delayedSaves].map((save) => save.flush()))
    for (const result of saved) if (result.status === 'rejected') failures.push(result.reason)
    await Promise.all([...fileQueues].map((queue) => queue.settled()))
    // What a finished save changes in another file is asked for a few steps later.
    await new Promise<void>((resolve) => { setImmediate(resolve) })
  } while ([...delayedSaves].some((save) => save.due))
  return failures
}
