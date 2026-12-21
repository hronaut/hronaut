import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COMMAND_PROGRESS_MS, paceCommandProgress } from '../src/main/mcp-runtime/command-progress.js'

describe('agent command progress for the shell', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('goes out at once after a quiet moment, then together, ending with the last count', () => {
    let count = 0
    const sent: number[] = []
    const changed = paceCommandProgress(() => sent.push(count))
    count = 1
    changed()
    expect(sent).toEqual([1])
    for (let call = 0; call < 20; call += 1) {
      count = 0
      changed()
      count = 1
      changed()
    }
    count = 0
    changed()
    expect(sent).toEqual([1])
    vi.advanceTimersByTime(COMMAND_PROGRESS_MS)
    expect(sent).toEqual([1, 0])
    vi.advanceTimersByTime(COMMAND_PROGRESS_MS * 5)
    expect(sent).toEqual([1, 0])
    count = 1
    changed()
    expect(sent).toEqual([1, 0, 1])
  })

  it('keeps reporting after a report failed', () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const publish = vi.fn()
    const changed = paceCommandProgress(publish)
    changed()
    publish.mockImplementationOnce(() => { throw new Error('window closed') })
    changed()
    vi.advanceTimersByTime(COMMAND_PROGRESS_MS)
    changed()
    vi.advanceTimersByTime(COMMAND_PROGRESS_MS)
    expect(publish).toHaveBeenCalledTimes(3)
    expect(report).toHaveBeenCalledOnce()
    report.mockRestore()
  })
})
