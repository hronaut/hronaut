// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commentMarksInPage } from '../src/main/browser/page-scripts/comment-marks.page.js'

// The marks sit in a closed shadow root, so the test opens it to read them.
const attachShadow = Element.prototype.attachShadow
beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.attachShadow = function open() { return attachShadow.call(this, { mode: 'open' }) }
})
afterEach(async () => {
  await Promise.all([commentMarksInPage([], '#000000', '#ffffff', 250), vi.runAllTimersAsync()])
  Element.prototype.attachShadow = attachShadow
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const badges = () => [...document.querySelector('[data-hronaut-comment-marks]')?.shadowRoot?.querySelectorAll('span') ?? []]
const at = (selector: string, left: number, top: number) => {
  document.querySelector(selector)!.getBoundingClientRect = () => new DOMRect(left, top, 80, 30)
}
const mark = (number: number, selector: string, tag = 'button') => ({ number, selector, tag })
const draw = (marks: ReturnType<typeof mark>[]) => commentMarksInPage(marks, '#6757e8', '#ffffff', 250)

describe('numbers of comments on the page', () => {
  it('stand at their elements, side by side when two comments share one, and follow a move', async () => {
    document.body.innerHTML = '<button id="pay">Pay</button><button id="back">Back</button>'
    at('#pay', 100, 50)
    at('#back', 300, 200)
    await draw([mark(1, '#pay'), mark(2, '#back'), mark(3, '#pay')])
    expect(badges().map(({ textContent, style }) => [textContent, style.left, style.top]))
      .toEqual([['1', '94px', '36px'], ['2', '294px', '186px'], ['3', '118px', '36px']])
    at('#back', 300, 400)
    dispatchEvent(new Event('scroll'))
    expect(badges()[1]!.style.top).toBe('386px')
  })

  it('leave out an element that is gone, is of another kind, or cannot be looked up', async () => {
    document.body.innerHTML = '<div id="pay">Pay</div>'
    at('#pay', 100, 50)
    await draw([mark(1, '#pay'), mark(2, '#gone'), mark(3, '##')])
    expect(badges().map(badge => badge.style.display)).toEqual(['none', 'none', 'none'])
  })

  it('come off the page when there are none', async () => {
    document.body.innerHTML = '<button id="pay">Pay</button>'
    await draw([mark(1, '#pay')])
    await Promise.all([draw([]), vi.runAllTimersAsync()])
    expect(document.querySelector('[data-hronaut-comment-marks]')).toBeNull()
  })
})
