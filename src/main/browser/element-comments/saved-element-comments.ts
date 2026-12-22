import { z } from 'zod'
import { ELEMENT_COMMENT_LIMITS } from '../../../shared/element-comments.js'
import type { BrowserElementComment } from '../../../shared/types/element-comments.js'

const MAX_SAVED_TEXT_CHARS = 64 * 1024

const SavedCommentSchema = z.object({
  id: z.uuid(),
  number: z.number().int().positive(),
  url: z.string().max(MAX_SAVED_TEXT_CHARS),
  element: z.object({
    selector: z.string().min(1).max(MAX_SAVED_TEXT_CHARS),
    tag: z.string().max(256),
    role: z.string().max(256),
    name: z.string().max(ELEMENT_COMMENT_LIMITS.nameChars)
  }),
  messages: z.array(z.object({
    from: z.enum(['person', 'agent']),
    text: z.string().min(1).max(ELEMENT_COMMENT_LIMITS.textChars),
    at: z.number().int().nonnegative()
  })).min(1).max(ELEMENT_COMMENT_LIMITS.messages),
  resolved: z.boolean()
})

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
