import { describe, expect, it } from 'vitest'
import { cascadeVerdicts, type CascadeDeclaration } from '../src/shared/css-cascade.js'

const rule = (value: string, extras: Partial<CascadeDeclaration> = {}): CascadeDeclaration => ({
  property: 'width', indirect: false, value, kind: 'rule', origin: 'regular', important: false, inactive: false, depth: 0, layers: [],
  specificity: [0, 1, 0], ...extras
})
const outcomes = (...declarations: CascadeDeclaration[]): string[] => cascadeVerdicts(declarations, new Set())
  .map(verdict => verdict ? verdict.lostBy ?? verdict.outcome : 'open')

describe('CSS cascade verdicts', () => {
  it.each<[string, CascadeDeclaration[], string[]]>([
    ['order', [rule('1px'), rule('2px')], ['order', 'wins']],
    ['specificity', [rule('1px'), rule('2px', { specificity: [1, 0, 0] })], ['specificity', 'wins']],
    ['importance', [rule('1px', { important: true }), rule('2px')], ['wins', 'importance']],
    ['a later layer', [rule('1px', { layers: ['a'] }), rule('2px', { layers: ['b'] })], ['layer', 'wins']],
    ['no layer over a layer', [rule('1px', { layers: ['a'], specificity: [1, 0, 0] }), rule('2px')], ['layer', 'wins']],
    ['an earlier layer when important', [rule('1px', { layers: ['a'], important: true }), rule('2px', { important: true })], ['wins', 'layer']],
    ['the style attribute', [rule('1px', { kind: 'inline' }), rule('2px', { specificity: [1, 0, 0] })], ['wins', 'inline-style']],
    ['an important rule over the style attribute', [rule('1px', { kind: 'inline' }), rule('2px', { important: true })], ['importance', 'wins']],
    ['the page over the browser', [rule('1px', { origin: 'user-agent', specificity: [1, 0, 0] }), rule('2px')], ['origin', 'wins']],
    ['an important browser rule', [rule('1px', { origin: 'user-agent', important: true }), rule('2px', { important: true })], ['wins', 'origin']],
    ['a rule over an attribute', [rule('1px', { kind: 'attributes' }), rule('2px', { specificity: [0, 0, 0] })], ['origin', 'wins']]
  ])('decides by %s', (_name, declarations, expected) => expect(outcomes(...declarations)).toEqual(expected))

  it('takes only the nearest element of an inherited property and none of an ancestor for others', () => {
    const color = { property: 'color' }
    expect(outcomes(rule('red', color), rule('blue', { ...color, depth: 1, important: true }))).toEqual(['wins', 'nearer-element'])
    expect(outcomes(rule('red', { ...color, inactive: true }), rule('blue', { ...color, depth: 2 }))).toEqual(['inactive', 'wins'])
    expect(outcomes(rule('1px', { depth: 1 }))).toEqual(['not-inherited'])
  })

  it('leaves open what the declarations do not settle', () => {
    expect(outcomes(rule('1px'), rule('revert'))).toEqual(['open', 'open'])
    expect(outcomes(rule('1px'), rule('2px', { indirect: true }))).toEqual(['open', 'open'])
    expect(outcomes(rule('2px', { indirect: true }), rule('1px'))).toEqual(['order', 'wins'])
    expect(outcomes(rule('1px', { layers: [''], important: true }), rule('2px', { layers: [''], important: true }))).toEqual(['open', 'open'])
    expect(cascadeVerdicts([rule('1px')], new Set(['width']))).toEqual([null])
  })
})
