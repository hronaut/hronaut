import { VIDEO_INSPECTION_LIMITS, videoInspectionSchema, type BrowserVideoInspectionOptions, type VideoInspectionReport } from '../../shared/video-inspection.js'
import { selectVideoFrames, type VideoFrameSelection } from './video-inspection-frames.js'
import { randomUUID } from 'node:crypto'
import { LocalizedError } from '../localized-error.js'
import type { ExportFileWriter } from './unique-download-file.js'
import { VIDEO_LIMITS, VIDEO_RECORDING_NOTICES, videoOptionsSchema, validateVideoEdit, type BrowserVideoOptions, type BrowserVideoState, type VideoFrame, type VideoRenderPlan, type VideoTimingObservation } from '../../shared/video.js'
import { VIDEO_AUDIO_BUILTINS, VIDEO_AUDIO_LIMITS, normalizeVideoAudioWav } from '../../shared/video-audio.js'

export interface VideoSourceBinding { readonly tabId: string; readonly workspaceId: string | undefined; readonly origin: string }
export interface PendingVideoInspection {
  readonly report: VideoInspectionReport
  image?: Uint8Array
  assertCurrent(): void
  discard(): void
}

interface CapturedFrame { data: Uint8Array; key: boolean; codec: string; width: number; height: number }
/** How far a frame's size may differ from the recording's before it counts as a changed viewport. */
const VIDEO_SIZE_ROUNDING_PX = 4
/** The page's newest frame: null before there is one, 'unchanged' when the page drew nothing new since the last. */
export type VideoCaptureResult = CapturedFrame | 'unchanged' | null
/** The page sizes a capture checks each frame against, fixed by the recording's first frames. */
export interface VideoCaptureSizes {
  view?: { width: number; height: number }
  copy?: { width: number; height: number }
  frame?: { width: number; height: number }
}
/**
 * Takes a frame. prepare readies what the first frame needs, so that costs the recording no time; release stops
 * whatever the capture keeps running while the recording does not; and continueFrom gives a resume's capture the sizes
 * of the one before.
 */
export type VideoCapture = (() => Promise<VideoCaptureResult>) & {
  prepare?: () => Promise<void>
  release?: () => void
  sizes?: VideoCaptureSizes
  continueFrom?: (previous: VideoCapture) => void
}
interface Recording {
  state: BrowserVideoState
  frames: VideoFrame[]
  source?: Readonly<VideoSourceBinding>
  elapsedMs: number
  clockOrigin: number
  lastFrameTiming?: VideoTimingObservation['lastFrame']
  runningSince: number
  lastFrameAt: number
  timer?: ReturnType<typeof setTimeout>
  /** When the latest sample was due; samples follow a fixed cadence from it. */
  sampleDueAt?: number
  pending?: Promise<void>
  validate: () => void
  validateSource: () => void
  captureRevision: number
  capture: VideoCapture
  preview?: Uint8Array
  abort: AbortController
  /** Whether the recording's own work runs: its first frame, an audio import, a render or an export. */
  busy: boolean
  /** Settles once that work ends; later actions on the recording wait for it. */
  idle?: Promise<void>
  endBusy?: () => void
  audioAssets: Map<string, Uint8Array>
}
export interface VideoRecorderHost {
  inspect?(selection: VideoFrameSelection, signal: AbortSignal, validate: () => void): Promise<Uint8Array>
  changed(): void
  render(plan: VideoRenderPlan, frames: readonly VideoFrame[], signal: AbortSignal, validate: () => void, assets?: readonly { id: string; data: Uint8Array }[]): Promise<Uint8Array>
  /** Saves the rendered video through saveFile when the caller chose one; undefined when the person chose not to save it. */
  save(data: Uint8Array, validate: () => void, saveFile?: ExportFileWriter): Promise<{ filename: string; path: string } | undefined>
  loadAudio?(path: string, validate: () => void): Promise<Uint8Array>
  now?: () => number
}

/** Raw pixels are opt-in, bounded and memory-only. Each recording belongs to exactly one live tab. */
export class BrowserVideoRecorder {
  private readonly recordings = new Map<string, Recording>()
  private readonly now: () => number
  constructor(private readonly host: VideoRecorderHost) { this.now = host.now ?? (() => performance.now()) }

  /** The tab's recording status alone, which every browser state built reads: the whole state is a deep copy. */
  status(tabId: string): BrowserVideoState['status'] {
    return this.recordings.get(tabId)?.state.status ?? 'idle'
  }

  /** Whether the tab's recording can still take frames: it is recording, or paused and able to resume. */
  capturing(tabId: string): boolean {
    const status = this.recordings.get(tabId)?.state.status
    return status === 'recording' || status === 'paused'
  }

  state(tabId: string): BrowserVideoState {
    const r = this.recordings.get(tabId)
    const state = r?.state ?? { tabId, status: 'idle', durationMs: 0, width: 0, height: 0, frameCount: 0, bytes: 0, annotations: [], clips: [], audio: [], cameras: [], audioAssets: [...VIDEO_AUDIO_BUILTINS], previewReady: false }
    const now = this.now()
    const sourceTimeMs = r ? this.duration(r, now) : 0
    return structuredClone({ ...state, ...(r ? {
      durationMs: sourceTimeMs,
      timing: {
        clock: 'recording-monotonic' as const,
        observedAtMs: Math.round(now - r.clockOrigin),
        sourceTimeMs,
        revision: r.captureRevision,
        pixelTime: 'unknown' as const,
        ...(r.lastFrameTiming ? { lastFrame: r.lastFrameTiming } : {})
      }
    } : {}) })
  }

  preview(tabId: string): Uint8Array {
    const recording = this.recordings.get(tabId)
    recording?.validateSource()
    const data = recording?.preview
    if (!data) throw new LocalizedError('video.errors.renderFirst')
    return data
  }

  async inspect(tabId: string, input: BrowserVideoInspectionOptions, authorize: (source: VideoSourceBinding) => void, signal?: AbortSignal): Promise<PendingVideoInspection> {
    const options = videoInspectionSchema.parse(input)
    const recording = this.recordings.get(tabId)
    if (!recording?.source || !recording.frames.length) throw new Error('Inspect a non-empty retained recording')
    const assertCurrent = (): void => {
      if (signal?.aborted || recording.abort.signal.aborted || this.recordings.get(tabId) !== recording
        || recording.state.recordingId !== options.recordingId || recording.captureRevision !== options.expectedRevision
        || recording.state.status !== 'stopped') throw new Error('Video inspection was cancelled or its recording identity/revision changed')
      recording.validateSource()
      authorize(recording.source!)
    }
    assertCurrent()
    if (options.endMs > recording.elapsedMs) throw new Error('Inspection interval exceeds recording duration')
    const selected = selectVideoFrames(recording.frames, options.startMs, options.endMs, options.maxFrames)
    const report: VideoInspectionReport = {
      recordingId: options.recordingId, revision: options.expectedRevision,
      status: selected.frames.length ? 'sheet' : 'empty',
      interval: { startMs: options.startMs, endMs: options.endMs, inclusive: true },
      retainedFrames: selected.retained, selectedFrames: selected.frames.length, omittedFrames: selected.retained - selected.frames.length,
      sampling: 'retained-index-uniform', clock: 'recording-source', pixelTime: 'unknown',
      frames: selected.frames.map((frame, index) => ({ label: index + 1, sequence: frame.sequence, sourceTimeMs: frame.sourceTimeMs })),
      ...(selected.frames.length ? { image: { width: Math.min(selected.frames.length, VIDEO_INSPECTION_LIMITS.columns) * VIDEO_INSPECTION_LIMITS.tileWidth,
        height: Math.ceil(selected.frames.length / VIDEO_INSPECTION_LIMITS.columns) * (VIDEO_INSPECTION_LIMITS.tileHeight + VIDEO_INSPECTION_LIMITS.labelHeight), mimeType: 'image/png' as const } } : {}),
      notice: 'Only sampled retained source frames are shown. Omitted or uncaptured frames and capture gaps cannot establish that an event was absent. Source timestamps are not exact pixel times.'
    }
    let image: Uint8Array | undefined
    if (selected.frames.length) {
      if (!this.host.inspect) throw new Error('Video inspection is unavailable')
      image = await this.host.inspect(selected, signal ? AbortSignal.any([signal, recording.abort.signal]) : recording.abort.signal, assertCurrent)
    }
    assertCurrent()
    const pending: PendingVideoInspection = { report, image, assertCurrent, discard: () => { pending.image = undefined } }
    return pending
  }

  private duration(r: Recording, now = this.now()): number {
    return Math.min(VIDEO_LIMITS.durationMs, Math.round(r.elapsedMs + (r.state.status === 'recording' ? now - r.runningSince : 0)))
  }

  async manage(
    tabId: string,
    input: BrowserVideoOptions,
    capture: VideoCapture,
    validate: () => void,
    validateSource: () => void = validate,
    signal?: AbortSignal,
    source?: VideoSourceBinding,
    saveFile?: ExportFileWriter
  ): Promise<BrowserVideoState> {
    const options = videoOptionsSchema.parse(input)
    if (options.action === 'inspect') throw new Error('Use the video inspection operation')
    if (['recordingId', 'expectedRevision', 'startMs', 'endMs', 'maxFrames'].some(key => input[key as keyof BrowserVideoOptions] !== undefined)) throw new Error('Inspection arguments require inspect')
    if (options.action === 'get') { this.recordings.get(tabId)?.validateSource(); return this.state(tabId) }
    if (options.action === 'clear') { this.clear(tabId); return this.state(tabId) }
    let r = this.recordings.get(tabId)
    // An action asked for while the recording's own work runs, such as a pause during its first frame or an edit during
    // an export, waits for that work and then applies to the recording as it is by then, rather than being refused.
    const asked = r
    while (r?.busy) {
      await this.whenIdle(r, signal)
      if (signal?.aborted) throw new LocalizedError('video.errors.cancelled')
      r = this.recordings.get(tabId)
    }
    // One cleared meanwhile, or replaced by another recording of the tab, is not the recording the action was asked for.
    if (asked && r !== asked && options.action !== 'start') throw new LocalizedError('video.errors.cancelled')
    if (options.action === 'start') {
      if (r) throw new LocalizedError('video.errors.previousRecording')
      if (this.recordings.size >= VIDEO_LIMITS.recordings) throw new LocalizedError('video.errors.recordingCount')
      validate()
      const now = this.now()
      r = { state: { ...this.state(tabId), recordingId: randomUUID(), status: 'recording' }, frames: [], source: source ? Object.freeze({ ...source }) : undefined, audioAssets: new Map(), elapsedMs: 0, clockOrigin: now, runningSince: now, lastFrameAt: now, capture, validate, validateSource, captureRevision: 0, abort: new AbortController(), busy: false }
      this.recordings.set(tabId, r)
      this.holdBusy(r)
      this.host.changed()
      try {
        if (capture.prepare) {
          // A capture that cannot start leaves the recording paused, as one whose first frame fails.
          await capture.prepare().catch(() => undefined)
          r.clockOrigin = r.runningSince = r.lastFrameAt = this.now()
        }
        await this.sample(tabId, r)
      } finally { this.releaseBusy(r) }
      this.schedule(tabId, r)
      return this.state(tabId)
    }
    if (!r) throw new LocalizedError('video.errors.startFirst')
    validate()
    const recording = r
    const current = (): void => {
      if (this.recordings.get(tabId) !== recording || recording.abort.signal.aborted || signal?.aborted) throw new LocalizedError('video.errors.cancelled')
      recording.validateSource()
      validate()
    }
    if (options.action === 'pause' || options.action === 'stop') {
      if (options.action === 'pause' && r.state.status === 'stopped') throw new LocalizedError('video.errors.stoppedCannotResume')
      // A person's own pause or stop replaces why capture paused by itself; a limit that stopped it stays named.
      if (r.state.status !== 'stopped') r.state.notice = undefined
      const status = options.action === 'pause' ? 'paused' : 'stopped'
      // Asking again for the status it has changes nothing, so the revision, the preview and any inspection stay.
      if (r.state.status !== status) this.halt(r, status)
    } else if (options.action === 'resume') {
      if (r.state.status !== 'paused') throw new LocalizedError('video.errors.onlyPausedResume')
      if (r.elapsedMs >= VIDEO_LIMITS.durationMs || r.state.bytes >= VIDEO_LIMITS.bytes) throw new LocalizedError('video.errors.recordingLimit')
      validate()
      r.validateSource()
      // The capture of this call, which checks this call's authority while it starts the page's frames again.
      r.validate = validate
      capture.continueFrom?.(r.capture)
      if (capture.prepare) {
        this.holdBusy(r)
        try {
          await capture.prepare().catch(() => undefined)
          current()
        } catch (error) {
          capture.release?.()
          throw error
        } finally { this.releaseBusy(r) }
      }
      r.capture = capture
      r.captureRevision += 1
      r.runningSince = this.now()
      r.lastFrameAt = this.now()
      r.state.status = 'recording'
      r.state.notice = undefined
      this.schedule(tabId, r)
    } else if (options.action === 'import-audio') {
      current()
      if (r.state.status !== 'stopped') throw new LocalizedError('video.errors.stopBeforeImport')
      if (!options.audioPath || !options.audioProvenance) throw new Error('Audio import requires an absolute path and source/usage rights')
      if (!this.host.loadAudio) throw new Error('Audio import is unavailable')
      if (r.audioAssets.size >= VIDEO_AUDIO_LIMITS.assets) throw new LocalizedError('video.errors.audioAssetCount')
      this.holdBusy(r)
      try {
        const bytes = await this.host.loadAudio(options.audioPath, current)
        current()
        const asset = normalizeVideoAudioWav(bytes, issue => new LocalizedError(`video.errors.${issue}`))
        if (asset.data.byteLength + [...r.audioAssets.values()].reduce((sum, data) => sum + data.byteLength, 0) > VIDEO_AUDIO_LIMITS.totalBytes) throw new LocalizedError('video.errors.importedAudioTooLarge')
        current()
        const id = randomUUID()
        r.audioAssets.set(id, asset.data)
        r.state.audioAssets = [...(r.state.audioAssets ?? []), { id, name: options.audioName ?? `Imported audio ${r.audioAssets.size}`, durationMs: asset.durationMs, provenance: options.audioProvenance, builtin: false }]
      } finally { this.releaseBusy(r); this.host.changed() }
    } else if (options.action === 'remove-audio') {
      current()
      if (r.state.status !== 'stopped') throw new LocalizedError('video.errors.stopBeforeRemovingAudio')
      if (!options.assetId || !r.audioAssets.has(options.assetId)) throw new Error('Imported audio asset is unavailable')
      if (r.state.audio?.some(event => event.assetId === options.assetId)) throw new LocalizedError('video.errors.audioAssetInUse')
      r.audioAssets.delete(options.assetId)
      r.state.audioAssets = r.state.audioAssets?.filter(asset => asset.id !== options.assetId)
    } else if (options.action === 'edit') {
      r.validateSource()
      if (r.state.status !== 'stopped') throw new LocalizedError('video.errors.stopBeforeEditing')
      const annotations = options.annotations ?? r.state.annotations
      const clips = options.clips ?? r.state.clips
      validateVideoEdit(this.duration(r), annotations, clips, issue => new LocalizedError(`video.errors.${issue}`))
      const audio = options.audio ?? r.state.audio ?? []
      const cameras = options.cameras ?? r.state.cameras ?? []
      const duration = clips.length ? clips.reduce((sum, clip) => sum + clip.endMs - clip.startMs, 0) : this.duration(r)
      for (const event of audio) {
        const asset = r.state.audioAssets?.find(asset => asset.id === event.assetId)
        if (!asset) throw new LocalizedError('video.errors.audioAssetUnavailable')
        if (event.endMs > duration) throw new LocalizedError('video.errors.audioOutsideVideo')
        if (event.offsetMs >= asset.durationMs || (!event.loop && event.offsetMs + event.endMs - event.startMs > asset.durationMs + 0.01)) throw new LocalizedError('video.errors.audioExceedsAsset')
      }
      let previousEnd = 0
      for (const camera of cameras) {
        if (camera.startMs < previousEnd || camera.endMs > this.duration(r)) throw new LocalizedError('video.errors.camerasInvalid')
        previousEnd = camera.endMs
      }
      current()
      r.captureRevision += 1
      r.state.annotations = annotations
      r.state.clips = clips
      r.state.audio = audio
      r.state.cameras = cameras
      r.state.transition = options.transition ?? r.state.transition
      r.preview = undefined
      r.state.previewReady = false
      r.state.exported = undefined
    } else if (options.action === 'render' || options.action === 'export') {
      if (r.state.status !== 'stopped' || !r.frames.length || !r.elapsedMs) throw new LocalizedError('video.errors.exportEmpty')
      this.holdBusy(r)
      try {
        r.state.status = 'rendering'
        this.host.changed()
        current()
        const clips = r.state.clips.length ? r.state.clips : [{ startMs: 0, endMs: r.elapsedMs }]
        if (!r.preview) {
          const preview = await this.host.render({ width: r.state.width, height: r.state.height, annotations: r.state.annotations, audio: r.state.audio, cameras: r.state.cameras, transition: r.state.transition, durationMs: r.elapsedMs, clips }, r.frames, signal ? AbortSignal.any([r.abort.signal, signal]) : r.abort.signal, current, [...r.audioAssets].filter(([id]) => r.state.audio?.some(event => event.assetId === id)).map(([id, data]) => ({ id, data })))
          current()
          r.preview = preview
        }
        current()
        r.state.previewReady = true
        if (options.action === 'export') {
          const saved = await this.host.save(r.preview, current, saveFile)
          current()
          if (saved) r.state.exported = { ...saved, bytes: r.preview.byteLength, mimeType: 'video/webm', codec: 'vp9', ...(r.state.audio?.length ? { audioCodec: 'opus' as const } : {}), durationMs: clips.reduce((sum, clip) => sum + clip.endMs - clip.startMs, 0) }
        }
      } finally {
        this.releaseBusy(r)
        r.state.status = 'stopped'
        this.host.changed()
      }
    }
    this.host.changed()
    return this.state(tabId)
  }

  private schedule(tabId: string, r: Recording): void {
    if (r.state.status !== 'recording' || this.recordings.get(tabId) !== r || r.timer || r.pending) return
    // Samples keep a fixed cadence, so neither the time a capture takes nor a late timer lowers the rate; a sample due
    // more than one interval ago, as after a long capture, starts the cadence again from now instead of a burst.
    const interval = 1000 / VIDEO_LIMITS.framesPerSecond
    const now = this.now()
    const due = (r.sampleDueAt ?? now) + interval
    r.sampleDueAt = due < now - interval ? now : due
    const delay = Math.max(0, r.sampleDueAt - now)
    r.timer = setTimeout(() => {
      r.timer = undefined
      r.pending = this.sample(tabId, r).finally(() => { r.pending = undefined; this.schedule(tabId, r) })
    }, delay)
    r.timer.unref?.()
  }

  /** Marks the recording's own work as running, so actions asked for meanwhile wait for it. */
  private holdBusy(r: Recording): void {
    r.busy = true
    r.idle = new Promise<void>(resolve => { r.endBusy = resolve })
  }

  /** Waits for the recording's own work to end, or for the caller to cancel. */
  private async whenIdle(r: Recording, signal?: AbortSignal): Promise<void> {
    if (!signal) return r.idle
    if (signal.aborted) return
    let stop!: () => void
    const cancelled = new Promise<void>(resolve => { stop = resolve })
    signal.addEventListener('abort', stop, { once: true })
    try {
      await Promise.race([r.idle, cancelled])
    } finally { signal.removeEventListener('abort', stop) }
  }

  /** Ends that work and lets the actions waiting for it go on. */
  private releaseBusy(r: Recording): void {
    r.busy = false
    const end = r.endBusy
    r.idle = r.endBusy = undefined
    end?.()
  }

  private async sample(tabId: string, r: Recording): Promise<void> {
    let timeout: ReturnType<typeof setTimeout> | undefined
    const revision = r.captureRevision
    const startedAt = this.now()
    r.sampleDueAt ??= startedAt
    const timeMs = this.duration(r, startedAt)
    try {
      r.validateSource()
      r.validate()
      if (this.now() - r.lastFrameAt > 3000) { this.pauseAtLastFrame(r, VIDEO_RECORDING_NOTICES.gap); return }
      if (timeMs >= VIDEO_LIMITS.durationMs) { this.halt(r, 'stopped', VIDEO_RECORDING_NOTICES.durationLimit); return }
      const frame = await Promise.race([r.capture(), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Capture timeout')), 3000) })])
      const completedAt = this.now()
      if (this.recordings.get(tabId) !== r || r.state.status !== 'recording' || revision !== r.captureRevision) return
      r.validateSource()
      r.validate()
      if (!frame) return
      if (frame === 'unchanged') {
        // A still page repeats its last frame, sharing its bytes, so a sample costs no memory and the recording its time.
        const last = r.frames.at(-1)
        if (!last) return
        r.lastFrameAt = this.now()
        r.frames.push(Object.freeze({ ...last, timeMs }))
        r.lastFrameTiming = this.frameTiming(r, startedAt, completedAt, revision)
        r.state.frameCount = r.frames.length
        return
      }
      if (r.state.bytes + frame.data.byteLength > VIDEO_LIMITS.bytes) { this.halt(r, 'stopped', VIDEO_RECORDING_NOTICES.sizeLimit); return }
      if (!frame.data.byteLength || !frame.width || !frame.height) throw new Error('Empty frame')
      // Frames keep the recording's size, the first frame's; another size is a viewport that changed.
      const resized = Math.abs(frame.width - r.state.width) > VIDEO_SIZE_ROUNDING_PX || Math.abs(frame.height - r.state.height) > VIDEO_SIZE_ROUNDING_PX
      if (r.frames.length && resized) throw new Error('Viewport changed')
      r.lastFrameAt = this.now()
      if (!r.frames.length) Object.assign(r.state, { width: frame.width, height: frame.height })
      r.frames.push(Object.freeze({ timeMs: r.frames.length ? timeMs : 0, data: Uint8Array.from(frame.data), key: frame.key, codec: frame.codec }))
      r.lastFrameTiming = this.frameTiming(r, startedAt, completedAt, revision)
      Object.assign(r.state, { frameCount: r.frames.length, bytes: r.state.bytes + frame.data.byteLength })
      if (r.frames.length % VIDEO_LIMITS.framesPerSecond === 0) this.host.changed()
    } catch {
      if (this.recordings.get(tabId) === r && r.state.status === 'recording' && revision === r.captureRevision) this.pauseAtLastFrame(r, VIDEO_RECORDING_NOTICES.conditions)
    } finally { if (timeout) clearTimeout(timeout) }
  }

  /** When the newest retained frame was taken, a new one or a repeat, against the recording's clock. */
  private frameTiming(r: Recording, startedAt: number, completedAt: number, revision: number): NonNullable<VideoTimingObservation['lastFrame']> {
    return {
      sequence: r.frames.length,
      sourceTimeMs: r.frames.at(-1)!.timeMs,
      captureStartedAtMs: Math.round(startedAt - r.clockOrigin),
      captureCompletedAtMs: Math.round(completedAt - r.clockOrigin),
      revision
    }
  }

  private pauseAtLastFrame(r: Recording, notice: string): void {
    // No multi-second stale-frame tail when capture stalls or the machine sleeps.
    r.elapsedMs = Math.min(this.duration(r), (r.frames.at(-1)?.timeMs ?? 0) + 1000 / VIDEO_LIMITS.framesPerSecond)
    r.runningSince = this.now()
    this.halt(r, 'paused', notice)
  }

  pauseAll(notice: string): void {
    for (const r of this.recordings.values()) {
      if (r.state.status === 'recording') this.pauseAtLastFrame(r, notice)
    }
  }

  private halt(r: Recording, status: 'paused' | 'stopped', notice?: string): void {
    r.captureRevision += 1
    r.elapsedMs = this.duration(r)
    r.state.durationMs = r.elapsedMs
    r.state.status = status
    if (notice) r.state.notice = notice
    if (r.timer) clearTimeout(r.timer)
    r.timer = undefined
    r.sampleDueAt = undefined
    r.capture.release?.()
    this.host.changed()
  }

  clear(tabId: string): void {
    const r = this.recordings.get(tabId)
    if (!r) return
    this.recordings.delete(tabId)
    // Actions waiting for its work stop waiting at once, while the work it cancels ends by itself.
    this.releaseBusy(r)
    if (r.timer) clearTimeout(r.timer)
    r.capture.release?.()
    r.abort.abort()
    r.frames.length = 0
    r.audioAssets.clear()
    r.preview = undefined
    this.host.changed()
  }

  destroy(): void { for (const id of this.recordings.keys()) this.clear(id) }
}
