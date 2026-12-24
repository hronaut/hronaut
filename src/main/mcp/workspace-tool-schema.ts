import { z } from 'zod'
import { uuidArgumentSchema, workspaceIdSchema } from './tool-schemas.js'

type Shape = Record<string, z.ZodType>

/**
 * What every workspace tool takes besides its own fields. Every definition repeats it, so it has no description:
 * browser_workspaces and the server instructions explain workspaces, and browser_human_waiting explains reviews.
 */
const workspaceFields: Shape = { workspaceId: workspaceIdSchema }

/** The approved review of this exact call, for a session that has browser_human_waiting to ask for one. */
const reviewFields: Shape = { reviewId: uuidArgumentSchema.optional(), reviewRevision: uuidArgumentSchema.optional() }

const NO_FIELDS: Shape = {}
const schemas = new WeakMap<Shape, z.ZodObject<Shape>>()
const reviewedSchemas = new WeakMap<Shape, z.ZodObject<Shape>>()

/**
 * The input schema of a workspace tool, built once from the fields its module declares and shared by every client
 * session: a session with schemas of its own took about 3 MB and 30 ms of the main process. A field the tool does not
 * have is an error that names it, so an agent learns of a misspelled one. `build` replaces the plain object schema for a
 * tool that checks its fields together; it is the tool's own, so it always gives the same schema.
 */
export function workspaceToolSchema(
  fields: Shape = NO_FIELDS, build: (shape: Shape) => z.ZodObject<Shape> = z.strictObject, takesReviews = true
): z.ZodObject<Shape> {
  const built = takesReviews ? reviewedSchemas : schemas
  let schema = built.get(fields)
  if (!schema) {
    schema = build({ ...workspaceFields, ...(takesReviews ? reviewFields : {}), ...fields })
    built.set(fields, schema)
  }
  return schema
}

/** The input schema of a tool that takes only its own fields, shared and as strict as a workspace tool's. */
export function plainToolSchema(fields: Shape): z.ZodObject<Shape> {
  let schema = schemas.get(fields)
  if (!schema) {
    schema = z.strictObject(fields)
    schemas.set(fields, schema)
  }
  return schema
}
