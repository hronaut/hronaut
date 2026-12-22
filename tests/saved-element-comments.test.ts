import { describe, expect, it } from 'vitest'
import { persistedTab, type PersistedStateTab } from '../src/main/browser/browser-state/persisted-state.js'
import { savedElementComments } from '../src/main/browser/element-comments/saved-element-comments.js'
import type { BrowserElementComment } from '../src/shared/types/element-comments.js'

const comment: BrowserElementComment = {
  id: '018f0b20-1234-4000-8000-000000000001', number: 3, url: 'https://shop.example/cart', resolved: false,
  element: { selector: '#pay', tag: 'button', role: 'button', name: 'Pay now' },
  messages: [{ from: 'person', text: 'Make it green', at: 1_797_000_000_000 }]
}

describe('comments for the agent across a restart', () => {
  it('saves a tab\'s comments with it and reads them back whole', () => {
    const tab: PersistedStateTab = {
      id: 'tab', title: 'Cart', url: comment.url, pinned: false, tabMuted: false, humanInteractionLocked: false, tabAgentPaused: false,
      zoomIsolated: false, elementComments: { comments: [comment] }
    }
    const saved = persistedTab(tab, () => ({ entries: [], index: 0 }))
    expect(savedElementComments(JSON.parse(JSON.stringify(saved.elementComments)))).toEqual([comment])
  })

  it('leaves out a comment it cannot read, and a repeated one, without losing the others', () => {
    expect(savedElementComments([{ ...comment, messages: [] }, comment, { ...comment }, null])).toEqual([comment])
    expect(savedElementComments('no list')).toEqual([])
  })
})
