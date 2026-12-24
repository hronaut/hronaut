import type { WebContents, WebFrameMain } from 'electron'
import { redactNetworkUrl } from '../../../shared/network-details.js'
import { urlWithoutDetail } from '../../../shared/url-detail.js'
import { agentReachesFrame, documentInFrame, rememberPageFrame, runInFrame } from '../page-frames/page-frames.js'
import type { SnapshotFrame } from '../page-scripts/snapshot.page.js'

/** How long a capture waits for a frame: one whose scripts are blocked or busy never answers. */
const FRAME_READ_MS = 1_500
const MAX_FRAMES = 20
const MAX_FRAME_DEPTH = 3
const MAX_FRAMES_PER_DOCUMENT = 200

export interface FrameSections {
  text: string
  /** Whether a frame a person sees was left out or cut short. */
  omitted: boolean
  targetNames: [string, string][]
}

interface Section { lines: string[]; names: [string, string][] }

const isString = (value: unknown): value is string => typeof value === 'string'

/** The frames a document reported, checked: a frame's own scripts could have made them up. */
function reportedFrames(value: unknown): SnapshotFrame[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, MAX_FRAMES_PER_DOCUMENT).filter((frame): frame is SnapshotFrame => Boolean(frame) && typeof frame === 'object'
    && isString(frame.ref) && /^e\d{1,7}$/.test(frame.ref) && isString(frame.name) && isString(frame.source) && isString(frame.frameName)
    && Number.isInteger(frame.index) && Number.isInteger(frame.count))
}

/**
 * What a snapshot shows of the frames in the page, one section each: a line with the frame's ref, name and address, then
 * its headings, controls and text, set in. The scripts run in the frame's own page, so what they return is only that
 * page's word: its refs are named after the frame here, and its address comes from Chromium.
 */
export async function frameSections(webContents: WebContents, found: unknown, options: {
  maxChars: number
  omitUrlDetail: boolean
  script: (maxChars: number) => string
}): Promise<FrameSections> {
  const sections: FrameSections = { text: '', omitted: false, targetNames: [] }
  let frames = 0
  const read = async (parent: WebFrameMain, value: unknown, prefix: string, depth: number): Promise<Section[]> => {
    const found = await Promise.all(reportedFrames(value).map(async (entry): Promise<Section[]> => {
      const path = prefix + entry.ref
      const frame = documentInFrame(parent, entry)
      if (!frame || frames >= MAX_FRAMES || depth > MAX_FRAME_DEPTH || !agentReachesFrame(webContents, frame)) {
        sections.omitted = true
        return []
      }
      frames++
      const address = options.omitUrlDetail ? urlWithoutDetail(frame.url) : redactNetworkUrl(frame.url)
      let captured: Record<string, unknown>
      try {
        captured = await runInFrame(webContents, frame, options.script(options.maxChars), false, FRAME_READ_MS) as Record<string, unknown>
        if (!captured || !isString(captured.text)) throw new TypeError('Unreadable frame')
      } catch {
        sections.omitted = true
        return []
      }
      rememberPageFrame(webContents, path, frame)
      if (captured.truncated === true) sections.omitted = true
      const lines = (captured.text as string).slice(0, options.maxChars).split('\n')
        .filter(line => line && !line.startsWith('URL: ') && !line.startsWith('TITLE: '))
        .map(line => '  ' + line.replace(/^\[(e\d{1,7})\] /, `[${path}.$1] `))
      const names = (Array.isArray(captured.targetNames) ? captured.targetNames : []).slice(0, 500)
        .filter((name): name is [string, string] => Array.isArray(name) && isString(name[0]) && isString(name[1]))
        .map(([ref, name]): [string, string] => [`${path}.${ref}`, name])
      const inner = await read(frame, captured.frames, path + '.', depth + 1)
      // A frame that shows nothing to read, such as a tracker or a picture, takes no room.
      if (!lines.length) return inner
      const name = entry.name.replace(/\s+/g, ' ').trim().slice(0, 120)
      const head = `FRAME [${path}] ${JSON.stringify(name)} ${address.replace(/\s+/g, ' ').slice(0, 2_000)}`
      return [{ lines: [head, ...lines], names }, ...inner]
    }))
    return found.flat()
  }
  const kept: string[] = []
  let length = 0
  for (const section of await read(webContents.mainFrame, found, '', 1)) {
    for (const line of section.lines) {
      if (length + line.length + 1 > options.maxChars) { sections.omitted = true; break }
      kept.push(line)
      length += line.length + 1
    }
    sections.targetNames.push(...section.names)
  }
  sections.text = kept.map(line => line + '\n').join('')
  return sections
}
