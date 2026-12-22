import type { Response } from 'express'
import { AGENT_PRESENCE_WINDOW_MS } from './agent-presence.js'
import type { McpClientActivity } from './http-server.js'

type ClientSessions = Iterable<{ client: McpClientActivity }>

/**
 * What each client has open and when it last asked for something. A session counts as connected while a request or its
 * event stream is open and for the presence window after its last request, so a client that quit without closing its
 * session leaves on its own. Times are on the monotonic clock, whatever the wall clock does.
 */
export class ClientConnections {
  /** Each client's open event streams, which keep its session connected but are no requests in progress. */
  private readonly eventStreams = new WeakMap<McpClientActivity, number>()
  private readonly lastRequestTimes = new WeakMap<McpClientActivity, number>()
  /** Each client's requests and streams not yet answered or ended, which closing its session ends. */
  private readonly responses = new WeakMap<McpClientActivity, Set<Response>>()

  requested(client: McpClientActivity, now: number): void {
    this.lastRequestTimes.set(client, now)
  }

  streamOpened(client: McpClientActivity): void {
    this.eventStreams.set(client, (this.eventStreams.get(client) ?? 0) + 1)
  }

  streamClosed(client: McpClientActivity): void {
    const streams = (this.eventStreams.get(client) ?? 1) - 1
    if (streams > 0) this.eventStreams.set(client, streams)
    else this.eventStreams.delete(client)
  }

  responseOpened(client: McpClientActivity, response: Response): void {
    const open = this.responses.get(client) ?? new Set<Response>()
    open.add(response)
    this.responses.set(client, open)
  }

  responseEnded(client: McpClientActivity, response: Response): void {
    this.responses.get(client)?.delete(response)
  }

  openResponses(client: McpClientActivity): Response[] {
    return [...this.responses.get(client) ?? []]
  }

  /** Whether a session still counts as connected: a request or its event stream open, or a request within the window. */
  live(client: McpClientActivity, now: number): boolean {
    return this.hasOpenRequest(client) || now - this.lastRequestAt(client) < AGENT_PRESENCE_WINDOW_MS
  }

  /** Whether a client has a request in progress or its event stream open. */
  hasOpenRequest(client: McpClientActivity): boolean {
    return client.activeRequests > 0 || this.eventStreams.has(client)
  }

  /**
   * The session to let go when there are too many: preferably one with nothing open, as a client that quit without
   * closing its session leaves, then one only waiting on its event stream, and last one with a call in progress; of
   * those, the one whose last request is oldest. Never `kept`, the session just started.
   */
  sessionToEvict(sessions: Iterable<[string, { client: McpClientActivity }]>, kept: string): string | undefined {
    let chosen: { sessionId: string; use: number; seenAt: number } | undefined
    for (const [sessionId, { client }] of sessions) {
      if (sessionId === kept) continue
      const use = client.activeRequests > 0 ? 2 : this.eventStreams.has(client) ? 1 : 0
      const seenAt = this.lastRequestAt(client)
      if (!chosen || use < chosen.use || (use === chosen.use && seenAt < chosen.seenAt)) chosen = { sessionId, use, seenAt }
    }
    return chosen?.sessionId
  }

  /** When an idle session next stops counting as connected, so the status changes without a request. */
  nextExpiry(sessions: ClientSessions, now: number): number | undefined {
    let next: number | undefined
    for (const { client } of sessions) {
      if (!client.initializedAt || this.hasOpenRequest(client)) continue
      const at = this.lastRequestAt(client) + AGENT_PRESENCE_WINDOW_MS
      if (at > now && (next === undefined || at < next)) next = at
    }
    return next
  }

  private lastRequestAt(client: McpClientActivity): number {
    return this.lastRequestTimes.get(client) ?? Number.NEGATIVE_INFINITY
  }
}
