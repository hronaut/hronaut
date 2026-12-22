/** What Hronaut keeps for a tab's logpoints while they are armed and once they ended. */
import type { WebContents } from 'electron'
import type { LogpointProbe, LogpointRecord, LogpointResolvedLocation } from '../../../shared/logpoint.js'
import type { EndedLogpoints } from './logpoint-report.js'
import type { LogpointScriptRecord } from './logpoint-sources.js'

export interface LogpointTab {
  id: string
  url: string
  observationGeneration: number
  webContents: WebContents
}

/** The adding call's authority over the tab and its origin, checked again at every hit and while armed. */
export interface LogpointAuthority { assertCurrent(origin: string): void }

export interface LogpointHost<T> {
  isCurrent(tab: T): boolean
  /** Runs in the tab's debugger queue after attaching; rejects while Developer Tools are open. */
  withDebugger<R>(tab: T, operation: () => Promise<R>): Promise<R>
  /** Runs in the tab's debugger queue without attaching, so cleanup still works while Developer Tools open. */
  inDebuggerQueue<R>(tab: T, operation: () => Promise<R>): Promise<R>
  /** Why another use of this debugger session rules logpoints out, if one does. */
  conflict(tab: T): string | undefined
  /** Whether another use, such as code coverage started after a renderer exit, owns the Debugger domain. */
  keepDebuggerEnabled(tab: T): boolean
  isDevToolsOpening(tab: T): boolean
  /** The tab's logpoints were armed, completed or ended, for the address bar. */
  changed(): void
}

export interface ArmedProbe {
  id: string
  expression: string
  /** The expression as it runs, when original variable names were replaced. */
  evaluated?: string
  originalNames?: LogpointProbe['originalNames']
  requested: LogpointProbe['requested']
  resolved: LogpointResolvedLocation
  maxHits: number
  records: LogpointRecord[]
  otherFrameHits: number
  missedHits: number
  state: LogpointProbe['state']
  /** The exact script the breakpoint is pinned to; another bundle at the same address never hits. */
  scriptHash: string
  breakpointId?: string
}

export interface ArmedRecord {
  origin: string
  armedAt: number
  expiresAt: number
  /** When it ends, on the monotonic clock its timer runs on, from which a report gives the time left whatever the wall clock does. */
  deadlineMonotonic: number
  webContents: WebContents
  authority: LogpointAuthority
  observationGeneration: number
  /** Marks a string cut inside the page; random for each set and never sent to the page itself. */
  marker: string
  probes: ArmedProbe[]
  /** Scripts of live JavaScript contexts by script ID. */
  scripts: Map<string, LogpointScriptRecord>
  /**
   * Whether each script seen since the top-level page last loaded runs in a page's own JavaScript world.
   * Kept after its context ends: a script shared by frames lives on in the others.
   */
  scriptWorlds: Map<string, boolean>
  mainFrameId?: string
  /** Set while the add is still setting breakpoints: their hits are resumed and counted as missed. */
  adding: boolean
  /** Set once the logpoints ended, and while they are being added; later pauses are only resumed. */
  ending: boolean
  /** The renderer exited: the instrumentation is removed once the page runs in a new renderer. */
  rendererGone: boolean
  /** The renderer exited and no new one has reported yet: commands now fail unsent or wait for the next load. */
  awaitingRenderer: boolean
  /** A removal after a renderer exit is queued or running; cleared when it could not run yet. */
  removing: boolean
  /** The instrumentation removal under way once the logpoints ended, so a remove or read waits for it. */
  settled?: Promise<void>
  timers: Array<ReturnType<typeof setTimeout>>
  detach: () => void
}

export interface EndedRecord extends EndedLogpoints {
  observationGeneration: number
}

export interface PausedEvent {
  hitBreakpoints?: unknown
  callFrames?: Array<{
    callFrameId?: string
    location?: { scriptId?: string }
    scopeChain?: Array<{ type?: string; object?: { objectId?: string } }>
  }>
}

/** Whether the record's page runs in a renderer that has reported since any exit. */
export function rendererRunning(record: ArmedRecord): boolean {
  return !record.awaitingRenderer && !record.webContents.isCrashed()
}

/** Every hit of a logpoint, read or not: what maxHits bounds, so a busy loop pauses the page only that often. */
export function hitCount(probe: ArmedProbe): number {
  return probe.records.length + probe.otherFrameHits + probe.missedHits
}

export function snapshot(probe: ArmedProbe, ended: boolean): LogpointProbe {
  return {
    id: probe.id,
    expression: probe.expression,
    ...(probe.originalNames ? { originalNames: probe.originalNames.map(name => ({ ...name })) } : {}),
    requested: { ...probe.requested },
    resolved: { ...probe.resolved },
    maxHits: probe.maxHits,
    records: [...probe.records],
    otherFrameHits: probe.otherFrameHits,
    missedHits: probe.missedHits,
    state: ended && probe.state !== 'complete' ? 'ended' : probe.state
  }
}
