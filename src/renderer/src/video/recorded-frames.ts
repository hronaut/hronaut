import type { VideoChunk } from '../../../shared/video.js'

/** How many frames the decoder works on ahead of the one shown; it holds each as an uncompressed picture. */
const DECODE_AHEAD = 6
/** A decoder that shows nothing for this long gets the next frame, in case it waits for one. */
const OUTPUT_WAIT_MS = 100

/**
 * Decodes a recording's frames in order, from the key frame before each one asked for. Chunks may leave gaps, each
 * ending at a key frame.
 */
export class RecordedFrames {
  private readonly chunks: VideoChunk[] = []
  private readonly ready: VideoFrame[] = []
  private decoder: VideoDecoder | undefined
  private failure: unknown
  private wake: (() => void) | undefined
  private codec = ''
  private next = 0
  private pending = 0
  private flushed = false
  private shown: VideoFrame | undefined

  add(chunks: readonly VideoChunk[]): void { this.chunks.push(...chunks) }

  /** The decoded frame of the chunk with this id; ids only grow from call to call. It stays valid until the next call. */
  async at(id: number): Promise<VideoFrame> {
    if (this.shown?.timestamp === id) return this.shown
    this.skipTo(id)
    for (;;) {
      if (this.failure) throw new Error(`Recorded video could not be decoded: ${String(this.failure)}`)
      const frame = this.ready.shift()
      if (frame) {
        this.pending -= 1
        if (frame.timestamp < id) { frame.close(); continue }
        if (frame.timestamp > id) { frame.close(); throw new Error('Recorded frame is unavailable') }
        this.shown?.close()
        this.shown = frame
        this.feedAhead()
        return frame
      }
      const fed = this.feedAhead()
      if (await this.output()) continue
      if (fed || this.feed()) continue
      if (this.flushed || !this.decoder) throw new Error('Recorded frame is unavailable')
      this.flushed = true
      await this.decoder.flush()
    }
  }

  close(): void {
    for (const frame of this.ready.splice(0)) frame.close()
    this.shown?.close()
    this.shown = undefined
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close()
  }

  /** Goes on from the last key frame at or before the id when the ones until there are not needed. */
  private skipTo(id: number): void {
    for (let index = this.chunks.length - 1; index > this.next; index -= 1) {
      const chunk = this.chunks[index]!
      if (chunk.id > id || !chunk.key) continue
      this.next = index
      return
    }
  }

  private feedAhead(): boolean {
    let fed = false
    while (this.pending < DECODE_AHEAD && this.feed()) fed = true
    return fed
  }

  /** Gives the decoder the next chunk; false when it has them all, or first has to finish those of another codec. */
  private feed(): boolean {
    const chunk = this.chunks[this.next]
    if (!chunk) return false
    if (!this.decoder || chunk.codec !== this.codec || this.flushed) {
      if (!chunk.key) throw new Error('Recorded frame is unavailable')
      if (this.decoder && !this.flushed) return false
      this.decoder ??= new VideoDecoder({
        output: frame => { this.ready.push(frame); this.wake?.() },
        error: error => { this.failure = error; this.wake?.() }
      })
      if (chunk.codec !== this.codec) this.decoder.configure({ codec: chunk.codec, optimizeForLatency: true })
      this.codec = chunk.codec
      this.flushed = false
    }
    this.next += 1
    this.pending += 1
    this.decoder.decode(new EncodedVideoChunk({
      type: chunk.key ? 'key' : 'delta', timestamp: chunk.id, data: Uint8Array.from(atob(chunk.data), character => character.charCodeAt(0))
    }))
    // Each chunk is decoded once, so its bytes go.
    chunk.data = ''
    return true
  }

  private async output(): Promise<boolean> {
    if (this.ready.length || this.failure) return true
    let timer: ReturnType<typeof setTimeout> | undefined
    await new Promise<void>(resolve => {
      this.wake = resolve
      timer = setTimeout(resolve, OUTPUT_WAIT_MS)
    })
    clearTimeout(timer)
    this.wake = undefined
    return this.ready.length > 0 || !!this.failure
  }
}
