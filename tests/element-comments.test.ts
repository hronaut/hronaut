import { beforeEach, describe, expect, it, vi } from 'vitest'
import { commentWaitsForAgent, ELEMENT_COMMENT_LIMITS } from '../src/shared/element-comments.js'
import type { BrowserElementInspection } from '../src/shared/types.js'

const selectElement = vi.fn<() => Promise<Partial<BrowserElementInspection> | null>>()
vi.mock('../src/main/browser/element-picker/element-picker.js', () => ({ selectElement: () => selectElement() }))
vi.mock('../src/main/browser/browser-state/browser-state.js', () => ({ publishChange: vi.fn() }))

const { addElementComment, answerElementComment, commentOnRequest, dropCommentTarget, pickCommentTarget, removeElementComment, replyToAgent } =
  await import('../src/main/browser/element-comments/element-comments.js')
const { elementCommentsState } = await import('../src/main/browser/element-comments/element-comments-state.js')

const picked = {
  url: 'https://shop.example/cart', selector: '#pay', tag: 'button', text: 'Pay now',
  accessibility: { role: 'button', name: '', focusable: true, disabled: false }
}

function fixture() {
  const tab = { id: 'tab', documentGeneration: 1, url: 'https://shop.example/cart?step=2' } as Parameters<typeof elementCommentsState>[0]
  const browser = { activeTabId: 'tab', tabs: new Map([['tab', tab]]) } as unknown as Parameters<typeof addElementComment>[0]
  const comments = () => elementCommentsState(tab)?.comments ?? []
  const comment = async (text: string) => {
    await pickCommentTarget(browser)
    addElementComment(browser, text)
    return comments().at(-1)!
  }
  return { tab, browser, comments, comment }
}

describe('comments for the agent on page elements', () => {
  beforeEach(() => selectElement.mockReset().mockResolvedValue(picked))

  it('keeps the picked element until the person writes, then lists the comment with it', async () => {
    const { tab, browser } = fixture()
    expect(elementCommentsState(tab)).toBeUndefined()
    expect(await pickCommentTarget(browser)).toEqual({ canceled: false })
    const element = { selector: '#pay', tag: 'button', role: 'button', name: 'Pay now' }
    expect(elementCommentsState(tab)).toEqual({ target: { element }, comments: [] })
    addElementComment(browser, '  Make it green \n')
    expect(elementCommentsState(tab)).toEqual({ comments: [{
      id: expect.any(String), number: 1, url: picked.url, element, resolved: false, messages: [{ from: 'person', text: 'Make it green', at: expect.any(Number) }]
    }] })
  })

  it('refuses a comment on an element of a page that is gone, and keeps earlier comments', async () => {
    const { tab, browser, comments, comment } = fixture()
    await comment('First')
    await pickCommentTarget(browser)
    tab.documentGeneration = 2
    tab.url = 'https://shop.example/done'
    expect(elementCommentsState(tab)?.target).toBeUndefined()
    expect(() => addElementComment(browser, 'Second')).toThrow(/Pick the element again/)
    expect(comments()).toHaveLength(1)
  })

  it('keeps the picked element while its page reloads, as an agent\'s edit of the site makes it', async () => {
    const { tab, browser, comments } = fixture()
    await pickCommentTarget(browser)
    tab.documentGeneration = 2
    tab.url = 'https://shop.example/cart?step=2#top'
    expect(elementCommentsState(tab)?.target).toBeDefined()
    addElementComment(browser, 'Bigger')
    expect(comments()).toHaveLength(1)
  })

  it('takes a pick that ended after its page was replaced as canceled', async () => {
    const { tab, browser } = fixture()
    selectElement.mockImplementation(async () => { tab.documentGeneration = 2; return picked })
    expect(await pickCommentTarget(browser)).toEqual({ canceled: true })
    selectElement.mockResolvedValue(null)
    expect(await pickCommentTarget(browser)).toEqual({ canceled: true })
    expect(elementCommentsState(tab)).toBeUndefined()
  })

  it('waits for the agent until it answers or resolves, and again once the person writes back', async () => {
    const { browser, comments, comment } = fixture()
    const { id } = await comment('Bigger')
    expect(commentWaitsForAgent(comments()[0]!)).toBe(true)
    answerElementComment(browser, 'tab', id, { text: 'How much?', resolve: false })
    expect(commentWaitsForAgent(comments()[0]!)).toBe(false)
    replyToAgent(browser, id, 'Twice')
    expect(commentWaitsForAgent(comments()[0]!)).toBe(true)
    expect(answerElementComment(browser, 'tab', id, { resolve: true })).toMatchObject({ resolved: true })
    expect(commentWaitsForAgent(comments()[0]!)).toBe(false)
    replyToAgent(browser, id, 'Not quite')
    expect(comments()[0]).toMatchObject({ resolved: false })
    expect(commentWaitsForAgent(comments()[0]!)).toBe(true)
  })

  it('bounds texts, threads and the comments of a tab, dropping resolved ones first', async () => {
    const { browser, comments, comment } = fixture()
    const first = await comment('First')
    expect(() => replyToAgent(browser, first.id, 'x'.repeat(ELEMENT_COMMENT_LIMITS.textChars + 1))).toThrow(TypeError)
    expect(() => replyToAgent(browser, first.id, '  ')).toThrow(TypeError)
    for (let index = 0; index < ELEMENT_COMMENT_LIMITS.messages + 5; index += 1) replyToAgent(browser, first.id, `Reply ${index}`)
    expect(comments()[0]!.messages).toHaveLength(ELEMENT_COMMENT_LIMITS.messages)
    expect(comments()[0]!.messages[0]!.text).toBe('First')
    while (comments().length < ELEMENT_COMMENT_LIMITS.commentsPerTab) await comment('More')
    await expect(comment('Too many')).rejects.toThrow(/open comments/)
    answerElementComment(browser, 'tab', first.id, { resolve: true })
    await comment('Now it fits')
    expect(comments()).toHaveLength(ELEMENT_COMMENT_LIMITS.commentsPerTab)
    expect(comments().some(({ id }) => id === first.id)).toBe(false)
  })

  it('comments on a recorded request, with its address redacted, and refuses one the tab no longer has', () => {
    const { tab, browser, comments } = fixture()
    const request = {
      id: 'r1', captureSequence: 1, observationGeneration: 1, url: 'https://user:secret@shop.example/api?token=private&page=2', method: 'POST',
      resourceType: 'fetch', startedAt: '2026-12-31T10:00:00.000Z', status: 500, detailsAvailable: true
    }
    Object.assign(tab, { observationGeneration: 1, networkRequests: [request] })
    commentOnRequest(browser, 'r1')
    addElementComment(browser, 'Why does it fail?')
    expect(comments()[0]).toMatchObject({ request: { id: 'r1', method: 'POST', status: 500, resourceType: 'fetch' }, messages: [{ text: 'Why does it fail?' }] })
    expect(comments()[0]!.request!.url).toContain('page=2')
    expect(JSON.stringify(comments())).not.toMatch(/secret|private/)
    expect(comments()[0]).not.toHaveProperty('element')
    expect(() => commentOnRequest(browser, 'gone')).toThrow(/no longer has this request/)
  })

  it('drops a picked element and deletes a comment, which the agent then cannot answer', async () => {
    const { tab, browser, comment } = fixture()
    const { id } = await comment('Gone soon')
    await pickCommentTarget(browser)
    dropCommentTarget(browser)
    expect(elementCommentsState(tab)?.target).toBeUndefined()
    removeElementComment(browser, id)
    expect(elementCommentsState(tab)).toBeUndefined()
    expect(() => answerElementComment(browser, 'tab', id, { resolve: true })).toThrow(/no such comment/)
  })
})
