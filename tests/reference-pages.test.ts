import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, normalize } from 'node:path'
import { describe, expect, it } from 'vitest'

const PAGES = 'docs/reference'

/** The page without its code blocks, whose lines are neither headings nor links. */
const prose = (source: string): string => source.replace(/^```[\s\S]*?^```/gmu, '')
const anchorsOf = (source: string): string[] => [...prose(source).matchAll(/^#+ (.+)$/gmu)]
  .map(([, heading]) => heading!.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replaceAll(' ', '-'))

describe('the reference', () => {
  it('lists every page in REFERENCE.md once, and holds each of them to one subject\'s size', async () => {
    const contents = await readFile('REFERENCE.md', 'utf8')
    const listed = [...contents.matchAll(/\]\(docs\/reference\/([\w-]+\.md)\)/gu)].map(([, page]) => page)
    expect(listed.toSorted()).toEqual((await readdir(PAGES)).toSorted())
    for (const page of listed) expect((await readFile(join(PAGES, page!), 'utf8')).length, page).toBeLessThan(80_000)
  })

  it('links only to files and headings that are there', async () => {
    const files = ['REFERENCE.md', 'README.md', 'STARTER_WORKFLOWS.md', 'SCHEDULED_BROWSER_WORKFLOW.md', 'AUTOMATION_BOUNDARIES.md',
      ...(await readdir(PAGES)).map(page => join(PAGES, page))]
    const broken: string[] = []
    for (const file of files) {
      const source = await readFile(file, 'utf8')
      for (const [, link] of prose(source).matchAll(/\]\(([^)\s]+)\)/gu)) {
        if (/^[a-z]+:/u.test(link!)) continue
        const [path, anchor] = link!.split('#')
        const target = path ? normalize(join(dirname(file), path)) : file
        if (!existsSync(target)) broken.push(`${file}: ${link}`)
        else if (anchor && target.startsWith(PAGES) && !anchorsOf(await readFile(target, 'utf8')).includes(anchor)) broken.push(`${file}: ${link}`)
      }
    }
    expect(broken).toEqual([])
  })
})
