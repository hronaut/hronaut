import { VIDEO_INSPECTION_LIMITS as LIMITS } from '../../shared/video-inspection.js'
import type { VideoFrame } from '../../shared/video.js'
import { videoChunkIds, videoChunksFor } from './video-chunks.js'

export interface SelectedVideoFrame {
  /** The encoded frame it shows, by its number among the recording's distinct ones. */
  readonly chunk: number
  readonly sequence: number
  readonly sourceTimeMs: number
}
/** The frames to show and every encoded frame that decoding them takes. */
export interface VideoFrameSelection {
  readonly frames: readonly SelectedVideoFrame[]
  readonly chunks: readonly (VideoFrame & { id: number })[]
}

/** Selection retains references only to recorder-owned frames. Never accepts a caller-supplied pixel source. */
export function selectVideoFrames(frames: readonly VideoFrame[], startMs: number, endMs: number, maxFrames: number): VideoFrameSelection & { retained: number } {
  const ids = videoChunkIds(frames)
  const eligible = frames.map((frame, index) => ({ timeMs: frame.timeMs, chunk: ids[index]!, sequence: index + 1 }))
    .filter(({ timeMs }) => timeMs >= startMs && timeMs <= endMs)
  const count = Math.min(eligible.length, maxFrames)
  const selected = Array.from({ length: count }, (_, index) => {
    const { timeMs, chunk, sequence } = eligible[count === 1 ? Math.floor((eligible.length - 1) / 2) : Math.floor(index * (eligible.length - 1) / (count - 1))]!
    return Object.freeze({ chunk, sequence, sourceTimeMs: timeMs })
  })
  const chunks = videoChunksFor(frames, ids, new Set(selected.map(frame => frame.chunk)))
  if (chunks.reduce((sum, chunk) => sum + chunk.data.byteLength, 0) > LIMITS.selectedBytes) {
    throw new Error('Selected frames exceed 48 MiB; narrow the interval or request fewer frames')
  }
  return { retained: eligible.length, frames: selected, chunks }
}
