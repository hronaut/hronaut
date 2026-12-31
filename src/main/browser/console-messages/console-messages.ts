import { browserConsoleLevel, mergeRepeatedConsoleMessage } from '../../../shared/console-messages.js'
import { sanitizeConsoleMessage } from '../../../shared/debug-report.js'
import type { BrowserConsoleMessage } from '../../../shared/types.js'
import type { Browser } from '../browser.js'
import { getTab } from '../browser-core.js'

const MAX_CONSOLE_MESSAGES = 500

/** The capture paths that can report a console message; one message can arrive through several. */
export type BrowserConsoleCaptureSource = 'electron' | 'runtime-console' | 'runtime' | 'log' | 'preload' | 'lifecycle'

/** A captured console message, with the runtime's formatted presentation when it has one. */
export interface ConsoleCapture extends BrowserConsoleMessage {
  presentation?: string
  /** With objects logged, the texts around them: all that is known of the text Chromium's own message has. */
  matchTexts?: string[]
}

/** A retained console message, with the capture paths that reported it and its observation generation. */
export interface BrowserConsoleMessageRecord extends ConsoleCapture {
  captureSources: Set<BrowserConsoleCaptureSource>
  observationGeneration: number
  /** The place of the message, or of its latest repeat, among all the tab logged. */
  sequence: number
}

/**
 * The tab fields console messages read and write. The retained and pending
 * messages belong to the tab, so the browser's navigation, observation and
 * close handling stay authoritative for clearing them.
 */
export interface ConsoleMessagesTab {
  observationGeneration: number
  consoleMessages: BrowserConsoleMessageRecord[]
  pendingRuntimeConsoleMessages: ConsoleCapture[]
  /** The sequence of the message logged last. It never starts over, so an agent's cursor stays valid. */
  consoleSequence: number
}

/**
 * The tab's console messages for its current observation generation, with
 * capture bookkeeping removed and each message sanitized. With clear, the
 * retained and pending runtime messages are dropped after they are read.
 */
export function consoleMessages(browser: Browser, tabId?: string, clear = false): BrowserConsoleMessage[] {
  return sequencedConsoleMessages(browser, tabId, clear).map(({ sequence: _sequence, ...message }) => message)
}

/** The same messages with their sequence, by which a reader tells the ones it has not read: a repeat takes a new one. */
export function sequencedConsoleMessages(browser: Browser, tabId?: string, clear = false): Array<BrowserConsoleMessage & { sequence: number }> {
  const tab = getTab(browser, tabId)
  const messages = tab.consoleMessages
    .filter(message => message.observationGeneration === tab.observationGeneration)
    .map((message) => {
      const { captureSources: _captureSources, presentation, matchTexts: _matchTexts, sequence, ...publicMessage } = message
      return {
        ...sanitizeConsoleMessage({
          ...publicMessage,
          ...(presentation !== undefined ? { message: presentation } : {}),
          ...(publicMessage.stack ? { stack: publicMessage.stack.map((frame) => ({ ...frame })) } : {})
        }),
        observationGeneration: message.observationGeneration,
        sequence
      }
    })
  if (clear) {
    tab.consoleMessages = []
    tab.pendingRuntimeConsoleMessages = []
  }
  return messages
}

function consoleDedupeKey(message: string): string {
  return message
    .replace(/^uncaught(?:\s+\(in promise\))?\s*:?\s*/i, '')
    .replace(/^assertion failed\s*:?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase()
}

const dedupeKeys = new WeakMap<BrowserConsoleMessage, { message: string; key: string }>()

/** The message's dedupe key, kept while its text stays, as a page that logs a lot has each message compared with many. */
function retainedDedupeKey(record: BrowserConsoleMessage): string {
  const retained = dedupeKeys.get(record)
  if (retained?.message === record.message) return retained.key
  const key = consoleDedupeKey(record.message)
  dedupeKeys.set(record, { message: record.message, key })
  return key
}

function containsInOrder(message: string, texts: string[]): boolean {
  const spaced = /[^\S ]| {2}/.test(message) ? message.replace(/\s+/g, ' ') : message
  let from = 0
  return texts.every((text) => {
    const at = spaced.indexOf(text, from)
    from = at + text.length
    return at >= 0
  })
}

/** Whether Chromium's console message and the runtime's capture are of one console call. */
function consoleCapturesMatch(runtime: ConsoleCapture, electron: BrowserConsoleMessage): boolean {
  // The cheap comparisons first, as each message is compared with up to all retained ones.
  return Math.abs(runtime.lineNumber - electron.lineNumber) <= 1
    && runtime.sourceId === electron.sourceId
    && browserConsoleLevel(runtime.level) === browserConsoleLevel(electron.level)
    && (runtime.matchTexts
      ? containsInOrder(electron.message, runtime.matchTexts)
      : retainedDedupeKey(runtime) === retainedDedupeKey(electron))
    && Math.abs(Date.parse(runtime.timestamp) - Date.parse(electron.timestamp)) <= 1_500
}

/**
 * The previous message counting this one too when they are repeats. Two calls that logged different objects can have the
 * same Chromium text, so one whose objects are not known yet is kept apart until the runtime's capture tells them.
 */
function repeatedConsoleMessage(previous: ConsoleCapture | undefined, incoming: ConsoleCapture): BrowserConsoleMessage | undefined {
  if (previous?.presentation !== incoming.presentation) return undefined
  if (incoming.presentation === undefined && incoming.message.includes('[object ')) return undefined
  return mergeRepeatedConsoleMessage(previous, incoming)
}

function coalesceConsoleMessageWithPrevious(tab: ConsoleMessagesTab, message: BrowserConsoleMessageRecord): void {
  const index = tab.consoleMessages.indexOf(message)
  if (index <= 0) return
  const previous = tab.consoleMessages[index - 1]
  if (previous?.observationGeneration !== message.observationGeneration) return
  const grouped = repeatedConsoleMessage(previous, message)
  if (!previous || !grouped) return
  Object.assign(previous, grouped, { sequence: message.sequence })
  for (const source of message.captureSources) previous.captureSources.add(source)
  tab.consoleMessages.splice(index, 1)
}

/**
 * Records a Runtime.consoleAPICalled capture: it enriches a matching recent
 * console message, or waits briefly among the pending runtime messages for the
 * matching Electron console event.
 */
export function retainRuntimeConsoleMessage(tab: ConsoleMessagesTab, input: ConsoleCapture): void {
  const message: ConsoleCapture = sanitizeConsoleMessage(input)
  // The oldest one first, as both captures report the calls in their order and the texts of objects can be the same.
  const existing = tab.consoleMessages.find((candidate) => (
    candidate.observationGeneration === tab.observationGeneration
    && candidate.kind === 'console'
    && !candidate.captureSources.has('runtime-console')
    && consoleCapturesMatch(message, candidate)
  ))
  if (existing) {
    Object.assign(existing, {
      ...(input.presentation !== undefined ? { presentation: input.presentation } : {}),
      ...(message.columnNumber !== undefined ? { columnNumber: message.columnNumber } : {}),
      ...(message.stack ? { stack: message.stack.map((frame) => ({ ...frame })) } : {}),
      ...(message.stackTruncated ? { stackTruncated: true } : {})
    })
    existing.captureSources.add('runtime-console')
    coalesceConsoleMessageWithPrevious(tab, existing)
    return
  }

  // A script that logs a lot at once has all its calls reported by one capture before the other reports the first.
  const pending = tab.pendingRuntimeConsoleMessages
  const cutoff = Date.now() - 2_000
  const expired = pending.findIndex((candidate) => Date.parse(candidate.timestamp) >= cutoff)
  pending.splice(0, expired < 0 ? pending.length : expired)
  pending.push(message)
  if (pending.length > MAX_CONSOLE_MESSAGES) pending.shift()
}

/**
 * Sanitizes an Electron console event and, when a pending runtime capture
 * matches it, takes that capture and merges its presentation, column and stack.
 */
export function withPendingRuntimeConsoleMessage(tab: ConsoleMessagesTab, input: BrowserConsoleMessage): {
  message: ConsoleCapture
  runtimeMatched: boolean
} {
  const message = sanitizeConsoleMessage(input)
  const matchIndex = tab.pendingRuntimeConsoleMessages.findIndex((candidate) => (
    consoleCapturesMatch(candidate, message)
  ))
  if (matchIndex < 0) return { message, runtimeMatched: false }
  const runtimeMessage = tab.pendingRuntimeConsoleMessages.splice(matchIndex, 1)[0]
  if (!runtimeMessage) return { message, runtimeMatched: false }
  return {
    runtimeMatched: true,
    message: {
      ...message,
      ...(runtimeMessage.presentation !== undefined ? { presentation: runtimeMessage.presentation } : {}),
      ...(runtimeMessage.columnNumber !== undefined ? { columnNumber: runtimeMessage.columnNumber } : {}),
      ...(runtimeMessage.stack ? { stack: runtimeMessage.stack.map((frame) => ({ ...frame })) } : {}),
      ...(runtimeMessage.stackTruncated ? { stackTruncated: true } : {})
    }
  }
}

/**
 * Appends a captured console message to the tab, merging it into a matching
 * recent exception or a repeated Electron console message, and keeps the last
 * 500 messages.
 */
export function appendConsoleMessage(
  tab: ConsoleMessagesTab,
  input: ConsoleCapture,
  source: BrowserConsoleCaptureSource
): void {
  const message = sanitizeConsoleMessage(input)
  if (message.kind === 'exception' || tab.consoleMessages.some((candidate) => candidate.kind === 'exception')) {
    const messageTime = Date.parse(message.timestamp)
    const match = [...tab.consoleMessages].reverse().slice(0, 8).find((candidate) => {
      if (candidate.observationGeneration !== tab.observationGeneration) return false
      if (message.kind !== 'exception' && candidate.kind !== 'exception') return false
      if (candidate.captureSources.has(source)) return false
      const candidateTime = Date.parse(candidate.timestamp)
      return Number.isFinite(messageTime)
        && Number.isFinite(candidateTime)
        && Math.abs(messageTime - candidateTime) <= 1_500
        && candidate.sourceId === message.sourceId
        && Math.abs(candidate.lineNumber - message.lineNumber) <= 1
        && consoleDedupeKey(candidate.message) === consoleDedupeKey(message.message)
    })
    if (match) {
      const exception = message.kind === 'exception' ? message : match
      Object.assign(match, message, exception, {
        timestamp: exception.timestamp,
        kind: 'exception'
      })
      match.captureSources.add(source)
      return
    }
  }

  const previous = tab.consoleMessages.at(-1)
  const grouped = source === 'electron' && previous?.observationGeneration === tab.observationGeneration
    ? repeatedConsoleMessage(previous, message)
    : undefined
  if (grouped && previous) {
    Object.assign(previous, grouped, { sequence: ++tab.consoleSequence })
    previous.captureSources.add(source)
    return
  }

  tab.consoleMessages.push({
    ...message,
    observationGeneration: tab.observationGeneration,
    sequence: ++tab.consoleSequence,
    captureSources: new Set([source])
  })
  if (tab.consoleMessages.length > MAX_CONSOLE_MESSAGES) tab.consoleMessages.splice(0, tab.consoleMessages.length - MAX_CONSOLE_MESSAGES)
}
