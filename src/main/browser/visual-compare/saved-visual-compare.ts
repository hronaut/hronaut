import { setImmediate as nextTurn } from 'node:timers/promises'
import { nativeImage } from 'electron'
import type {
  BrowserSavedVisualBaseline, BrowserSavedVisualCompareOptions, BrowserSavedVisualCompareReport, BrowserVisualChangedPart
} from '../../../shared/types.js'
import { compareBgraBitmaps, normalizeVisualCompareClip, normalizeVisualCompareThreshold } from '../../../shared/visual-compare.js'
import type { Browser } from '../browser.js'
import { getTab } from '../browser-core.js'
import type { BrowserTab } from '../browser-tab.js'
import { captureFullPage } from './full-page-capture.js'
import {
  listVisualBaselines, readVisualBaseline, removeVisualBaseline, saveVisualBaseline, type StoredVisualBaseline
} from './visual-baseline-store.js'
import { captureVisual } from './visual-capture.js'

/** The most diff images one comparison returns; the report names every changed part. */
const MAX_DIFF_IMAGES = 3

export interface SavedVisualCompareResult {
  report: BrowserSavedVisualCompareReport
  diffPngs: Buffer[]
}

const CAVEATS = [
  'A pixel counts as changed when a channel differs by more than the threshold; animations, video and delayed content add noise.',
  'Compare in the same environment: the system, its fonts and the GPU change how a page is drawn.',
  'The baseline is an image file in this Hronaut profile until it is cleared or its workspace is deleted.'
]
const FULL_PAGE_CAVEAT = 'Content that loads as the page scrolls is compared only if it had loaded. After an insertion everything below it counts as changed.'

/**
 * Lists, saves, compares or deletes the workspace's named visual baselines, which outlive the tab and a restart: any
 * tab of the workspace can be compared with one.
 */
export async function savedVisualCompare(
  browser: Browser, workspaceId: string, options: BrowserSavedVisualCompareOptions, validateCapture: () => void
): Promise<SavedVisualCompareResult> {
  const { action, name } = options
  const { profilePath } = browser.options
  if (action === 'list') return { report: { action, baselines: await listVisualBaselines(profilePath, workspaceId) }, diffPngs: [] }
  if (!name) throw new Error('Provide the name of the saved baseline')
  if (action === 'clear') return { report: { action, name, cleared: await removeVisualBaseline(profilePath, workspaceId, name) }, diffPngs: [] }
  if (action === 'get') {
    const baseline = (await listVisualBaselines(profilePath, workspaceId)).find(saved => saved.name === name)
    return { report: { action, name, ...(baseline ? { baseline } : {}) }, diffPngs: [] }
  }
  const tab = getTab(browser, options.tabId)
  const settleMs = options.settleMs ?? 200
  if (action === 'set-baseline') {
    const clip = normalizeVisualCompareClip(options.clip)
    if (clip && options.fullPage) throw new Error('Provide clip or fullPage, not both')
    const captured = await capture(browser, tab, name, settleMs, { fullPage: options.fullPage, clip })
    validateCapture()
    await saveVisualBaseline(profilePath, workspaceId, captured)
    return { report: { action, name, baseline: captured.baseline, caveats: caveats(captured.baseline) }, diffPngs: [] }
  }
  if (options.clip || options.fullPage) throw new Error('compare captures what the baseline shows; provide clip or fullPage only with set-baseline')
  const stored = await readVisualBaseline(profilePath, workspaceId, name)
  if (!stored) throw new Error(`This workspace has no saved visual baseline named ${JSON.stringify(name)}; action=list shows the saved ones`)
  const { scope } = stored.baseline
  const current = await capture(browser, tab, name, settleMs, {
    fullPage: scope.kind === 'full-page', clip: scope.kind === 'region' ? scope.clip : undefined
  })
  validateCapture()
  return compareStored(stored, current, normalizeVisualCompareThreshold(options.threshold))
}

function caveats(baseline: BrowserSavedVisualBaseline): string[] {
  return baseline.scope.kind === 'full-page' ? [...CAVEATS, FULL_PAGE_CAVEAT] : CAVEATS
}

async function capture(
  browser: Browser, tab: BrowserTab, name: string, settleMs: number,
  area: { fullPage?: boolean; clip?: BrowserSavedVisualCompareOptions['clip'] }
): Promise<StoredVisualBaseline> {
  if (area.fullPage) {
    const { images, capturedAt, url, width, pageHeight, scale } = await captureFullPage(browser, tab, settleMs)
    const parts = images.map(image => nativeImage.createFromBuffer(image).getSize().height)
    const height = parts.reduce((total, part) => total + part, 0)
    return { baseline: { name, capturedAt, url, width, height, pageHeight, parts, scale, scope: { kind: 'full-page' } }, images }
  }
  const { snapshot, png } = await captureVisual(browser, tab, settleMs, area.clip)
  const { capturedAt, url, width, height, context, scope = { kind: 'viewport' } } = snapshot
  return {
    baseline: { name, capturedAt, url, width, height, parts: [height], scope, ...(context ? { context } : {}) },
    images: [png]
  }
}

/** Compares part by part, letting the app go on between two parts. */
async function compareStored(stored: StoredVisualBaseline, now: StoredVisualBaseline, threshold: number): Promise<SavedVisualCompareResult> {
  const { baseline } = stored
  const current = now.baseline
  requireComparable(baseline, current)
  const changedParts: BrowserVisualChangedPart[] = []
  const diffPngs: Buffer[] = []
  let changedPixels = 0
  let comparedHeight = 0
  for (let index = 0; index < Math.min(stored.images.length, now.images.length); index += 1) {
    const before = decoded(stored.images[index]!)
    const after = decoded(now.images[index]!)
    if (before.width !== after.width) throw new Error('The captures differ in width; set the baseline again at this size')
    const height = Math.min(before.height, after.height)
    const bytes = before.width * height * 4
    const diff = compareBgraBitmaps(before.bitmap.subarray(0, bytes), after.bitmap.subarray(0, bytes), before.width, height, threshold)
    if (diff.bounds) {
      const top = comparedHeight
      changedParts.push({
        changedPixels: diff.changedPixels,
        bounds: { ...diff.bounds, y: diff.bounds.y + top },
        ...(diffPngs.length < MAX_DIFF_IMAGES ? { diffImage: diffPngs.length + 1, top } : {})
      })
      if (diffPngs.length < MAX_DIFF_IMAGES) {
        diffPngs.push(nativeImage.createFromBitmap(diff.bitmap, { width: before.width, height, scaleFactor: 1 }).toPNG())
      }
    }
    changedPixels += diff.changedPixels
    comparedHeight += height
    await nextTurn()
  }
  const totalPixels = baseline.width * comparedHeight
  const heights = { baseline: baseline.pageHeight ?? baseline.height, current: current.pageHeight ?? current.height }
  return {
    report: {
      action: 'compare', name: baseline.name, threshold, baseline, current,
      identical: changedPixels === 0 && heights.baseline === heights.current,
      changedPixels, totalPixels, changedPercent: Number(((changedPixels / totalPixels) * 100).toFixed(4)),
      ...(heights.baseline !== heights.current ? { pageHeightChange: heights } : {}),
      ...(comparedHeight < Math.min(heights.baseline, heights.current) ? { comparedHeight } : {}),
      changedParts, caveats: caveats(baseline)
    },
    diffPngs
  }
}

function requireComparable(baseline: BrowserSavedVisualBaseline, current: BrowserSavedVisualBaseline): void {
  const size = ({ width, height }: BrowserSavedVisualBaseline): string => `${width} x ${height}`
  if (baseline.scope.kind === 'full-page') {
    if (baseline.width === current.width && baseline.scale === current.scale) return
    throw new Error(`The page is ${current.width} pixels wide and its baseline ${baseline.width}, or its zoom differs; set the size of the baseline again`)
  }
  if (baseline.width !== current.width || baseline.height !== current.height) {
    throw new Error(`The baseline is ${size(baseline)} pixels and the page now ${size(current)}; set the size of the baseline again`)
  }
  if (JSON.stringify([baseline.context, baseline.scope]) !== JSON.stringify([current.context, current.scope])) {
    throw new Error('The viewport, zoom, pixel ratio or scroll position differs from the baseline of this region; set the same ones again')
  }
}

function decoded(png: Buffer): { width: number; height: number; bitmap: Buffer } {
  const image = nativeImage.createFromBuffer(png)
  if (image.isEmpty()) throw new Error('A visual capture could not be decoded; set the baseline again')
  return { ...image.getSize(), bitmap: image.toBitmap({ scaleFactor: 1 }) }
}
