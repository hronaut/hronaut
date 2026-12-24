import { expect, it } from 'vitest'
import { videoChunkBatches, videoChunkIds, videoChunksFor } from '../src/main/browser/video-chunks.js'
import type { VideoFrame } from '../src/shared/video.js'

const distinct = (key: boolean, bytes = 1): VideoFrame => ({ timeMs: 0, data: new Uint8Array(bytes), key, codec: 'vp8' })
const [first, second, third, fourth, fifth] = [distinct(true), distinct(false), distinct(false), distinct(true), distinct(false)]
// A still page repeats its second frame twice.
const frames = [first!, second!, second!, second!, third!, fourth!, fifth!]

it('numbers the distinct frames, which repeats share', () => {
  expect(videoChunkIds(frames)).toEqual([0, 1, 1, 1, 2, 3, 4])
})

it('takes each wanted frame with those it decodes from, once and in order', () => {
  const ids = videoChunkIds(frames)
  const wanted = (...chunks: number[]) => videoChunksFor(frames, ids, new Set(chunks)).map(chunk => chunk.id)
  expect(wanted(4)).toEqual([3, 4])
  expect(wanted(4, 1)).toEqual([0, 1, 3, 4])
  expect(wanted(0, 1, 2)).toEqual([0, 1, 2])
  expect(wanted()).toEqual([])
})

it('sends the frames in messages of a few megabytes', () => {
  const large = [distinct(true, 1_500_000), distinct(false, 1_500_000), distinct(false, 10)]
  const batches = [...videoChunkBatches(videoChunksFor(large, videoChunkIds(large), new Set([2])))]
  expect(batches.map(batch => batch.map(chunk => chunk.id))).toEqual([[0, 1], [2]])
  expect(Buffer.from(batches[1]![0]!.data, 'base64')).toHaveLength(10)
})
