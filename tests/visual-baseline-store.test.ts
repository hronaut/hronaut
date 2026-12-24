import { mkdtemp, mkdir, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  forgetRemovedWorkspacesVisualBaselines, forgetWorkspaceVisualBaselines, listVisualBaselines, MAX_VISUAL_BASELINES_PER_WORKSPACE,
  readVisualBaseline, removeVisualBaseline, saveVisualBaseline, type StoredVisualBaseline
} from '../src/main/browser/visual-compare/visual-baseline-store.js'

const first = '01912345-6789-7abc-8def-0123456789ab'
const second = '01912345-6789-7abc-8def-0123456789ac'
let profile = ''

beforeEach(async () => { profile = await mkdtemp(join(tmpdir(), 'visual-baselines-')) })
afterEach(async () => { await rm(profile, { recursive: true, force: true }) })

function stored(name: string, ...images: string[]): StoredVisualBaseline {
  return {
    baseline: {
      name, capturedAt: '2026-12-24T00:00:00.000Z', url: 'https://example.test/', width: 10, height: 10 * images.length,
      parts: images.map(() => 10), scope: { kind: 'viewport' }
    },
    images: images.map(image => Buffer.from(image))
  }
}

it('keeps each workspace\'s baselines by any name, and replaces one saved under the same name', async () => {
  const name = '../../Главная: "cart" / step 1?'
  await saveVisualBaseline(profile, first, stored(name, 'one', 'two', 'three'))
  await saveVisualBaseline(profile, first, stored(name, 'four'))
  await saveVisualBaseline(profile, first, stored('another', 'five'))
  expect((await listVisualBaselines(profile, first)).map(baseline => baseline.name).sort()).toEqual([name, 'another'].sort())
  expect((await readVisualBaseline(profile, first, name))?.images.map(String)).toEqual(['four'])
  expect(await readVisualBaseline(profile, second, name)).toBeUndefined()
  expect(await listVisualBaselines(profile, second)).toEqual([])
  expect(await readdir(join(profile, 'visual-baselines'))).toEqual([first])
  expect(await removeVisualBaseline(profile, first, name)).toBe(true)
  expect(await removeVisualBaseline(profile, first, name)).toBe(false)
})

it('refuses one baseline too many, but not a new one under a saved name', async () => {
  for (let index = 0; index < MAX_VISUAL_BASELINES_PER_WORKSPACE; index += 1) await saveVisualBaseline(profile, first, stored(`page ${index}`, 'x'))
  await expect(saveVisualBaseline(profile, first, stored('one more', 'x'))).rejects.toThrow('clear one')
  await saveVisualBaseline(profile, first, stored('page 3', 'new'))
  expect((await readVisualBaseline(profile, first, 'page 3'))?.images.map(String)).toEqual(['new'])
})

it('treats a folder a crash left without its description as no baseline', async () => {
  await mkdir(join(profile, 'visual-baselines', first, 'left-behind.tmp'), { recursive: true })
  await mkdir(join(profile, 'visual-baselines', first, 'broken'))
  expect(await listVisualBaselines(profile, first)).toEqual([])
})

it('deletes the baselines of workspaces that are gone, and none while the workspaces are unknown', async () => {
  await saveVisualBaseline(profile, first, stored('kept', 'x'))
  await saveVisualBaseline(profile, second, stored('gone', 'x'))
  await forgetRemovedWorkspacesVisualBaselines(profile, () => null)
  expect(await listVisualBaselines(profile, second)).toHaveLength(1)
  await forgetRemovedWorkspacesVisualBaselines(profile, () => [first])
  expect(await listVisualBaselines(profile, second)).toEqual([])
  expect(await listVisualBaselines(profile, first)).toHaveLength(1)
  await forgetWorkspaceVisualBaselines(profile, first)
  expect(await listVisualBaselines(profile, first)).toEqual([])
})

it('refuses a workspace id that is not one', async () => {
  await expect(listVisualBaselines(profile, '../..')).rejects.toThrow('workspace')
})
