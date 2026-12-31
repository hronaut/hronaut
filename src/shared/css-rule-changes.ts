import { ELEMENT_COMMENT_LIMITS } from './element-comments.js'
import type { BrowserStyleChange } from './types/element-comments.js'

/** A stylesheet's text with where it comes from. */
export interface StyleSheetText {
  text: string
  source?: string
  /** The line of the source the text starts on, from 0, as for a style element inside a page. */
  startLine: number
}

interface CssBlock {
  /** The preludes around and of the block, such as an at-rule and then a selector, outermost first. */
  path: string[]
  line: number
  declarations: Map<string, string>
}

const collapse = (text: string): string => text.replace(/\s+/gu, ' ').trim()

/** Every block of a stylesheet with the declarations directly in it. Comments, and so declarations turned off, are skipped. */
function cssBlocks(text: string): CssBlock[] {
  const root: CssBlock = { path: [], line: 0, declarations: new Map() }
  const blocks: CssBlock[] = []
  const stack = [root]
  let buffer = ''
  let line = 0
  let bufferLine = 0
  let parentheses = 0
  const endDeclaration = (): void => {
    const colon = buffer.indexOf(':')
    const name = buffer.slice(0, colon).trim()
    if (colon > 0 && stack.length > 1 && !name.startsWith('@')) {
      stack.at(-1)!.declarations.set(name.startsWith('--') ? name : name.toLowerCase(), collapse(buffer.slice(colon + 1)))
    }
    buffer = ''
  }
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]!
    if (character === '/' && text[index + 1] === '*') {
      const end = text.indexOf('*/', index + 2)
      const comment = text.slice(index, end < 0 ? text.length : end + 2)
      line += comment.split('\n').length - 1
      index += comment.length - 1
      continue
    }
    if (character === '\n') line += 1
    if (!buffer.trim()) bufferLine = line
    if (character === '\\') {
      buffer += character + (text[index + 1] ?? '')
      index += 1
    } else if (character === '"' || character === "'") {
      let end = index + 1
      while (end < text.length && text[end] !== character && text[end] !== '\n') end += text[end] === '\\' ? 2 : 1
      buffer += text.slice(index, end + 1)
      index = end
    } else if (character === '(' || character === ')') {
      parentheses = Math.max(0, parentheses + (character === '(' ? 1 : -1))
      buffer += character
    } else if (parentheses || !'{};'.includes(character)) buffer += character
    else if (character === '{') {
      const block = { path: [...stack.at(-1)!.path, collapse(buffer)], line: bufferLine, declarations: new Map<string, string>() }
      blocks.push(block)
      stack.push(block)
      buffer = ''
    } else {
      endDeclaration()
      if (character === '}' && stack.length > 1) stack.pop()
    }
  }
  return blocks
}

/** The blocks by their path, with the place among those of the same path, as a stylesheet may repeat a selector. */
function keyedBlocks(sheet: StyleSheetText | undefined): Map<string, CssBlock> {
  const seen = new Map<string, number>()
  return new Map(cssBlocks(sheet?.text ?? '').map((block) => {
    const path = JSON.stringify(block.path)
    const place = seen.get(path) ?? 0
    seen.set(path, place + 1)
    return [`${place}:${path}`, block]
  }))
}

const bounded = (text: string): string => text.length > ELEMENT_COMMENT_LIMITS.styleTextChars
  ? `${text.slice(0, ELEMENT_COMMENT_LIMITS.styleTextChars - 1)}…` : text

/** The declarations that differ between two texts of one stylesheet; without a text before, all of the rules in it. */
export function cssRuleChanges(before: StyleSheetText | undefined, after: StyleSheetText): BrowserStyleChange[] {
  if (before?.text === after.text) return []
  const old = keyedBlocks(before)
  const current = keyedBlocks(after)
  return [...new Set([...old.keys(), ...current.keys()])].flatMap((key) => {
    const was = old.get(key)
    const is = current.get(key)
    const { path } = (is ?? was)!
    return [...new Set([...was?.declarations.keys() ?? [], ...is?.declarations.keys() ?? []])].flatMap((property) => {
      const values = { before: was?.declarations.get(property), after: is?.declarations.get(property) }
      if (values.before === values.after) return []
      return [{
        selector: bounded(path.at(-1)!),
        ...(path.length > 1 ? { within: path.slice(0, -1).slice(0, 5).map(bounded) } : {}),
        ...(after.source ? { source: after.source } : {}),
        ...(after.source && was ? { line: before!.startLine + was.line + 1 } : {}),
        property: bounded(property),
        ...(values.before === undefined ? {} : { before: bounded(values.before) }),
        ...(values.after === undefined ? {} : { after: bounded(values.after) })
      }]
    })
  })
}
