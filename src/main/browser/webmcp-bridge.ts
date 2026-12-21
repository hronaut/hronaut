import { createHash } from 'node:crypto'
import { pageScript } from '../../shared/page-script.js'
import { webMcpBridgeInPage } from './webmcp-bridge.page.js'

export const WEBMCP_LIMITS = {
  maxTools: 32,
  maxNameChars: 128,
  maxTitleChars: 256,
  maxDescriptionChars: 2_000,
  maxSchemaChars: 32_000,
  // Deeper than any tool's input schema needs, and shallow enough for main to read and write one without running out
  // of stack.
  maxSchemaDepth: 64,
  maxArgumentsChars: 64_000,
  maxResultChars: 64_000,
  timeoutMs: 30_000
} as const

export interface WebMcpToolDescriptor {
  name: string
  /** Frame indexes from the top-level document to the document that registered the tool; absent for the top itself. */
  frame?: string
  title?: string
  description?: string
  inputSchema?: unknown
  /** The JSON Schema the tool declares for its result, which Chromium gives from version 159. The page may not keep to it. */
  outputSchema?: unknown
  annotations?: {
    readOnlyHint?: boolean
    untrustedContentHint?: boolean
    consequentialHint?: boolean
    debugging?: boolean
  }
  /** The tool is an HTML form (declarative WebMCP), from Chromium's WebMCP domain; not part of the descriptor digest. */
  declarative?: true
  /** A form tool submits itself once filled, which may navigate the page; from the WebMCP domain. */
  autosubmit?: true
  /** Where a script registered the tool, as the script's origin and path with line and column; from the WebMCP domain. */
  registeredAt?: string
}

export interface WebMcpPageListing {
  supported: boolean
  reason?: string
  status?: string
  descriptorJson?: string
}

export function webMcpDescriptorDigest(descriptorJson: string): string {
  return createHash('sha256').update('hronaut-webmcp-descriptor-v1\0').update(descriptorJson).digest('hex')
}

function pageBridgeSource(mode: 'status' | 'list' | 'call', payload: Record<string, unknown> = {}): string {
  return pageScript(webMcpBridgeInPage, mode, payload, WEBMCP_LIMITS)
}

export function webMcpStatusScript(): string {
  return pageBridgeSource('status')
}

export function webMcpListScript(): string {
  return pageBridgeSource('list')
}

export function webMcpCallScript(input: {
  descriptorJson: string
  toolName: string
  frame?: string
  arguments: Record<string, unknown>
}): string {
  return pageBridgeSource('call', input)
}
