import { AsyncLocalStorage } from 'node:async_hooks'

interface AgentCall { running: boolean; reaches?: (url: string) => boolean }

const agentCalls = new AsyncLocalStorage<AgentCall>()

/**
 * Runs an agent's tool call. What the call reads of the browser state goes back to the agent, never to the shell as
 * an action's reply, so its reads leave the shell's publications alone (see StatePublication.beforeRead). `reaches`
 * says whether the call's credential covers a website, for what a page embeds from others.
 */
export async function runAgentCall<T>(call: () => Promise<T>, reaches?: (url: string) => boolean): Promise<T> {
  const context: AgentCall = { running: true, reaches }
  return agentCalls.run(context, async () => {
    try {
      return await call()
    } finally {
      // A callback the call left behind, such as a timer it set or a promise handler it attached, keeps its context
      // after the call returned, and what it reads then may be for the shell.
      context.running = false
    }
  })
}

/** Whether this code runs for an agent's tool call that has not returned yet. */
export function inAgentCall(): boolean {
  return agentCalls.getStore()?.running === true
}

/** Whether the agent's call may read or act on a website a page embeds; outside a call nothing limits it. */
export function agentCallReaches(url: string): boolean {
  return agentCalls.getStore()?.reaches?.(url) ?? true
}
