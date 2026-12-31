import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { commentWaitsForAgent, ELEMENT_COMMENT_LIMITS } from '../../../../shared/element-comments.js'
import type { BrowserElementComment } from '../../../../shared/types/element-comments.js'
import { answerElementComment } from '../../../browser/element-comments/element-comments.js'
import { getMcpGroupState } from '../../../browser/workspace-scope/workspace-scope.js'
import { textResult, urlDetailOmitted } from '../../tool-results.js'
import { tabIdSchema, uuidArgumentSchema, workspaceIdSchema } from '../../tool-schemas.js'
import { urlWithoutDetail } from '../../../../shared/url-detail.js'
import type { McpToolContext } from '../tool-context.js'

const RECHECK_MS = 250

type FoundComment = { tabId: string; comment: BrowserElementComment }

const inputSchema = {
  workspaceId: workspaceIdSchema,
  action: z.enum(['list', 'wait', 'reply', 'resolve']).default('list'),
  tabId: tabIdSchema.optional().describe('Only comments of this tab; every tab of the workspace otherwise.'),
  commentId: uuidArgumentSchema.optional().describe('Id from list, required for reply and resolve.'),
  text: z.string().trim().min(1).max(ELEMENT_COMMENT_LIMITS.textChars).optional()
    .describe('Your answer, which the person reads in Hronaut. Required for reply, optional for resolve.'),
  includeResolved: z.boolean().default(false),
  timeoutMs: z.number().int().min(1).max(60_000).default(30_000).describe('How long wait waits for a comment you have not answered.')
}

export function registerBrowserElementComments(context: McpToolContext): void {
  const { manager, registerTool, requireActiveCapabilityDispatch, requireAgentWorkspace, tool, workspaceNotices } = context
  registerTool(
    'browser_element_comments',
    { inputSchema },
    tool(async (input: {
      workspaceId: string
      action: 'list' | 'wait' | 'reply' | 'resolve'
      tabId?: string
      commentId?: string
      text?: string
      includeResolved: boolean
      timeoutMs: number
    }, extra) => {
      // Comments show their page's address and element, so only tabs this agent may use now count.
      const comments = (): FoundComment[] => {
        requireAgentWorkspace(input.workspaceId)
        const tabs = getMcpGroupState(manager, input.workspaceId).tabs
        if (input.tabId && !tabs.some(tab => tab.id === input.tabId)) throw new Error('This workspace has no such tab')
        return tabs.filter(tab => tab.elementComments?.comments.length && (!input.tabId || tab.id === input.tabId)).flatMap(tab => {
          try {
            requireActiveCapabilityDispatch('browser_element_comments', input, { workspaceId: input.workspaceId, tabId: tab.id })
          } catch { return [] }
          return tab.elementComments!.comments.map(comment => ({ tabId: tab.id, comment }))
        })
      }
      const shownUrl = (url: string): string => urlDetailOmitted(manager) ? urlWithoutDetail(url) : url
      const shown = ({ tabId, comment }: FoundComment) => {
        workspaceNotices.heardComment(comment)
        return {
          id: comment.id,
          number: comment.number,
          tabId,
          url: shownUrl(comment.url),
          ...(comment.element ? { element: comment.element } : {}),
          ...(comment.request ? { request: { ...comment.request, url: shownUrl(comment.request.url) } } : {}),
          ...(comment.styles ? { styles: comment.styles } : {}),
          state: comment.resolved ? 'resolved' : commentWaitsForAgent(comment) ? 'waits-for-you' : 'answered',
          messages: comment.messages.map(message => ({ from: message.from, text: message.text, at: new Date(message.at).toISOString() }))
        }
      }
      if (input.action === 'reply' || input.action === 'resolve') {
        if (!input.commentId) throw new TypeError('commentId is required')
        if (input.action === 'reply' && !input.text) throw new TypeError('text is required for a reply')
        const found = comments().find(({ comment }) => comment.id === input.commentId)
        if (!found) throw new Error('This workspace has no such comment; the person may have deleted it')
        const comment = answerElementComment(manager, found.tabId, found.comment.id, {
          resolve: input.action === 'resolve', ...(input.text ? { text: input.text } : {})
        })
        return textResult({ comment: shown({ tabId: found.tabId, comment }) })
      }
      if (input.action === 'list') {
        return textResult({ comments: comments().filter(({ comment }) => input.includeResolved || !comment.resolved).map(shown) })
      }
      const deadline = performance.now() + input.timeoutMs
      for (;;) {
        const waiting = comments().filter(({ comment }) => commentWaitsForAgent(comment))
        const left = deadline - performance.now()
        if (waiting.length || left <= 0) return textResult({ outcome: waiting.length ? 'commented' : 'timed-out', comments: waiting.map(shown) })
        await delay(Math.min(RECHECK_MS, left), undefined, extra?.signal ? { signal: extra.signal } : undefined)
      }
    }),
    // The person may write comments while they have the tab, so reading and answering them goes on then.
    { pageOrigins: 'none', leaseExempt: () => true, whilePaused: () => 'allowed-unless-all-paused' }
  )
}
