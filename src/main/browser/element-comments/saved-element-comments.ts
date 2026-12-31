import { z } from 'zod'
import { ELEMENT_COMMENT_LIMITS } from '../../../shared/element-comments.js'
import type { BrowserElementComment } from '../../../shared/types/element-comments.js'

const MAX_SAVED_TEXT_CHARS = 64 * 1024

const text = (max: number) => z.string().max(max)
const styleText = text(ELEMENT_COMMENT_LIMITS.styleTextChars)

const thread = {
  id: z.uuid(),
  number: z.number().int().positive(),
  url: text(MAX_SAVED_TEXT_CHARS),
  messages: z.array(z.object({
    from: z.enum(['person', 'agent']),
    text: z.string().min(1).max(ELEMENT_COMMENT_LIMITS.textChars),
    at: z.number().int().nonnegative()
  })).min(1).max(ELEMENT_COMMENT_LIMITS.messages),
  resolved: z.boolean()
}

const SavedCommentSchema = z.union([
  z.object({ ...thread, element: z.object({
    selector: z.string().min(1).max(MAX_SAVED_TEXT_CHARS),
    tag: text(256),
    role: text(256),
    name: text(ELEMENT_COMMENT_LIMITS.nameChars)
  }) }),
  z.object({ ...thread, request: z.object({
    id: text(256),
    method: text(256),
    url: text(MAX_SAVED_TEXT_CHARS),
    resourceType: text(256),
    status: z.number().int().optional(),
    error: text(MAX_SAVED_TEXT_CHARS).optional()
  }) }),
  z.object({ ...thread, styles: z.array(z.object({
    selector: styleText,
    within: z.array(styleText).max(5).optional(),
    source: text(MAX_SAVED_TEXT_CHARS).optional(),
    line: z.number().int().positive().optional(),
    property: styleText,
    before: styleText.optional(),
    after: styleText.optional()
  })).min(1).max(ELEMENT_COMMENT_LIMITS.styleChanges) })
])

/** The comments a saved session holds for a tab. One that cannot be read is left out, and never the session with it. */
export function savedElementComments(value: unknown): BrowserElementComment[] {
  if (!Array.isArray(value)) return []
  const ids = new Set<string>()
  return value.slice(0, ELEMENT_COMMENT_LIMITS.commentsPerTab).flatMap((candidate) => {
    const { success, data } = SavedCommentSchema.safeParse(candidate)
    if (!success || ids.has(data.id)) return []
    ids.add(data.id)
    return [data]
  })
}
