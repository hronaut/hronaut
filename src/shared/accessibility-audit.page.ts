import type { AxeResults, RunOptions } from 'axe-core'
import type { NormalizedAccessibilityAuditOptions } from './accessibility-audit.js'
import type { BrowserAccessibilityAudit, BrowserAccessibilityImpact } from './types.js'

/** The audit's options as the page gets them: the normalized options with the axe rule tags of the chosen standard. */
export type AccessibilityAuditPageConfig = NormalizedAccessibilityAuditOptions & {
  runOnly?: { type: 'tag'; values: string[] }
  /** How long the audit keeps the page's thread at a time, and how long it may take. */
  sliceMs: number
  limitMs: number
}

/** The audit as the page reports it; main adds the tab, the options it ran with, and the baseline. */
export type AccessibilityAuditPageResult = Omit<
  BrowserAccessibilityAudit,
  'tabId' | 'action' | 'standard' | 'scope' | 'baseline' | 'comparison' | 'baselineCleared'
>

type AxePage = typeof globalThis & {
  axe: {
    run(context: Document | Element, options: RunOptions): Promise<AxeResults>
    version: string
    /** axe-core's own rules, whose shared prototype runs each rule and each check of one element. */
    _audit: { rules: object[] }
  }
}

type RunAxeInTurns = (axe: AxePage['axe'], context: Document | Element, options: RunOptions, sliceMs: number, limitMs: number) => Promise<AxeResults>

/**
 * Runs in the page: runs axe-core so that the page goes on working meanwhile. axe-core checks every element with every
 * rule in one go, which froze a page with thousands of rows for many seconds. Its rules and checks already answer
 * through callbacks, so here they wait in a queue that runs for `sliceMs` at a time, in the same order and with the
 * same results. A page too large to finish within `limitMs` is refused.
 */
export function runAxeInTurnsInPage(
  axe: AxePage['axe'], context: Document | Element, options: RunOptions, sliceMs: number, limitMs: number
): Promise<AxeResults> {
  const waiting: Array<(() => void) | undefined> = []
  let next = 0
  let scheduled = false
  let stopped = false
  // Messages, unlike timers, are not slowed down in a page nobody sees.
  const turns = new MessageChannel()
  turns.port1.onmessage = () => {
    const turnEndsAt = performance.now() + sliceMs
    while (!stopped && next < waiting.length && performance.now() < turnEndsAt) {
      const step = waiting[next]
      waiting[next++] = undefined
      step?.()
    }
    if (!stopped && next < waiting.length) {
      turns.port2.postMessage(null)
      return
    }
    waiting.length = next = 0
    scheduled = false
  }
  const rule = Object.getPrototypeOf(axe._audit.rules[0]) as Record<'run' | 'runChecks', (...args: unknown[]) => void>
  for (const name of ['run', 'runChecks'] as const) {
    const original = rule[name]
    rule[name] = function (this: unknown, ...args: unknown[]) {
      waiting.push(() => original.apply(this, args))
      if (scheduled) return
      scheduled = true
      turns.port2.postMessage(null)
    }
  }
  return new Promise<AxeResults>((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error(
      `The page is too large to audit within ${Math.round(limitMs / 1_000)} seconds. Audit one part of it with selector.`
    )), limitMs)
    axe.run(context, options).then(resolve, reject).finally(() => clearTimeout(limit))
  }).finally(() => {
    stopped = true
    turns.port1.close()
  })
}

/**
 * Runs in the accessibility audit's isolated world after axe-core's own source: audits the document or the selected
 * element and reports a bounded summary of the violations, ordered by impact, with no page markup.
 */
export function accessibilityAuditInPage(config: AccessibilityAuditPageConfig, runAxeInTurns: RunAxeInTurns): Promise<AccessibilityAuditPageResult> {
  const page = globalThis as AxePage
  const boundedText = (value: unknown, max: number): string => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max)
  const flattenTargets = (target: unknown): string[] => Array.isArray(target)
    ? target.flat(Infinity).filter((value): value is string => typeof value === 'string').slice(0, 8).map((value) => boundedText(value, 500))
    : []
  const context = config.selector ? document.querySelector(config.selector) : document
  if (!context) throw new Error('No element matches the accessibility audit selector')
  const runOptions: RunOptions = {
    resultTypes: ['violations', 'incomplete'],
    selectors: true,
    ancestry: false,
    xpath: false,
    ...(config.runOnly ? { runOnly: config.runOnly } : {})
  }
  return runAxeInTurns(page.axe, context, runOptions, config.sliceMs, config.limitMs).then((results) => {
    const impactRank: Record<BrowserAccessibilityImpact, number> = { critical: 0, serious: 1, moderate: 2, minor: 3, unknown: 4 }
    const violations = [...results.violations].sort((left, right) => {
      const leftImpact = left.impact && left.impact in impactRank ? left.impact : 'unknown'
      const rightImpact = right.impact && right.impact in impactRank ? right.impact : 'unknown'
      return impactRank[leftImpact] - impactRank[rightImpact] || left.id.localeCompare(right.id)
    })
    const selected = violations.slice(0, config.maxViolations)
    return {
      url: boundedText(results.url || location.href, 4096),
      title: boundedText(document.title, 500),
      auditedAt: new Date(results.timestamp || Date.now()).toISOString(),
      engine: {
        name: boundedText(results.testEngine?.name || 'axe-core', 100),
        version: boundedText(results.testEngine?.version || page.axe.version, 100)
      },
      violationCount: violations.length,
      affectedNodeCount: violations.reduce((total, violation) => total + violation.nodes.length, 0),
      needsReviewCount: results.incomplete.reduce((total, item) => total + item.nodes.length, 0),
      passedRuleCount: results.passes.length,
      truncated: selected.length < violations.length || selected.some((violation) => violation.nodes.length > config.maxNodesPerViolation),
      violations: selected.map((violation) => ({
        id: boundedText(violation.id, 200),
        impact: violation.impact && violation.impact in impactRank ? violation.impact : 'unknown',
        help: boundedText(violation.help, 500),
        helpUrl: /^https:\/\//.test(violation.helpUrl || '') ? boundedText(violation.helpUrl, 2048) : '',
        description: boundedText(violation.description, 800),
        nodeCount: violation.nodes.length,
        nodes: violation.nodes.slice(0, config.maxNodesPerViolation).map((node) => ({
          targets: flattenTargets(node.target),
          failureSummary: boundedText(node.failureSummary, 1200)
        }))
      }))
    }
  })
}
