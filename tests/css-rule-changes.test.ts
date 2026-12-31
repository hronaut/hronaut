import { describe, expect, it } from 'vitest'
import { cssRuleChanges } from '../src/shared/css-rule-changes.js'
import { ELEMENT_COMMENT_LIMITS } from '../src/shared/element-comments.js'

const source = 'https://shop.example/a.css'
const sheet = (text: string, startLine = 0) => ({ text, startLine, source })

describe('changed CSS rules', () => {
  it('lists changed, added and turned off declarations with the line of their rule', () => {
    const before = sheet('.a { color: red; top: 0 }\n/* note\n */\n@media (min-width: 1px) {\n  .b { left: 0;\n width: 1px }\n}')
    const after = sheet('.a { color: green; /* top: 0 */ }\n/* note\n */\n@media (min-width: 1px) {\n  .b { left: 0;\n width: 1px; height: 2px !important }\n}')
    expect(cssRuleChanges(before, after)).toEqual([
      { selector: '.a', source, line: 1, property: 'color', before: 'red', after: 'green' },
      { selector: '.a', source, line: 1, property: 'top', before: '0' },
      { selector: '.b', within: ['@media (min-width: 1px)'], source, line: 5, property: 'height', after: '2px !important' }
    ])
  })
  it('counts lines from where a style element starts in its page', () => {
    expect(cssRuleChanges(sheet('\n.a{top:0}', 9), sheet('\n.a{top:1px}', 9))[0]).toMatchObject({ line: 11 })
  })
  it('keeps braces and semicolons inside strings and url() in their value', () => {
    const text = (color: string) => sheet(`.a::before{content:"};{\\"";background:url(data:image/png;base64,{x});color:${color}}`)
    expect(cssRuleChanges(text('red'), text('blue'))).toEqual([{ selector: '.a::before', source, line: 1, property: 'color', before: 'red', after: 'blue' }])
  })
  it('tells apart rules that repeat a selector, and nested ones', () => {
    const text = (last: string) => sheet(`.a{top:0;&:hover{top:1px}}.a{top:${last}}`)
    expect(cssRuleChanges(text('2px'), text('3px'))).toEqual([{ selector: '.a', source, line: 1, property: 'top', before: '2px', after: '3px' }])
    expect(cssRuleChanges(sheet('.a{&:hover{top:1px}}'), sheet('.a{&:hover{top:2px}}'))[0]).toMatchObject({ selector: '&:hover', within: ['.a'] })
  })
  it('takes every rule of a stylesheet that is new, without a line', () => {
    expect(cssRuleChanges(undefined, { text: 'p { --Gap: 1px }', startLine: 0 })).toEqual([{ selector: 'p', property: '--Gap', after: '1px' }])
  })
  it('bounds long values and says nothing of an unchanged or only reformatted text', () => {
    expect(cssRuleChanges(sheet('.a{top:0}'), sheet('.a {\n top: 0;\n}'))).toEqual([])
    const [change] = cssRuleChanges(sheet('.a{width:1px}'), sheet(`.a{width:${'x'.repeat(5_000)}}`))
    expect(change!.after).toHaveLength(ELEMENT_COMMENT_LIMITS.styleTextChars)
  })
})
