import type { AgentStepKind } from './agent-steps.js'
import { BROWSER_TAB_GROUP_COLOR_HEX } from './tab-groups.js'

/** The toolbar shows at most this many agent avatars, then a "+N" button. */
export const AGENT_AVATAR_VISIBLE_LIMIT = 3
/** Avatar fills cycle through this many colors; amber and red are left out. */
export const AGENT_AVATAR_COLORS = ['blue', 'cyan', 'green', 'pink', 'purple', 'gray'] as const
/** Text on a full avatar color, as on an agent's name tag on the page: at least 4.7:1 against every fill. */
export const AGENT_AVATAR_INK = '#111318'

/** The `#rrggbb` fill of an avatar color index. */
export function agentAvatarColorHex(colorIndex: number): string {
  return BROWSER_TAB_GROUP_COLOR_HEX[AGENT_AVATAR_COLORS[colorIndex] ?? 'gray']
}

export type AgentPresenceState = 'idle' | 'working' | 'needs-you'

/** Each agent publishes at most this many finished steps, newest first. */
export const AGENT_RECENT_STEPS_LIMIT = 3

/** How the person answered an agent's request for them. */
export type AgentAnswerKind = 'handedBack' | 'sentBack' | 'skipped' | 'dismissed' | 'approved' | 'rejected' | 'answered' | 'resolved' | 'cancelled'

/**
 * A finished call: its general kind, what it acted on when known, whether it worked, and when it ended. Or the person's
 * answer to the agent's request for them, when they answered: then `step` is 'askYou' and `answer` says how.
 */
export interface AgentRecentStep {
  step: AgentStepKind
  /** A control's name from Hronaut's own snapshot of the page, or a host and path; sanitized and bounded in main. Render as text only. */
  target?: string
  /** You answered the agent's request for you, this way; the entry is yours, not the agent's. */
  answer?: AgentAnswerKind
  outcome: 'done' | 'failed'
  /** Epoch milliseconds. */
  at: number
}

/** Finished steps kept per agent and workspace, for the agent card's "All steps". */
export const AGENT_STEP_HISTORY_LIMIT = 20

/** A small JPEG of the page an agent acted on, taken once the step settled. Memory only, shell only. */
export interface AgentStepThumbnail {
  width: number
  height: number
  /** A `data:image/jpeg;base64,` URL; left out when the shell said it already has this step's picture. */
  dataUrl?: string
}

/** A finished step in "All steps": an opaque id, the tab it acted on, and the page as it looked afterwards. */
export interface AgentStepHistoryEntry extends AgentRecentStep {
  /** Opaque, stable for the step. */
  id: string
  /** The tab it acted on, while that tab is still in the workspace. */
  tabId?: string
  /** It acted on a tab that has since closed or left the workspace. */
  tabClosed?: true
  thumbnail?: AgentStepThumbnail
}

/** Asks for one agent's steps in one workspace; `known` names steps whose pictures the shell already has. */
export interface AgentStepHistoryRequest {
  clientKey: string
  workspaceId: string
  known: string[]
}

const AGENT_CLIENT_KEY = /^[\w-]{22}$/u
const AGENT_STEP_ID = /^s[0-9a-z]{1,12}$/u

export function isAgentStepId(value: unknown): value is string {
  return typeof value === 'string' && AGENT_STEP_ID.test(value)
}

export function parseAgentStepHistoryRequest(value: unknown): AgentStepHistoryRequest {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  if (!source || typeof source.clientKey !== 'string' || !AGENT_CLIENT_KEY.test(source.clientKey)
    || typeof source.workspaceId !== 'string' || source.workspaceId.length < 1 || source.workspaceId.length > 128
    || !Array.isArray(source.known) || source.known.length > AGENT_STEP_HISTORY_LIMIT || !source.known.every(isAgentStepId)) {
    throw new TypeError('Invalid agent steps request')
  }
  return { clientKey: source.clientKey, workspaceId: source.workspaceId, known: [...source.known] }
}

/**
 * One MCP client seen in a workspace recently. Main derives it from the
 * client's own tool calls and attention requests; it carries no session id or
 * arguments. A step's target is the only page-derived text: a control's name
 * or a host and path, never a typed value, query or page text. Shell only.
 */
export interface AgentPresence {
  /** Opaque, stable for the client's session; not the MCP session id. */
  clientKey: string
  /** The client's own name, sanitized and bounded in main. Render as text only. */
  name: string
  /** The one or two letters on its avatar, from its name; empty when that has none. */
  initial: string
  /** Index into AGENT_AVATAR_COLORS, stable for a client name. */
  colorIndex: number
  state: AgentPresenceState
  /** What its latest call does, in general terms. */
  step: AgentStepKind
  /** What that call acts on, when known: see AgentRecentStep.target. */
  target?: string
  /** Its last finished calls in this workspace, newest first, at most AGENT_RECENT_STEPS_LIMIT. */
  recentSteps: AgentRecentStep[]
  /** A tab of this workspace its latest call used, while that tab is still in the workspace. */
  lastTabId?: string
  /** The request it waits for you on, while it needs you: the oldest one it still has open in this workspace. */
  attentionId?: string
  /** The tab that request named. */
  attentionTabId?: string
}

export interface AgentPresenceSnapshot {
  /** Increases with every published change, so a late read can be ignored. */
  revision: number
  /** Agents per open workspace, in display order: needs you, working, idle. */
  workspaces: Record<string, AgentPresence[]>
}

/** After the person clicks or types in a page an agent is working on, they can take over for this long. */
export const AGENT_TAKE_OVER_OFFER_MS = 8_000

/** The person clicked or typed in a tab an agent was working on. Shell only. */
export interface AgentTakeOverOffer {
  tabId: string
  /** The working agent's presence key. */
  clientKey: string
}

export interface HronautAgentPresenceApi {
  get(): Promise<AgentPresenceSnapshot>
  onChanged(listener: (snapshot: AgentPresenceSnapshot) => void): () => void
  /** Hears each offer to take over from the agent working on a tab the person just touched. */
  onTakeOverOffer?(listener: (offer: AgentTakeOverOffer) => void): () => void
  /** One agent's last steps in a workspace, newest first; null once its session has closed. */
  steps?(request: AgentStepHistoryRequest): Promise<AgentStepHistoryEntry[] | null>
}

export const EMPTY_AGENT_PRESENCE: AgentPresenceSnapshot = Object.freeze({ revision: 0, workspaces: Object.freeze({}) }) as AgentPresenceSnapshot
