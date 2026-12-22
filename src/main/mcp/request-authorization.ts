import type { Request } from 'express'
import type { McpCapabilityGrant } from './capability-profile-store.js'

export type McpRequestAuthorization =
  | { kind: 'full-access'; generation: string }
  | { kind: 'capability-profile'; grant: McpCapabilityGrant }

export const MCP_REQUEST_AUTHORIZATION = Symbol('mcp-request-authorization')
export type AuthorizedMcpRequest = Request & { [MCP_REQUEST_AUTHORIZATION]?: McpRequestAuthorization }

export function mcpRequestAuthorized(configuredToken: string | undefined, authorization: string | undefined): boolean {
  if (configuredToken === undefined) return true
  const bearer = authorization?.match(/^Bearer +(\S+)$/i)
  return bearer?.[1] === configuredToken
}

/** Whether two requests came with the same authority, so a session is never continued with another one. */
export function sameAuthorization(left: McpRequestAuthorization, right: McpRequestAuthorization): boolean {
  if (left.kind !== right.kind) return false
  if (left.kind === 'full-access' && right.kind === 'full-access') {
    return left.generation === right.generation
  }
  if (left.kind === 'capability-profile' && right.kind === 'capability-profile') {
    return left.grant.profileId === right.grant.profileId
      && left.grant.revision === right.grant.revision
      && left.grant.credentialId === right.grant.credentialId
  }
  return false
}
