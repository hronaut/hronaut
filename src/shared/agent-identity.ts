import { AGENT_AVATAR_COLORS } from './agent-presence.js'
import { agentDisplayName, bridgedAgentName } from './agent-status.js'

interface AgentMark {
  initials: string
  color: (typeof AGENT_AVATAR_COLORS)[number]
}

/** Clients people often run side by side: letters and a color of their own, by the name people know. Keys are lower case. */
const KNOWN_AGENT_MARKS: ReadonlyMap<string, AgentMark> = new Map([
  ['claude code', { initials: 'CC', color: 'purple' }],
  ['codex', { initials: 'Cx', color: 'green' }],
  ['cursor', { initials: 'Cu', color: 'blue' }],
  ['claude', { initials: 'Cl', color: 'pink' }],
  ['gemini cli', { initials: 'Ge', color: 'cyan' }],
  ['github copilot', { initials: 'GC', color: 'gray' }],
  ['opencode', { initials: 'OC', color: 'cyan' }],
  ['windsurf', { initials: 'Ws', color: 'pink' }]
] as const)

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** The client's own name as people know it, without the bridge it came through. */
function clientName(name: string): string {
  return bridgedAgentName(agentDisplayName(name)).client
}

/** The letters and numbers of a word; the first two of a script whose letters are wide would not fit an avatar. */
function letters(word: string, count: number): string[] {
  const found: string[] = []
  for (const { segment } of graphemes.segment(word)) {
    if (!/^[\p{L}\p{N}]/u.test(segment)) continue
    found.push(segment)
    if (found.length === count || !/^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u.test(segment)) break
  }
  return found
}

/**
 * The letters on an agent's avatar: a known client's own, else the first letters of the name's first two words, or the
 * first two letters of a single word. Empty when the name has no letter or number.
 */
export function agentInitials(name: string): string {
  const client = clientName(name)
  const known = KNOWN_AGENT_MARKS.get(client.toLowerCase())
  if (known) return known.initials
  const words = client.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => letters(word, 1).length > 0)
  const [first, second] = letters(words[0] ?? '', 2)
  if (!first) return ''
  const next = words[1] === undefined ? undefined : letters(words[1], 1)[0]
  if (second === undefined && next === undefined) return first.toUpperCase()
  // A wide first letter fills the avatar by itself.
  if (letters(words[0]!, 2).length === 1 && [...graphemes.segment(words[0]!)].length > 1) return first.toUpperCase()
  return next ? first.toUpperCase() + next.toUpperCase() : first.toUpperCase() + second!.toLowerCase()
}

/** An agent's avatar color, always the same for the same client: a known client's own, else one its name decides (FNV-1a). */
export function agentColorIndex(name: string): number {
  const known = KNOWN_AGENT_MARKS.get(clientName(name).toLowerCase())
  if (known) return AGENT_AVATAR_COLORS.indexOf(known.color)
  let hash = 0x811c9dc5
  for (const character of name.toLowerCase()) {
    hash ^= character.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash % AGENT_AVATAR_COLORS.length
}
