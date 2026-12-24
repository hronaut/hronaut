import { describe, expect, it, vi } from 'vitest'
import { useUserAttention } from '../../src/renderer/src/composables/useUserAttention.js'
import type { UserAttentionRequest } from '../../src/shared/types.js'

function request(id: string): UserAttentionRequest {
  return { id, reason: `Request ${id}`, requestedAt: '2026-10-18T09:00:00.000Z' }
}

function harness() {
  let listener: ((next: UserAttentionRequest[]) => void) | undefined
  let answer: (initial: UserAttentionRequest[]) => void = () => undefined
  const unsubscribe = vi.fn()
  const browser = {
    onUserAttentionsChanged: vi.fn((next: (requests: UserAttentionRequest[]) => void) => {
      listener = next
      return unsubscribe
    }),
    getUserAttentions: vi.fn(() => new Promise<UserAttentionRequest[]>((resolve) => { answer = resolve }))
  }
  const attention = useUserAttention(browser)
  return { attention, browser, unsubscribe, emit: (next: UserAttentionRequest[]) => listener?.(next), answer: (initial: UserAttentionRequest[]) => answer(initial) }
}

describe('useUserAttention', () => {
  it('listens before it asks, and fills in the first answer', async () => {
    const h = harness()
    expect(h.browser.onUserAttentionsChanged.mock.invocationCallOrder[0]).toBeLessThan(h.browser.getUserAttentions.mock.invocationCallOrder[0])
    expect(h.attention.requests.value).toEqual([])
    h.answer([request('first')])
    await Promise.resolve()
    expect(h.attention.requests.value.map(({ id }) => id)).toEqual(['first'])
  })

  it('keeps a request that arrived before a late first answer', async () => {
    const h = harness()
    h.emit([request('newer')])
    h.answer([request('stale')])
    await Promise.resolve()
    expect(h.attention.requests.value.map(({ id }) => id)).toEqual(['newer'])
    // An ended request also stands over the late answer.
    const ended = harness()
    ended.emit([])
    ended.answer([request('stale')])
    await Promise.resolve()
    expect(ended.attention.requests.value).toEqual([])
  })

  it('asks nothing in the window of a detached panel, which main refuses', () => {
    window.history.replaceState(null, '', '?hronautPanel=console')
    try {
      expect(harness().browser.getUserAttentions).not.toHaveBeenCalled()
    } finally {
      window.history.replaceState(null, '', window.location.pathname)
    }
  })

  it('stops listening when disposed', () => {
    const h = harness()
    h.attention.dispose()
    expect(h.unsubscribe).toHaveBeenCalledOnce()
  })
})
