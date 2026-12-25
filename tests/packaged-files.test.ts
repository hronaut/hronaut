import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface LockEntry { dev?: boolean; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }

/** The packages electron-builder.yml leaves out of app.asar but for their licence, by name or by a scope's prefix. */
async function rendererOnlyPackages(): Promise<string[]> {
  const { files } = parse(await readFile('electron-builder.yml', 'utf8')) as { files: string[] }
  return files.flatMap(pattern => /^!node_modules\/\{([^}]+)\}\/\*\*$/u.exec(pattern)?.[1]!.split(',') ?? [])
}

async function sources(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })
  return entries.filter(entry => entry.isFile() && entry.name.endsWith('.ts')).map(entry => join(entry.parentPath, entry.name))
}

describe('the packages left out of the packaged app', () => {
  it('are never imported by main, preload or shared code', async () => {
    const left = await rendererOnlyPackages()
    expect(left).toContain('vue')
    for (const file of (await Promise.all(['src/main', 'src/preload', 'src/shared'].map(sources))).flat()) {
      const code = await readFile(file, 'utf8')
      for (const [, name] of code.matchAll(/(?:from |import |import\(|require(?:\.resolve)?\()'([^'.][^']*)'/gu)) {
        expect(left.some(entry => name === entry || name!.startsWith(`${entry}/`)), `${file} imports ${name}`).toBe(false)
      }
    }
  })

  it('are not needed by any package that stays', async () => {
    const left = await rendererOnlyPackages()
    const isLeft = (name: string): boolean => left.some(entry => name === entry || name.startsWith(`${entry}/`))
    const lock = JSON.parse(await readFile('package-lock.json', 'utf8')) as { packages: Record<string, LockEntry> }
    for (const [path, entry] of Object.entries(lock.packages)) {
      const name = path.split('node_modules/').at(-1)!
      if (!path || entry.dev || isLeft(name)) continue
      const needed = Object.keys({ ...entry.dependencies, ...entry.optionalDependencies }).filter(isLeft)
      expect(needed, `${path} needs ${needed.join(', ')}`).toEqual([])
    }
  })
})
