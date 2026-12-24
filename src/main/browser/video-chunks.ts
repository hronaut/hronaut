import type { VideoChunk, VideoFrame } from '../../shared/video.js'

/** How many encoded bytes go to a hidden page in one message. */
const BATCH_BYTES = 2 * 1024 * 1024

/** The chunk each frame of the recording shows: its number among the distinct encoded frames, which repeats share. */
export function videoChunkIds(frames: readonly VideoFrame[]): number[] {
  let id = -1
  let data: Uint8Array | undefined
  return frames.map(frame => {
    if (frame.data !== data) {
      id += 1
      data = frame.data
    }
    return id
  })
}

/** The recording's distinct encoded frames that showing these chunks decodes: each one and those from its key frame on. */
export function videoChunksFor(frames: readonly VideoFrame[], ids: readonly number[], wanted: ReadonlySet<number>): (VideoFrame & { id: number })[] {
  const distinct: (VideoFrame & { id: number })[] = []
  frames.forEach((frame, index) => { if (ids[index] === distinct.length) distinct.push({ ...frame, id: ids[index]! }) })
  const needed = new Set<number>()
  for (const id of wanted) {
    for (let index = id; index >= 0 && !needed.has(index); index -= 1) {
      needed.add(index)
      if (distinct[index]?.key) break
    }
  }
  return distinct.filter(chunk => needed.has(chunk.id))
}

/** The chunks as messages to a hidden page, a few megabytes each. */
export function* videoChunkBatches(chunks: readonly (VideoFrame & { id: number })[]): Generator<VideoChunk[]> {
  let batch: VideoChunk[] = []
  let bytes = 0
  for (const { id, key, codec, data } of chunks) {
    batch.push({ id, key, codec, data: Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64') })
    bytes += data.byteLength
    if (bytes < BATCH_BYTES) continue
    yield batch
    batch = []
    bytes = 0
  }
  if (batch.length) yield batch
}
