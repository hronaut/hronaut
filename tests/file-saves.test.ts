import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DelayedSave, fileQueue, finishFileSaves } from '../src/main/file-saves.js'
import { SerialQueue } from '../src/main/serial-queue.js'

describe('SerialQueue', () => {
  it('runs one operation at a time, in order, also after one that fails', async () => {
    const queue = new SerialQueue()
    const steps: string[] = []
    const first = queue.run(async () => {
      steps.push('first starts')
      await new Promise((resolve) => setTimeout(resolve, 5))
      steps.push('first ends')
      throw new Error('first failed')
    })
    const second = queue.run(() => { steps.push('second'); return 2 })
    await expect(first).rejects.toThrow('first failed')
    expect(await second).toBe(2)
    expect(steps).toEqual(['first starts', 'first ends', 'second'])
  })

  it('settles only once what was asked for meanwhile has run', async () => {
    const queue = new SerialQueue()
    const steps: string[] = []
    void queue.run(async () => { void queue.run(async () => { steps.push('later') }) })
    await queue.settled()
    expect(steps).toEqual(['later'])
  })
})

describe('DelayedSave', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('saves the changes of the delay together, counted from the first or until they stop', async () => {
    const save = vi.fn(async () => undefined)
    const fromFirst = new DelayedSave({ save, delayMs: 100, onError: vi.fn() })
    fromFirst.request()
    await vi.advanceTimersByTimeAsync(60)
    fromFirst.request()
    await vi.advanceTimersByTimeAsync(40)
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(save).toHaveBeenCalledTimes(1)

    const quiet = new DelayedSave({ save, delayMs: 100, untilQuiet: true, onError: vi.fn() })
    quiet.request()
    await vi.advanceTimersByTimeAsync(60)
    quiet.request()
    await vi.advanceTimersByTimeAsync(60)
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(40)
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('tries a failed save again after longer and longer, and only when asked to', async () => {
    const onError = vi.fn()
    const save = vi.fn(async () => { throw new Error('disk full') })
    const retried = new DelayedSave({ save, delayMs: 100, retryUpToMs: 300, onError })
    retried.request()
    await vi.advanceTimersByTimeAsync(100)
    await vi.advanceTimersByTimeAsync(200)
    await vi.advanceTimersByTimeAsync(300)
    await vi.advanceTimersByTimeAsync(300)
    expect(save).toHaveBeenCalledTimes(4)
    expect(onError).toHaveBeenCalledTimes(4)
    retried.cancel()

    const once = vi.fn(async () => { throw new Error('disk full') })
    const single = new DelayedSave({ save: once, delayMs: 100, onError })
    single.request()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(once).toHaveBeenCalledTimes(1)
    single.cancel()
  })

  it('flushes a change made while a save runs, what a failed save left, and changes after it stopped', async () => {
    let written!: () => void
    const save = vi.fn<() => Promise<void>>(async () => undefined).mockImplementationOnce(() => new Promise((resolve) => { written = resolve }))
    const saves = new DelayedSave({ save, delayMs: 100, onError: vi.fn() })
    saves.request()
    await vi.advanceTimersByTimeAsync(100)
    saves.request()
    const flushed = Promise.all([saves.flush(), saves.flush()])
    expect(save).toHaveBeenCalledTimes(1)
    written()
    await flushed
    expect(save).toHaveBeenCalledTimes(2)

    save.mockRejectedValueOnce(new Error('disk full'))
    saves.stop()
    saves.request()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(save).toHaveBeenCalledTimes(2)
    await expect(saves.flush()).rejects.toThrow('disk full')
    await saves.flush()
    expect(save).toHaveBeenCalledTimes(4)
  })
})

it('finishes every file queue and delayed save of the run', async () => {
  const saved: string[] = []
  void fileQueue().run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
    saved.push('queued')
  })
  new DelayedSave({ save: async () => { saved.push('delayed') }, delayMs: 60_000, onError: vi.fn() }).request()
  expect(await finishFileSaves()).toEqual([])
  expect(saved.sort()).toEqual(['delayed', 'queued'])
})
