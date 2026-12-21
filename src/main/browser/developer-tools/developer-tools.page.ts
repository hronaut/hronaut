import type { ActionTarget } from '../page-scripts/target-action.page.js'
import type { DEVELOPER_TOOL_LIMITS } from './developer-tools.js'

interface PageTool { name: string; description: string; inputSchema: Record<string, unknown>; execute: (input: Record<string, unknown>) => unknown }
interface PageToolGroup { name: string; description?: string; tools: PageTool[] }

/** What the page is asked for: its tools, or one of them called. */
export type DeveloperToolsRequest = { mode: 'list' } | { mode: 'call'; group?: string; toolName: string; input: Record<string, unknown> }

/**
 * Runs in the page's own world. A page that has developer tools, such as those a framework registers, answers a
 * `devtoolstooldiscovery` event with groups of them. Gives the listing, or the outcome of calling one tool, as JSON text
 * that main parses and checks, since the page can change anything this reads. An element a tool takes is named by its
 * snapshot ref, and one it returns comes back with its ref, if a snapshot gave it one.
 */
export async function developerToolsInPage(
  request: DeveloperToolsRequest,
  limits: typeof DEVELOPER_TOOL_LIMITS,
  elementOf: (target: ActionTarget) => Element | null
): Promise<string> {
  const groups: PageToolGroup[] = []
  const problems: string[] = []
  const message = (error: unknown): string => {
    try {
      return String(error instanceof Error ? error.message : error).slice(0, limits.maxErrorChars)
    } catch {
      return 'The page threw a value that cannot be read'
    }
  }
  const answer = (group: unknown): void => {
    const candidate = group as PageToolGroup | null
    if (!candidate || typeof candidate.name !== 'string' || !Array.isArray(candidate.tools)) {
      problems.push('A tool group without a name or tools')
      return
    }
    const invalid = candidate.tools.find(tool => !tool || typeof tool.name !== 'string' || typeof tool.description !== 'string'
      || !tool.inputSchema || typeof tool.inputSchema !== 'object' || typeof tool.execute !== 'function')
    if (candidate.tools.length && invalid !== undefined) {
      problems.push(`${candidate.name}: a tool without a name, description, inputSchema or execute`.slice(0, 200))
    }
    else groups.push(candidate)
  }
  const event = Object.assign(new CustomEvent('devtoolstooldiscovery'), { respondWith: answer })
  window.dispatchEvent(event)
  // A listener may answer from a microtask, as DevTools allows too.
  if (!groups.length) await new Promise(resolve => setTimeout(resolve, 0))

  if (request.mode === 'list') {
    let toolCount = 0
    let schemaChars = 0
    let truncated = groups.length > limits.maxGroups
    const listed = groups.slice(0, limits.maxGroups).map(group => ({
      name: group.name.slice(0, limits.maxNameChars),
      ...(typeof group.description === 'string' && group.description ? { description: group.description.slice(0, limits.maxDescriptionChars) } : {}),
      tools: group.tools.flatMap((tool) => {
        if (tool.name.length > limits.maxNameChars || toolCount >= limits.maxTools) {
          truncated = true
          return []
        }
        toolCount += 1
        let schema: string | undefined
        try { schema = JSON.stringify(tool.inputSchema) } catch { /* A schema JSON has no form for is left out. */ }
        const kept = schema !== undefined && schema.length <= limits.maxSchemaChars && schemaChars + schema.length <= limits.maxListedSchemaChars
        if (kept) schemaChars += schema!.length
        return [{
          name: tool.name,
          description: tool.description.slice(0, limits.maxDescriptionChars),
          ...(kept ? { inputSchema: JSON.parse(schema!) as unknown } : { inputSchemaOmitted: true })
        }]
      })
    }))
    return JSON.stringify({ groups: listed, ...(truncated ? { truncated } : {}), ...(problems.length ? { problems: problems.slice(0, 5) } : {}) })
  }

  const matches = groups.filter(group => request.group === undefined || group.name === request.group)
    .flatMap(group => group.tools.filter(tool => tool.name === request.toolName))
  if (!matches.length) return JSON.stringify({ status: 'TOOL_NOT_FOUND' })
  if (matches.length > 1) return JSON.stringify({ status: 'TOOL_AMBIGUOUS' })
  const tool = matches[0]!

  // DevTools names an element argument { uid }, which is what the tools' own descriptions say; a ref reads the same.
  const input: Record<string, unknown> = { ...request.input }
  const properties = (tool.inputSchema.properties ?? {}) as Record<string, { 'x-mcp-type'?: unknown } | undefined>
  for (const [key, value] of Object.entries(input)) {
    if (properties[key]?.['x-mcp-type'] !== 'HTMLElement') continue
    const named = value as { ref?: unknown; uid?: unknown } | string | null
    const ref = typeof named === 'string' ? named : named?.ref ?? named?.uid
    const element = typeof ref === 'string' ? elementOf({ ref }) : null
    if (!element) return JSON.stringify({ status: 'ELEMENT_NOT_FOUND', argument: key.slice(0, limits.maxNameChars) })
    input[key] = element
  }

  let truncated = false
  const ancestors = new Set<object>()
  const readable = (value: unknown, depth: number): unknown => {
    if (value === null || typeof value === 'boolean' || typeof value === 'number') return value
    if (value === undefined) return undefined
    if (typeof value === 'function') return '[function]'
    if (typeof value !== 'object') {
      const text = String(value)
      if (text.length > limits.maxStringChars) truncated = true
      return text.slice(0, limits.maxStringChars)
    }
    if (value instanceof Element) {
      const ref = value.getAttribute('data-hronaut-ref')
      return { element: `${value.localName}${value.id ? `#${value.id}` : ''}`.slice(0, 200), ...(ref ? { ref } : {}) }
    }
    if (ancestors.has(value)) return '[circular]'
    if (depth >= limits.maxResultDepth) {
      truncated = true
      return '[truncated]'
    }
    ancestors.add(value)
    try {
      const entries: Array<[string, unknown]> = Array.isArray(value) ? value.map((item, index) => [String(index), item]) : Object.entries(value)
      if (entries.length > limits.maxResultEntries) truncated = true
      const kept = entries.slice(0, limits.maxResultEntries).map(([key, item]) => [key, readable(item, depth + 1)] as const)
      return Array.isArray(value) ? kept.map(([, item]) => item) : Object.fromEntries(kept)
    } finally {
      ancestors.delete(value)
    }
  }
  let returned: unknown
  try {
    returned = await tool.execute(input)
  } catch (error) {
    return JSON.stringify({ status: 'TOOL_ERROR', error: message(error) })
  }
  try {
    const result = readable(returned, 0)
    const json = JSON.stringify(result) as string | undefined
    if (json !== undefined && json.length > limits.maxResultChars) {
      return JSON.stringify({ status: 'TOOL_RETURNED', truncated: true, resultPreview: json.slice(0, limits.maxResultChars), resultChars: json.length })
    }
    return JSON.stringify({ status: 'TOOL_RETURNED', ...(json === undefined ? {} : { result }), ...(truncated ? { truncated } : {}) })
  } catch (error) {
    return JSON.stringify({ status: 'RESULT_UNREADABLE', error: message(error) })
  }
}
