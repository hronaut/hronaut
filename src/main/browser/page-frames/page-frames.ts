import type { WebContents, WebFrameMain } from 'electron'
import { pageScript } from '../../../shared/page-script.js'
import { agentCallReaches } from '../browser-state/agent-calls.js'
import { frameRefParts } from '../input-targets/input-targets.js'
import type { ActionTarget } from '../page-scripts/target-action.page.js'
import { targetElementInPage } from '../page-scripts/target-action.page.js'
import type { SnapshotFrame } from '../page-scripts/snapshot.page.js'
import { coveringElementInPage } from '../press-target.page.js'
import { untilWebsiteDialogOpens } from '../website-dialog-guard.js'
import { drawnInPage, framePointInPage, type FramePoint } from './page-frames.page.js'

/**
 * The frames a snapshot found, by the ref it gave each: a frame's ref is a control's, and what is inside is named after
 * it, so `e7.e3` is the control `e3` of the document in the frame `e7`. A frame is kept by the ids Chromium gives it and
 * found again for each use, as the object Electron made for it does not outlast its document.
 */
const framesByPage = new WeakMap<WebContents, Map<string, { processId: number; frameToken: string }>>()

/** How long an action in a frame waits for it to answer, as a frame whose scripts are blocked or busy never does. */
const FRAME_ANSWER_MS = 10_000

/** How long real input into a frame waits for the frame and the pages around it to be drawn. */
const DRAWN_MS = 500

const FRAME_GONE = 'The frame of this ref is gone or shows another page. Take a fresh browser_snapshot and use its ref.'

/** Forgets the page's frames, as each capture gives its refs anew. */
export function forgetPageFrames(webContents: WebContents): void {
  framesByPage.delete(webContents)
}

/** The document a snapshot found in a frame of `parent`, or undefined when it cannot be told which it is. */
export function documentInFrame(parent: WebFrameMain, found: SnapshotFrame): WebFrameMain | undefined {
  const frames = parent.frames
  // The page lists its frames in the order Chromium keeps them, except those in shadow roots.
  if (found.index >= 0 && found.count === frames.length) return frames[found.index]
  const alike = frames.filter(frame => found.frameName ? frame.name === found.frameName : Boolean(found.source) && frame.url === found.source)
  return alike.length === 1 ? alike[0] : undefined
}

export function rememberPageFrame(webContents: WebContents, path: string, frame: WebFrameMain): void {
  const frames = framesByPage.get(webContents) ?? new Map<string, { processId: number; frameToken: string }>()
  frames.set(path, { processId: frame.processId, frameToken: frame.frameToken })
  framesByPage.set(webContents, frames)
}

/** Whether the agent's call may read or act on the document: a credential limited to some websites is limited in frames too. */
export function agentReachesFrame(webContents: WebContents, frame: WebFrameMain): boolean {
  return frame.origin === webContents.mainFrame.origin || agentCallReaches(frame.origin)
}

/** Whether the frame a ref is in still shows the document the ref was given in. */
export function pageFrameIsHere(webContents: WebContents, ref: string | undefined): boolean {
  const parts = frameRefParts(ref)
  return parts !== undefined && documentAt(webContents, parts.frame) !== undefined
}

function documentAt(webContents: WebContents, path: string): WebFrameMain | undefined {
  const kept = framesByPage.get(webContents)?.get(path)
  const frame = kept && webContents.mainFrame.framesInSubtree
    .find(candidate => candidate.processId === kept.processId && candidate.frameToken === kept.frameToken)
  return frame && !frame.isDestroyed() ? frame : undefined
}

function frameAt(webContents: WebContents, path: string): WebFrameMain {
  const frame = documentAt(webContents, path)
  if (!frame) throw new Error(FRAME_GONE)
  if (!agentReachesFrame(webContents, frame)) throw new Error('This credential does not cover the website in the frame of this ref.')
  return frame
}

/** Runs a script in a frame's document, giving up when the frame does not answer. */
export async function runInFrame(
  webContents: WebContents, frame: WebFrameMain, script: string, userGesture: boolean, timeoutMs = FRAME_ANSWER_MS
): Promise<unknown> {
  let timer: NodeJS.Timeout | undefined
  const silent = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The frame did not answer. Inspect the page before trying again.')), timeoutMs)
  })
  try {
    return await Promise.race([untilWebsiteDialogOpens(webContents, () => frame.executeJavaScript(script, userGesture)), silent])
  } finally { clearTimeout(timer) }
}

/** The document a target is in, how to run a script there, and the target as that document knows it. */
export interface TargetDocument<T extends ActionTarget> {
  target: T
  /** Whether that document is in a frame. */
  framed: boolean
  /** Runs a script there, with the frames around the target scrolled into view. */
  run(script: string, userGesture: boolean): Promise<unknown>
  /** Runs a script there and leaves the page as it is. */
  look(script: string): Promise<unknown>
  /** Where a point of that document is in the tab's page, with what covers it outside the document's frame. */
  place(point: { x: number; y: number }): Promise<FramePoint>
  /**
   * Waits until the document and those around it are drawn where they are now. Chromium sends the mouse to the frame that
   * was at the point when the page was last drawn, so just after a scroll a frame of another site would miss it.
   */
  drawn(): Promise<void>
}

/** The document an action's target is in: the tab's page, or the frame its ref names. */
export function targetDocument<T extends ActionTarget>(webContents: WebContents, target: T): TargetDocument<T> {
  const parts = frameRefParts(target.ref)
  if (!parts) {
    return {
      target,
      framed: false,
      run: (script, userGesture) => webContents.executeJavaScript(script, userGesture),
      look: script => webContents.executeJavaScript(script, false),
      place: async point => point,
      drawn: async () => undefined
    }
  }
  const frame = frameAt(webContents, parts.frame)
  const refs = parts.frame.split('.')
  // Each frame's ref on the way out, with the document around it.
  const around = refs.map((ref, index) => ({
    ref, run: (script: string) => index === 0
      ? webContents.executeJavaScript(script, false)
      : runInFrame(webContents, frameAt(webContents, refs.slice(0, index).join('.')), script, false)
  }))
  const step = async (index: number, point: { x: number; y: number } | null): Promise<FramePoint> => {
    const { ref, run } = around[index]!
    const placed = await run(pageScript(framePointInPage, { ref }, point, targetElementInPage, coveringElementInPage)) as FramePoint | null
    if (!placed || !Number.isFinite(placed.x) || !Number.isFinite(placed.y)) throw new Error(FRAME_GONE)
    return placed
  }
  return {
    target: { ...target, ref: parts.ref },
    framed: true,
    run: async (script, userGesture) => {
      for (const index of refs.keys()) await step(index, null)
      return runInFrame(webContents, frame, script, userGesture)
    },
    look: script => runInFrame(webContents, frame, script, false),
    place: async (inner) => {
      const outward = async (): Promise<FramePoint> => {
        let point: FramePoint = inner
        let coveredBy: string | undefined
        for (let index = refs.length - 1; index >= 0; index--) {
          point = await step(index, { x: point.x, y: point.y })
          coveredBy ??= point.coveredBy
        }
        return { x: point.x, y: point.y, ...(coveredBy === undefined ? {} : { coveredBy }) }
      }
      // Scrolling a control into view in a frame of another site scrolls the page around it a moment later.
      let point = await outward()
      for (let look = 0; look < 10; look++) {
        await new Promise(resolve => setTimeout(resolve, 20))
        const next = await outward()
        const settled = next.x === point.x && next.y === point.y
        point = next
        if (settled) break
      }
      return point
    },
    drawn: async () => {
      const script = pageScript(drawnInPage, DRAWN_MS)
      await Promise.all([runInFrame(webContents, frame, script, false), ...around.map(({ run }) => run(script))])
    }
  }
}
