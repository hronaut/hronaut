import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { z } from 'zod'
import type { WorkspaceCookie } from '../workspace-copy/cookies.js'

const MAX_FILE_BYTES = 16 * 1024 * 1024
const READ_TIMEOUT_MS = 5_000
const SAME_SITE = { Strict: 'strict', Lax: 'lax', None: 'no_restriction' } as const

const storageStateSchema = z.object({
  cookies: z.array(z.object({
    name: z.string(),
    value: z.string(),
    domain: z.string().min(1),
    path: z.string().startsWith('/'),
    expires: z.number().default(-1),
    httpOnly: z.boolean().default(false),
    secure: z.boolean().default(false),
    sameSite: z.enum(['Strict', 'Lax', 'None']).optional(),
    partitionKey: z.string().optional(),
    _crHasCrossSiteAncestor: z.boolean().optional()
  })).default([]),
  origins: z.array(z.object({
    origin: z.string(),
    localStorage: z.array(z.object({ name: z.string(), value: z.string() })).default([]),
    indexedDB: z.array(z.unknown()).optional()
  })).default([])
}).refine(state => state.cookies.length + state.origins.length > 0)

export interface StorageState {
  cookies: WorkspaceCookie[]
  origins: Array<{ origin: string; localStorage: Array<[string, string]>; hasDatabases: boolean }>
}

/** Its message never names the path or repeats the content, which holds sign-ins. */
class StorageStateProblem extends Error {}

/** Reads what Playwright's `storageState({ path })` saved: cookies, and local storage by origin. */
export async function readStorageStateFile(path: string): Promise<StorageState> {
  if (!isAbsolute(path)) throw new StorageStateProblem('The file path must be absolute.')
  let timer: NodeJS.Timeout | undefined
  try {
    const text = await Promise.race([readBoundedText(path), new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new StorageStateProblem('The file could not be read in time, so nothing was loaded.')), READ_TIMEOUT_MS)
    })])
    return parseStorageState(text)
  } catch (error) {
    // Errors from the filesystem itself name the path.
    throw error instanceof StorageStateProblem ? error : new StorageStateProblem('The file cannot be read.')
  } finally {
    clearTimeout(timer)
  }
}

async function readBoundedText(path: string): Promise<string> {
  // Non-blocking where the platform has it, so a pipe cannot hold the read open.
  const handle = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))
  try {
    const info = await handle.stat()
    if (!info.isFile()) throw new StorageStateProblem('The path is not a regular file.')
    if (info.size > MAX_FILE_BYTES) throw new StorageStateProblem('The file is larger than 16 MiB.')
    const buffer = Buffer.alloc(info.size)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length)
      if (!bytesRead) break
      length += bytesRead
    }
    return buffer.toString('utf8', 0, length)
  } finally {
    await handle.close().catch(() => undefined)
  }
}

export function parseStorageState(text: string): StorageState {
  let json: unknown
  try { json = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw new StorageStateProblem('The file is not JSON.') }
  const parsed = storageStateSchema.safeParse(json)
  if (!parsed.success) throw new StorageStateProblem('The file is not a Playwright storage state with cookies or origins.')
  return {
    cookies: parsed.data.cookies.map(({ expires, sameSite, partitionKey, _crHasCrossSiteAncestor, ...cookie }) => ({
      ...cookie,
      hostOnly: !cookie.domain.startsWith('.'),
      session: expires < 0,
      sameSite: sameSite ? SAME_SITE[sameSite] : 'unspecified',
      ...(expires < 0 ? {} : { expirationDate: expires }),
      ...(partitionKey ? { partitionKey: { topLevelSite: partitionKey, hasCrossSiteAncestor: _crHasCrossSiteAncestor ?? true } } : {})
    })),
    origins: parsed.data.origins.flatMap(({ origin, localStorage, indexedDB }) => URL.canParse(origin) ? [{
      origin: new URL(origin).origin,
      localStorage: localStorage.map(({ name, value }): [string, string] => [name, value]),
      hasDatabases: !!indexedDB?.length
    }] : [])
  }
}
