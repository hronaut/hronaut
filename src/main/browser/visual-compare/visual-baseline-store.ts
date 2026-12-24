import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BrowserSavedVisualBaseline } from '../../../shared/types.js'
import { isUuidV7 } from '../../uuid-v7.js'

export const MAX_VISUAL_BASELINES_PER_WORKSPACE = 50
const BASELINE_FILE = 'baseline.json'
const TEMPORARY = '.tmp'

/** A baseline and the PNG of each of its parts, from the top of the page. */
export interface StoredVisualBaseline {
  baseline: BrowserSavedVisualBaseline
  images: Buffer[]
}

function root(profilePath: string): string {
  return join(profilePath, 'visual-baselines')
}

function workspaceDirectory(profilePath: string, workspaceId: string): string {
  if (!isUuidV7(workspaceId)) throw new Error('Visual baselines need a workspace')
  return join(root(profilePath), workspaceId.toLowerCase())
}

/** A baseline's folder is named after a hash, so that any name is a safe one on every file system. */
function folderName(name: string): string {
  return createHash('sha256').update(name).digest('hex').slice(0, 32)
}

async function entries(path: string): Promise<string[]> {
  try {
    return await readdir(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function readBaseline(directory: string): Promise<BrowserSavedVisualBaseline | undefined> {
  try {
    return JSON.parse(await readFile(join(directory, BASELINE_FILE), 'utf8')) as BrowserSavedVisualBaseline
  } catch (error) {
    // A folder without a readable description is one a crash left behind: it counts as no baseline, and saving replaces it.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return undefined
    throw error
  }
}

/** The workspace's saved baselines by name. */
export async function listVisualBaselines(profilePath: string, workspaceId: string): Promise<BrowserSavedVisualBaseline[]> {
  const directory = workspaceDirectory(profilePath, workspaceId)
  const folders = (await entries(directory)).filter(name => !name.endsWith(TEMPORARY))
  const baselines = await Promise.all(folders.map(folder => readBaseline(join(directory, folder))))
  return baselines.filter(baseline => baseline !== undefined).sort((left, right) => left.name.localeCompare(right.name))
}

export async function readVisualBaseline(profilePath: string, workspaceId: string, name: string): Promise<StoredVisualBaseline | undefined> {
  const directory = join(workspaceDirectory(profilePath, workspaceId), folderName(name))
  const baseline = await readBaseline(directory)
  if (!baseline) return undefined
  const images = await Promise.all(baseline.parts.map((_part, index) => readFile(join(directory, `${index}.png`))))
  return { baseline, images }
}

/**
 * Saves the baseline under its name in place of an earlier one. It is written beside it first, so that a failed save
 * leaves the earlier one.
 */
export async function saveVisualBaseline(profilePath: string, workspaceId: string, stored: StoredVisualBaseline): Promise<void> {
  const directory = workspaceDirectory(profilePath, workspaceId)
  const saved = await listVisualBaselines(profilePath, workspaceId)
  if (saved.length >= MAX_VISUAL_BASELINES_PER_WORKSPACE && !saved.some(({ name }) => name === stored.baseline.name)) {
    throw new Error(`This workspace already has ${MAX_VISUAL_BASELINES_PER_WORKSPACE} saved visual baselines; clear one by its name first`)
  }
  const target = join(directory, folderName(stored.baseline.name))
  const temporary = join(directory, `${randomUUID()}${TEMPORARY}`)
  try {
    await mkdir(temporary, { recursive: true, mode: 0o700 })
    await Promise.all(stored.images.map((image, index) => writeFile(join(temporary, `${index}.png`), image, { mode: 0o600 })))
    await writeFile(join(temporary, BASELINE_FILE), JSON.stringify(stored.baseline), { mode: 0o600 })
    await rm(target, { recursive: true, force: true })
    await rename(temporary, target)
  } finally {
    await rm(temporary, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Deletes one saved baseline and tells whether there was one. */
export async function removeVisualBaseline(profilePath: string, workspaceId: string, name: string): Promise<boolean> {
  const directory = join(workspaceDirectory(profilePath, workspaceId), folderName(name))
  const existed = await readBaseline(directory) !== undefined
  await rm(directory, { recursive: true, force: true })
  return existed
}

/** Deletes the baselines of a workspace that is gone for good. */
export async function forgetWorkspaceVisualBaselines(profilePath: string, workspaceId: string): Promise<void> {
  try {
    await rm(workspaceDirectory(profilePath, workspaceId), { recursive: true, force: true })
  } catch (error) {
    console.error('[visual-compare] Failed to delete the visual baselines of a removed workspace:', error)
  }
}

/**
 * Deletes the baselines of every workspace that is neither open nor archived, which a failed deletion or a crash can
 * leave behind. `currentWorkspaces` gives null once the workspaces are gone, which deletes nothing.
 */
export async function forgetRemovedWorkspacesVisualBaselines(
  profilePath: string, currentWorkspaces: () => Iterable<string> | null
): Promise<void> {
  try {
    const folders = (await entries(root(profilePath))).filter(isUuidV7)
    const current = currentWorkspaces()
    if (!current) return
    const kept = new Set([...current].map(id => id.toLowerCase()))
    for (const folder of folders) if (!kept.has(folder)) await forgetWorkspaceVisualBaselines(profilePath, folder)
  } catch (error) {
    console.error('[visual-compare] Failed to delete the visual baselines of removed workspaces:', error)
  }
}
