import { VIDEO_ENCODING, VIDEO_LIMITS, type EncodedVideoFrame } from '../../../shared/video.js'

/** How often a picture that stays is encoded again, so the encoder spends its bits on making it sharp. */
const SETTLING_FRAMES = 4
/** An encoder that keeps a frame back this long, as some hardware ones do, is told to finish it. */
const OUTPUT_WAIT_MS = 100

let encoder: VideoEncoder | undefined
let codec = ''
let color = ''
let softwareColors = false
let width = 0
let height = 0
let failure: unknown
let track: MediaStreamVideoTrack | undefined
/** The newest frame of the tab, when it came, and whether it was encoded. */
let latest: { frame: VideoFrame; at: number; taken: boolean } | undefined
/** The picture encoded last, encoded again while it stays. */
let shown: VideoFrame | undefined
let settling = 0
let framesSinceKey = 0
let lastTimestamp = 0
let flushEveryFrame = false
let output: { data: Uint8Array; key: boolean } | undefined
let outputReady: (() => void) | undefined
let canvas: OffscreenCanvas | undefined

function toBase64(data: Uint8Array): string {
  let binary = ''
  for (let index = 0; index < data.length; index += 8192) binary += String.fromCharCode(...data.subarray(index, index + 8192))
  return btoa(binary)
}

/**
 * Without a GPU, Chromium converts a tab's pixels with the BT.601 matrix but names BT.709, which would shift every
 * color; this gives the frame its true name.
 */
async function withTrueColors(frame: VideoFrame): Promise<VideoFrame> {
  const { format, codedWidth, codedHeight, visibleRect, timestamp } = frame
  if (!softwareColors || !format || !visibleRect) return frame.clone()
  const pixels = new Uint8Array(frame.allocationSize())
  const layout = await frame.copyTo(pixels)
  return new VideoFrame(pixels, {
    format, timestamp, layout, codedWidth: visibleRect.width || codedWidth, codedHeight: visibleRect.height || codedHeight,
    colorSpace: { ...frame.colorSpace.toJSON(), matrix: 'smpte170m' }
  })
}

/** The picture at the recording's size, as a frame of its own. */
function fitted(picture: VideoFrame | ImageBitmap): VideoFrame {
  if (picture instanceof VideoFrame && picture.codedWidth === width && picture.codedHeight === height
    && picture.displayWidth === width && picture.displayHeight === height) return picture.clone()
  canvas ??= new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('The recording canvas is unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, width, height)
  return new VideoFrame(canvas, { timestamp: 0 })
}

/** Encodes one picture and waits for its bytes; each picture gives exactly one encoded frame. */
async function encode(picture: VideoFrame, key: boolean): Promise<EncodedVideoFrame> {
  if (!encoder || failure) throw new Error(`Video encoding failed: ${String(failure ?? 'not started')}`)
  lastTimestamp = Math.max(lastTimestamp + 1, Math.round(performance.now() * 1000))
  // The color space is written with key frames only, so a picture in another one starts anew.
  const pictureColor = JSON.stringify(picture.colorSpace.toJSON())
  const keyFrame = key || pictureColor !== color || framesSinceKey >= VIDEO_ENCODING.keyFrameInterval
  color = pictureColor
  framesSinceKey = keyFrame ? 1 : framesSinceKey + 1
  const frame = new VideoFrame(picture, { timestamp: lastTimestamp })
  output = undefined
  const ready = new Promise<void>(resolve => { outputReady = resolve })
  try {
    encoder.encode(frame, { keyFrame })
  } finally { frame.close() }
  if (!flushEveryFrame) {
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([ready, new Promise<void>(resolve => { timer = setTimeout(resolve, OUTPUT_WAIT_MS) })])
    clearTimeout(timer)
  }
  if (!output) {
    const waited = performance.now()
    await encoder.flush()
    // A busy computer can be this late once; an encoder that only answers a flush is flushed for every frame.
    flushEveryFrame ||= performance.now() - waited < OUTPUT_WAIT_MS / 4
  }
  const encoded = output as { data: Uint8Array; key: boolean } | undefined
  if (!encoded || failure) throw new Error(`Video encoding failed: ${String(failure ?? 'no output')}`)
  output = undefined
  return { data: toBase64(encoded.data), key: encoded.key, codec }
}

async function encodeNew(picture: VideoFrame | ImageBitmap, key: boolean): Promise<EncodedVideoFrame> {
  const next = fitted(picture)
  shown?.close()
  shown = next
  settling = SETTLING_FRAMES
  return await encode(next, key)
}

async function readTrack(source: MediaStreamVideoTrack): Promise<void> {
  const reader = new MediaStreamTrackProcessor({ track: source, maxBufferSize: 1 }).readable.getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done || !value) break
    latest?.frame.close()
    latest = { frame: value, at: Date.now(), taken: false }
  }
}

const api = {
  /** Starts the encoder for frames of this size, with the first codec this computer encodes; noGpu says Chromium draws without a GPU. */
  async begin(frameWidth: number, frameHeight: number, noGpu: boolean): Promise<void> {
    if (encoder || !frameWidth || !frameHeight || frameWidth > VIDEO_LIMITS.width || frameHeight > VIDEO_LIMITS.height) {
      throw new Error('Invalid recording size')
    }
    width = frameWidth
    height = frameHeight
    softwareColors = noGpu
    for (const candidate of VIDEO_ENCODING.codecs) {
      const config: VideoEncoderConfig = {
        codec: candidate, width, height, bitrate: VIDEO_ENCODING.bitrate, framerate: VIDEO_LIMITS.framesPerSecond, latencyMode: 'realtime',
        // Parameter sets travel in each key frame, so a recording resumed with a new encoder decodes as one stream.
        ...(candidate.startsWith('avc1') ? { avc: { format: 'annexb' as const } } : {})
      }
      if (!(await VideoEncoder.isConfigSupported(config)).supported) continue
      codec = candidate
      encoder = new VideoEncoder({
        output: chunk => {
          const data = new Uint8Array(chunk.byteLength)
          chunk.copyTo(data)
          output = { data, key: chunk.type === 'key' }
          outputReady?.()
        },
        error: error => { failure = error; outputReady?.() }
      })
      encoder.configure(config)
      return
    }
    throw new Error('This computer encodes no supported video format')
  },
  /** Starts receiving the tab's frames as Chromium draws them. */
  async listen(): Promise<void> {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      audio: false,
      video: {
        width: { max: VIDEO_LIMITS.width }, height: { max: VIDEO_LIMITS.height },
        frameRate: { max: VIDEO_LIMITS.framesPerSecond }, cursor: 'never'
      } as MediaTrackConstraints
    })
    track = stream.getVideoTracks()[0] as MediaStreamVideoTrack | undefined
    if (!track) throw new Error('The tab gives no video')
    void readTrack(track).catch(() => undefined)
  },
  /**
   * Encodes the tab's newest frame that came at or after `since` and was not taken yet. Without one, a picture that
   * stays is encoded a few more times while `still`, and then there is nothing to add: null. 'ended' says that
   * Chromium stopped sending the tab's frames.
   */
  async take(since: number, still: boolean, key: boolean): Promise<EncodedVideoFrame | 'ended' | null> {
    if (track?.readyState !== 'live') return 'ended'
    if (latest && !latest.taken && latest.at >= since) {
      latest.taken = true
      // The next frame closes this one, also while its pixels are read.
      const held = latest.frame.clone()
      try {
        const frame = await withTrueColors(held)
        try { return await encodeNew(frame, key) } finally { frame.close() }
      } finally { held.close() }
    }
    if (!still || !shown || settling <= 0) return null
    settling -= 1
    return await encode(shown, key)
  },
  /** Encodes a picture of the tab, for one Chromium does not draw. */
  async picture(url: string, key: boolean): Promise<EncodedVideoFrame> {
    const image = new Image()
    image.src = url
    await image.decode()
    const bitmap = await createImageBitmap(image)
    try { return await encodeNew(bitmap, key) } finally { bitmap.close() }
  }
}
Object.assign(window, { hronautVideoRecorder: api })
export type VideoRecorderPage = typeof api
