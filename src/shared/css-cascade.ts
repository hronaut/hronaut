import type { BrowserCssCandidateOutcome, BrowserCssLossReason } from './types/element-inspection.js'

/**
 * One declaration of a property as the CSS cascade weighs it. Declarations are given for the element first and then for
 * each ancestor, and within one element in the order Chromium matched them: a later one wins over an earlier one of the
 * same origin, layer and importance.
 */
export interface CascadeDeclaration {
  /** The requested property it sets, or may set through a logical property or `all`. */
  property: string
  /** It may set the property, but which side or value depends on more than the declaration, as `margin-inline` does. */
  indirect: boolean
  value: string
  kind: 'rule' | 'inline' | 'attributes'
  origin: string
  important: boolean
  /** Turned off, or not valid CSS, so it takes no part. */
  inactive: boolean
  depth: number
  /** The names of the layers the rule is in, as Chromium lists them; empty for a rule in none. An anonymous one is ''. */
  layers: string[]
  specificity?: readonly [number, number, number]
}

export interface CascadeVerdict { outcome: BrowserCssCandidateOutcome; lostBy?: BrowserCssLossReason }

const INHERITED = new Set(['visibility', 'font-size', 'font-weight', 'line-height', 'color', 'text-align', 'letter-spacing', 'cursor', 'pointer-events'])
const DEFERS = /^(?:inherit|unset|revert|revert-layer|revert-rule)\b/i

/** Origins from weakest to strongest for a normal declaration; an important one turns the order around. */
const originRank = ({ origin, kind }: CascadeDeclaration): number =>
  kind === 'rule' && origin === 'user-agent' ? 0 : kind === 'rule' && origin === 'injected' ? 1 : 2

/** Layers are ordered within one origin, and the browser's own rules, listed first, are in none. */
const layerKey = (declaration: CascadeDeclaration): string => originRank(declaration) + JSON.stringify(declaration.layers)

/** The step of the cascade that puts one declaration over the other, and which of the two is the stronger there. */
function decide(a: CascadeDeclaration, aIndex: number, b: CascadeDeclaration, bIndex: number, layerOrder: Map<string, number>): {
  aWins: boolean; by: BrowserCssLossReason
} {
  if (a.important !== b.important) return { aWins: a.important, by: 'importance' }
  const flip = a.important ? -1 : 1
  const origin = originRank(a) - originRank(b)
  if (origin) return { aWins: origin * flip > 0, by: 'origin' }
  // The style attribute wins over rules of the same importance, whatever layer they are in.
  if ((a.kind === 'inline') !== (b.kind === 'inline')) return { aWins: a.kind === 'inline', by: 'inline-style' }
  // Presentation attributes, such as width on an image, are weaker than every author rule.
  if ((a.kind === 'attributes') !== (b.kind === 'attributes')) return { aWins: b.kind === 'attributes', by: 'origin' }
  const layer = layerOrder.get(layerKey(a))! - layerOrder.get(layerKey(b))!
  if (layer) return { aWins: layer * flip > 0, by: 'layer' }
  const [stronger, weaker] = aIndex > bIndex ? [a, b] : [b, a]
  const differs = stronger.specificity?.findIndex((part, index) => part !== weaker.specificity?.[index]) ?? -1
  const by = differs >= 0 && stronger.specificity![differs]! > (weaker.specificity?.[differs] ?? 0) ? 'specificity' : 'order'
  return { aWins: aIndex > bIndex, by }
}

/**
 * Which declaration of each property wins and why the others lose. Null for a declaration of a property whose winner the
 * given facts do not settle: a logical property, `all` or a deferring value such as `revert` comes out on top, important
 * rules compete across anonymous layers, whose order they do not tell, or `unsettled` names the property.
 */
export function cascadeVerdicts(declarations: readonly CascadeDeclaration[], unsettled: ReadonlySet<string>): Array<CascadeVerdict | null> {
  const verdicts: Array<CascadeVerdict | null> = declarations.map(() => null)
  for (const property of new Set(declarations.map(declaration => declaration.property))) {
    const entries = declarations.map((declaration, index) => ({ declaration, index })).filter(({ declaration }) => declaration.property === property)
    for (const { index } of entries.filter(({ declaration }) => declaration.inactive)) verdicts[index] = { outcome: 'inactive' }
    if (unsettled.has(property)) continue
    const active = entries.filter(({ declaration }) => !declaration.inactive)
    const settled = new Map<number, CascadeVerdict>()
    let top: { declaration: CascadeDeclaration; index: number } | undefined
    let clear = true
    for (const depth of [...new Set(active.map(({ declaration }) => declaration.depth))].sort((a, b) => a - b)) {
      const level = active.filter(({ declaration }) => declaration.depth === depth)
      if (depth > 0 && !INHERITED.has(property)) {
        for (const { index } of level) settled.set(index, { outcome: 'not-inherited' })
        continue
      }
      if (top) {
        for (const { index } of level) settled.set(index, { outcome: 'overridden', lostBy: 'nearer-element' })
        continue
      }
      // Chromium lists the rules of an earlier layer first, and those in no layer last.
      const layerOrder = new Map<string, number>()
      for (const { declaration } of level) {
        const key = layerKey(declaration)
        if (declaration.kind === 'rule' && !layerOrder.has(key)) layerOrder.set(key, layerOrder.size)
      }
      const winner = level.reduce((best, entry) =>
        decide(entry.declaration, entry.index, best.declaration, best.index, layerOrder).aWins ? entry : best)
      const anonymous = level.filter(({ declaration }) => declaration.important && declaration.layers.includes(''))
      if (winner.declaration.indirect || DEFERS.test(winner.declaration.value.trim()) || winner.declaration.important && anonymous.length > 1) {
        clear = false
        break
      }
      top = winner
      for (const entry of level) {
        settled.set(entry.index, entry === winner ? { outcome: 'wins' }
          : { outcome: 'overridden', lostBy: decide(winner.declaration, winner.index, entry.declaration, entry.index, layerOrder).by })
      }
    }
    if (clear) for (const [index, verdict] of settled) verdicts[index] = verdict
  }
  return verdicts
}
