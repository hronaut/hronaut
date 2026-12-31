import { redactDiagnosticText } from './debug-report.js'
import { type CascadeDeclaration, cascadeVerdicts } from './css-cascade.js'
import type { BrowserCssProvenance } from './types.js'

export const CSS_INSPECTION_PROPERTIES = [
  'display', 'visibility', 'opacity', 'position', 'z-index', 'width', 'height',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'font-size', 'font-weight', 'line-height', 'color', 'background-color',
  'top', 'right', 'bottom', 'left', 'min-width', 'max-width', 'min-height', 'max-height', 'overflow-x', 'overflow-y',
  'flex-direction', 'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items', 'row-gap', 'column-gap',
  'text-align', 'letter-spacing', 'pointer-events', 'cursor', 'transform', 'box-shadow',
  'border-top-width', 'border-top-style', 'border-top-color', 'border-top-left-radius'
] as const
export type CssInspectionProperty = typeof CSS_INSPECTION_PROPERTIES[number]
export const CSS_PROVENANCE_LIMITS = { properties: 8, candidates: 80, scannedRules: 1_000, ancestors: 10, headers: 200, outputBytes: 32_768 } as const

export function normalizeCssProperties(value: unknown): CssInspectionProperty[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length < 1 || value.length > CSS_PROVENANCE_LIMITS.properties
    || value.some(property => !CSS_INSPECTION_PROPERTIES.includes(property as CssInspectionProperty))) {
    throw new TypeError('cssProperties must contain 1 to 8 supported layout or typography property names')
  }
  return [...new Set(value)] as CssInspectionProperty[]
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const text = (value: unknown, limit = 300): string => typeof value === 'string' ? redactDiagnosticText(value.slice(0, limit * 2)).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, limit) : ''
const coordinate = (value: unknown): number | undefined => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 10_000_000 ? Number(value) : undefined

function cssSourceUrl(value: unknown): { url?: string; truncated?: boolean } {
  try {
    if (typeof value !== 'string') return {}
    if (value.length > 8_192) return { truncated: true }
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) return {}
    url.username = ''; url.password = ''; url.search = ''; url.hash = ''
    if (url.href.length > 2_048) return { truncated: true }
    return { url: text(url.href, 2_048) }
  } catch { return {} }
}

function cssValue(value: unknown, condition = false): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  const clean = value.replace(/\/\*[\s\S]*?\*\//g, '').trim()
  if (!clean || (condition ? /[^\w\s#(),.%+*/!:\-]/ : /[^\w\s#(),.%+*/!\-]/).test(clean)
    || /(?:url|attr|var|env|image|paint|element)\s*\(|(?:https?|data|javascript):/i.test(clean)) return null
  return text(clean)
}

/** The most custom properties one declaration's var() references are resolved for. */
const MAX_VALUE_VARIABLES = 8
type CssVariables = NonNullable<BrowserCssProvenance['candidates'][number]['variables']>

/**
 * A declaration that uses var(), with what each named custom property computes to on the element: null when that value
 * is one this report omits, and undefined when the element has no such property, so the fallback or nothing applies.
 */
function cssVariableValue(value: unknown, customProperties: Map<string, unknown> | undefined): { value: string; variables: CssVariables } | null {
  if (!customProperties || typeof value !== 'string') return null
  const authored = value.replace(/\/\*[\s\S]*?\*\//g, '').trim()
  const names = [...authored.matchAll(/\bvar\(\s*(--[\w-]+)\s*(?=[,)])/gi)].map(match => match[1]!)
  // Every var() must name a plain property, and what is left without them must be a value this report gives anyway.
  if (!names.length || names.length !== [...authored.matchAll(/var\s*\(/gi)].length) return null
  if (cssValue(authored.replace(/\bvar\(/gi, '(')) === null) return null
  const unique = [...new Set(names)]
  if (unique.length > MAX_VALUE_VARIABLES) return null
  return {
    value: text(authored),
    variables: unique.map(name => customProperties.has(name)
      ? { name: text(name, 100), value: cssValue(customProperties.get(name)) }
      : { name: text(name, 100), value: null, undefined: true })
  }
}

export interface CssSourceHeader { url?: string; startLine?: number; startColumn?: number; truncated?: boolean }
export function cssSourceHeader(value: unknown): CssSourceHeader {
  const header = record(value)
  const { url, truncated } = cssSourceUrl(header.sourceURL)
  return { url, ...(truncated ? { truncated: true } : {}), startLine: coordinate(header.startLine), startColumn: coordinate(header.startColumn) }
}

const caveats = [
  'outcome says what the cascade makes of each declaration and lostBy why it lost. It is unresolved when a logical property, all, a value such as '
    + 'revert, a CSS animation or a cut report leaves the winner open. Running transitions and script animations are not seen: compare computed.',
  'Top-level document only; selectors do not pierce frames or shadow roots. Ancestor declarations may not inherit for the requested property.',
  'Locations refer to generated stylesheet text, use one-based lines/columns, and are omitted when the stylesheet origin is unknown, unsupported, or too long. No source maps or stylesheet bodies are retrieved.',
  'Only requested properties are included. A value that uses var() lists each custom property as it computes on the inspected element, which can differ from the ancestor an inherited declaration belongs to. URL-bearing, quoted, attribute-dependent, invalid and overly long values are omitted. Selectors and permitted CSS are page-authored data and may still contain private information.'
]

export function unavailableCssProvenance(properties: CssInspectionProperty[], reason: string): BrowserCssProvenance {
  return { status: 'unavailable', reason, properties, computed: [], candidates: [], truncated: false, caveats }
}

const SHORTHANDS_OF: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/^(?:top|right|bottom|left)$/u, /^inset$/u], [/^(?:font-|line-height$)/u, /^font$/u], [/^overflow-/u, /^overflow$/u],
  [/^flex-(?:grow|shrink|basis)$/u, /^flex$/u], [/^flex-direction$/u, /^flex-flow$/u], [/^(?:row|column)-gap$/u, /^gap$/u],
  [/^justify-content$/u, /^place-content$/u], [/^align-items$/u, /^place-items$/u], [/^margin-/u, /^margin$/u], [/^padding-/u, /^padding$/u],
  [/^background-color$/u, /^background$/u], [/^border-top-left-radius$/u, /^border-radius$/u],
  [/^border-top-(?:width|style|color)$/u, /^border(?:-top|-width|-style|-color)?$/u]
]

/**
 * Whether a declaration Chromium lists without a position repeats an authored one of the same property, which it may
 * write differently, as `.5` and `0.5`. One that a later shorthand of the same rule sets is a declaration of its own.
 */
function mirrorsAuthored(mirror: Record<string, unknown>, authored: Record<string, unknown>[]): boolean {
  const name = String(mirror.name)
  const sets = (property: Record<string, unknown>): boolean => property.name === name
  const important = authored.map(property => sets(property) && property.important === true).lastIndexOf(true)
  const own = important >= 0 ? important : authored.map(sets).lastIndexOf(true)
  if (own < 0) return false
  // A shorthand sets the property instead when it is important and the property is not, or comes later and is no weaker.
  return !authored.some((property, index) => (important < 0 && property.important === true || index > own && (important < 0 || property.important === true))
    && (property.name === 'all' || SHORTHANDS_OF.some(([longhand, shorthand]) => longhand.test(name) && shorthand.test(String(property.name)))))
}

/** The highest specificity among the selectors of the rule that match, which is the one the cascade counts. */
function ruleSpecificity(rule: Record<string, unknown>, matching: unknown): [number, number, number] | undefined {
  const selectors = array(record(rule.selectorList).selectors)
  return array(matching).map(index => record(record(selectors[Number(index)]).specificity))
    .filter(({ a, b, c }) => [a, b, c].every(Number.isInteger))
    .map(({ a, b, c }): [number, number, number] => [a as number, b as number, c as number])
    .sort((one, other) => other[0] - one[0] || other[1] - one[1] || other[2] - one[2])[0]
}

/** The requested properties a logical property or `all` may set, though the declaration does not name them. */
function indirectlySetProperties(name: unknown, requested: readonly CssInspectionProperty[]): CssInspectionProperty[] {
  if (name === 'all') return [...requested]
  const logical = typeof name === 'string'
    ? /^(margin|padding|inset|border)-(?:block|inline|start|end)|^(min-|max-|)(?:block|inline)-size$|^overflow-(?:block|inline)$/u.exec(name) : null
  if (!logical) return []
  if (logical[1] === 'inset') return requested.filter(property => /^(?:top|right|bottom|left)$/u.test(property))
  if (logical[1]) return requested.filter(property => property.startsWith(`${logical[1]}-`))
  if (logical[2] === undefined) return requested.filter(property => property.startsWith('overflow-'))
  return requested.filter(property => property === `${logical[2]}width` || property === `${logical[2]}height`)
}

/** The properties the keyframes of the element's CSS animations set, which win over normal declarations while they run. */
function animatedProperties(matched: Record<string, unknown>, computed: Record<string, unknown>[]): Set<string> {
  const names = String(computed.find(item => item.name === 'animation-name')?.value ?? 'none')
  const animated = new Set<string>()
  if (names === 'none') return animated
  for (const keyframes of array(matched.cssKeyframesRules).map(record)) {
    for (const frame of array(keyframes.keyframes).map(record)) {
      for (const property of array(record(frame.style).cssProperties).map(record)) animated.add(String(property.name))
    }
  }
  return animated
}

export function normalizeCssProvenance(input: {
  properties: CssInspectionProperty[]
  matched: unknown
  computed: unknown
  headers: Map<string, CssSourceHeader>
  headersTruncated?: boolean
}): BrowserCssProvenance {
  const requested = new Set(input.properties)
  const computedStyle = array(record(input.computed).computedStyle).map(record)
  const customProperties = computedStyle.length
    ? new Map(computedStyle.filter(item => typeof item.name === 'string' && item.name.startsWith('--')).map(item => [item.name as string, item.value]))
    : undefined
  const result: BrowserCssProvenance = {
    status: 'candidates', properties: input.properties,
    computed: input.properties.map(property => ({ property, value: cssValue(computedStyle.find(item => item.name === property)?.value) })),
    candidates: [], truncated: input.headersTruncated === true || [...input.headers.values()].some(header => header.truncated === true), caveats
  }
  let scanned = 0
  let full = false
  let cut = input.headersTruncated === true
  const declared: CascadeDeclaration[] = []
  const reported = new Map<number, BrowserCssProvenance['candidates'][number]>()
  const addStyle = (styleValue: unknown, ruleValue: unknown, kind: 'rule' | 'inline' | 'attributes', inheritanceDepth: number, matchingSelectors?: unknown): void => {
    if (++scanned > CSS_PROVENANCE_LIMITS.scannedRules) { result.truncated = cut = true; return }
    const style = record(styleValue), rule = record(ruleValue)
    const weight = {
      kind, origin: text(rule.origin, 40), depth: inheritanceDepth,
      layers: array(rule.layers).map(layer => String(record(layer).text ?? '')).flatMap(name => name.split('.')),
      specificity: ruleSpecificity(rule, matchingSelectors)
    }
    const header = input.headers.get(String(style.styleSheetId ?? rule.styleSheetId ?? ''))
    const selectors = array(record(rule.selectorList).selectors)
    const indices = array(matchingSelectors)
    const selected = indices.slice(0, 20).filter(index => Number.isInteger(index) && Number(index) >= 0 && Number(index) < selectors.length)
      .map(index => text(record(selectors[Number(index)]).text, 501)).filter(Boolean).join(', ')
    if (indices.length > 20 || selected.length > 500) result.truncated = true
    const selector = kind === 'rule' ? selected.slice(0, 500) : undefined
    const conditions: BrowserCssProvenance['candidates'][number]['conditions'] = []
    for (const type of ['media', 'supports', 'layers', 'containerQueries', 'scopes'] as const) {
      const contexts = array(rule[type])
      if (contexts.length > 4) result.truncated = true
      for (const context of contexts.slice(0, 4)) conditions.push({ type, text: cssValue(record(context).text, true) })
    }
    const seen = new Set<string>()
    const declarations = array(style.cssProperties)
    const signature = (property: Record<string, unknown>): string => JSON.stringify([
      property.name, typeof property.value === 'string' ? property.value.slice(0, 301) : '',
      property.important === true, property.disabled === true
    ])
    const authored = new Set(declarations.slice(0, 1_000).map(record)
      .filter(property => requested.has(property.name as CssInspectionProperty) && property.range).map(signature))
    const authoredInOrder = declarations.slice(0, 1_000).map(record)
      .filter(property => property.range && property.disabled !== true && property.parsedOk !== false)
    if (declarations.length > 1_000) result.truncated = cut = true
    for (const item of declarations.slice(0, 1_000)) {
      const property = record(item)
      const weigh = (name: string, indirect: boolean): void => {
        declared.push({
          ...weight, property: name, indirect, value: typeof property.value === 'string' ? property.value.slice(0, 40) : '',
          important: property.important === true, inactive: property.disabled === true || property.parsedOk === false
        })
      }
      for (const name of indirectlySetProperties(property.name, input.properties)) weigh(name, true)
      if (!requested.has(property.name as CssInspectionProperty)) continue
      const key = signature(property)
      // CDP repeats parsed declarations as generated longhands. Keep authored
      // positions, but do not duplicate their locationless mirrors.
      if (!property.range && (authored.has(key) || seen.has(key) || mirrorsAuthored(property, authoredInOrder))) continue
      seen.add(key)
      weigh(property.name as string, false)
      if (result.candidates.length >= CSS_PROVENANCE_LIMITS.candidates || full) { result.truncated = true; continue }
      const range = record(property.range ?? style.range)
      const line = coordinate(range.startLine), column = coordinate(range.startColumn)
      const resolved = property.parsedOk === false ? null : cssVariableValue(property.value, customProperties)
      const value = property.parsedOk === false ? null : resolved?.value ?? cssValue(property.value)
      const candidate: BrowserCssProvenance['candidates'][number] = {
        property: property.name as CssInspectionProperty, value,
        ...(value === null ? { valueOmitted: true } : {}),
        ...(resolved ? { variables: resolved.variables } : {}),
        kind, inheritanceDepth, important: property.important === true,
        disabled: property.disabled === true,
        // Weighed once every declaration is known; until then as long as the longest outcome, for the size limit.
        outcome: 'overridden', lostBy: 'nearer-element',
        ...(selector ? { selector } : {}),
        origin: text(rule.origin, 40) || (kind === 'rule' ? 'unknown' : kind),
        conditions,
        ...(header?.url ? { source: {
          url: header.url,
          ...(line !== undefined && column !== undefined && header.startLine !== undefined && header.startColumn !== undefined ? {
            line: header.startLine + line + 1,
            column: (line === 0 ? header.startColumn : 0) + column + 1,
            precision: property.range ? 'declaration' as const : 'rule' as const
          } : {})
        } } : {})
      }
      result.candidates.push(candidate)
      if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CSS_PROVENANCE_LIMITS.outputBytes - 100) {
        result.candidates.pop(); result.truncated = full = true
        continue
      }
      reported.set(declared.length - 1, candidate)
    }
  }
  const matched = record(input.matched)
  const visit = (entry: Record<string, unknown>, depth: number): void => {
    if (entry.inlineStyle) addStyle(entry.inlineStyle, {}, 'inline', depth)
    if (entry.attributesStyle) addStyle(entry.attributesStyle, {}, 'attributes', depth)
    const rules = array(entry.matchedCSSRules)
    if (rules.length > CSS_PROVENANCE_LIMITS.scannedRules) result.truncated = cut = true
    for (const match of rules.slice(0, CSS_PROVENANCE_LIMITS.scannedRules)) {
      const rule = record(record(match).rule)
      addStyle(rule.style, rule, 'rule', depth, record(match).matchingSelectors)
    }
  }
  visit(matched, 0)
  const inherited = array(matched.inherited)
  if (inherited.length > CSS_PROVENANCE_LIMITS.ancestors) result.truncated = true
  inherited.slice(0, CSS_PROVENANCE_LIMITS.ancestors).forEach((entry, index) => visit(record(entry), index + 1))
  const verdicts = cascadeVerdicts(declared, cut ? new Set(input.properties) : animatedProperties(matched, computedStyle))
  for (const [index, candidate] of reported) {
    const verdict = verdicts[index]
    candidate.outcome = verdict?.outcome ?? 'unresolved'
    if (verdict?.lostBy) candidate.lostBy = verdict.lostBy
    else delete candidate.lostBy
  }
  return result
}
