import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOCUMENT_READY_GRACE_MS, watchDocumentReady } from '../src/main/browser/page-waits/document-ready.js'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function watch() {
  const page = new EventEmitter()
  const { ready, stop } = watchDocumentReady(page as never)
  const settled = vi.fn()
  void ready.then(settled)
  const go = (sameDocument = false): void => { page.emit('did-start-navigation', {}, 'https://a.example/', sameDocument, true) }
  return { page, settled, stop, go }
}

describe('a page whose document is ready', () => {
  it('counts as open a moment after its document is ready, whatever still loads', async () => {
    const { page, settled, stop, go } = watch()
    // The page left behind can become ready late.
    page.emit('dom-ready')
    await vi.advanceTimersByTimeAsync(DOCUMENT_READY_GRACE_MS * 2)
    expect(settled).not.toHaveBeenCalled()
    go()
    page.emit('did-navigate')
    page.emit('dom-ready')
    go(true)
    await vi.advanceTimersByTimeAsync(DOCUMENT_READY_GRACE_MS - 1)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toHaveBeenCalledOnce()
    stop()
    expect(page.eventNames()).toEqual([])
  })

  it('waits for the page it moves on to, and not for a navigation that ends without one', async () => {
    const { page, settled, go } = watch()
    go()
    page.emit('did-navigate')
    page.emit('dom-ready')
    go()
    await vi.advanceTimersByTimeAsync(DOCUMENT_READY_GRACE_MS * 3)
    expect(settled).not.toHaveBeenCalled()
    page.emit('did-navigate')
    page.emit('dom-ready')
    go()
    page.emit('did-fail-provisional-load', {}, -3, 'ERR_ABORTED', 'https://a.example/file.zip', true)
    await vi.advanceTimersByTimeAsync(DOCUMENT_READY_GRACE_MS)
    expect(settled).toHaveBeenCalledOnce()
  })
})
