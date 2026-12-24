import { expect, it, vi } from 'vitest'
import { z } from 'zod'
import { workspaceToolSchema } from '../src/main/mcp/workspace-tool-schema.js'

it('builds a workspace tool\'s schema once from the fields its module declares, for every client session', () => {
  const fields = { selector: z.string() }
  const build = vi.fn((shape: Record<string, z.ZodType>) => z.strictObject(shape))
  const schema = workspaceToolSchema(fields, build)
  expect(workspaceToolSchema(fields, build)).toBe(schema)
  expect(build).toHaveBeenCalledOnce()
  expect(Object.keys(schema.shape)).toEqual(['workspaceId', 'reviewId', 'reviewRevision', 'selector'])
  expect(workspaceToolSchema({ selector: z.string() })).not.toBe(schema)
})

it('takes a review only in a session that can ask for one', () => {
  const fields = { selector: z.string() }
  const reviewed = workspaceToolSchema(fields)
  const plain = workspaceToolSchema(fields, undefined, false)
  expect(Object.keys(plain.shape)).toEqual(['workspaceId', 'selector'])
  expect(workspaceToolSchema(fields)).toBe(reviewed)
  expect(workspaceToolSchema(fields, undefined, false)).toBe(plain)
})

it('gives the tools without fields of their own one schema', () => {
  expect(workspaceToolSchema()).toBe(workspaceToolSchema())
  expect(Object.keys(workspaceToolSchema().shape)).toEqual(['workspaceId', 'reviewId', 'reviewRevision'])
})
