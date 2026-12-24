import { describe, expect, it } from 'vitest'
import { fullPagePart, MAX_MODEL_IMAGE_EDGE } from '../src/shared/screenshot.js'

describe('parts of a tall full-page screenshot', () => {
  it('keeps a page that fits one image whole', () => {
    expect(fullPagePart({ y: 0, height: 4_000 }, MAX_MODEL_IMAGE_EDGE)).toBeUndefined()
    expect(() => fullPagePart({ y: 0, height: 4_000 }, MAX_MODEL_IMAGE_EDGE, 2)).toThrow('The page has 1 part')
  })

  it('covers the page from top to bottom without gaps, the last part shorter', () => {
    const bounds = { y: 10, height: 10_000 }
    const parts = [1, 2, 3].map(part => fullPagePart(bounds, 20_000, part)!)
    expect(parts.map(({ y, height }) => [y, height])).toEqual([[10, 4_000], [4_010, 4_000], [8_010, 2_000]])
    expect(parts.every(({ parts: count }) => count === 3)).toBe(true)
    expect(() => fullPagePart(bounds, 20_000, 4)).toThrow('from 1 to 3')
  })
})
