import { expect, it } from 'vitest'
import { attentionWorkspaceId, nextAttentionRequest } from '../src/shared/attention-requests.js'

const tabs = [{ id: 'a-1', mcpGroupId: 'a' }, { id: 'b-1', mcpGroupId: 'b' }, { id: 'c-1', mcpGroupId: 'c' }] as never
const requests = [{ id: '1', tabId: 'a-1' }, { id: '2', workspaceId: 'b' }, { id: '3', tabId: 'c-1' }]
const next = (activeTabId: string, open = requests) => nextAttentionRequest(open, { activeTabId, tabs })

it('goes to the request that waits longest, then walks through the others', () => {
  expect(next('home')).toEqual({ request: requests[0], inView: false })
  expect(next('a-1')).toEqual({ request: requests[1], inView: false })
  expect(next('b-1')).toEqual({ request: requests[2], inView: false })
  expect(next('c-1')).toEqual({ request: requests[0], inView: false })
})

it('says when the only request is in view, and nothing without one', () => {
  expect(next('a-1', [requests[0]!])).toEqual({ request: requests[0], inView: true })
  expect(next('a-1', [])).toBeUndefined()
})

it('finds the workspace a request waits in from its tab', () => {
  expect(attentionWorkspaceId({ tabId: 'a-1' }, tabs)).toBe('a')
  expect(attentionWorkspaceId({ tabId: 'gone', workspaceId: 'a' }, tabs)).toBeUndefined()
  expect(attentionWorkspaceId({ workspaceId: 'b' }, tabs)).toBe('b')
})
