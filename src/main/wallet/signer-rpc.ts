import type { MessageKey, MessageParameters } from '../../shared/translate.js'

/** One end of the channel between main and the signer process; each message arrives as a structured clone. */
export interface WalletSignerPort {
  postMessage(message: unknown): void
  onMessage(listener: (message: unknown) => void): void
}

export interface RemoteFailure {
  message: string
  /** The message key of a failure a person can see, which main shows in the interface language. */
  key?: MessageKey
  parameters?: MessageParameters
}

type Operations = object
type Input<Operation> = Operation extends (input: infer Value) => Promise<unknown> ? Value : never
type Output<Operation> = Operation extends (input: never) => Promise<infer Value> ? Value : never

type RpcMessage =
  | { type: 'call'; id: number; operation: string; input: unknown }
  | { type: 'result'; id: number; value: unknown }
  | { type: 'failure'; id: number; failure: RemoteFailure }

export interface WalletSignerRpc<Remote extends Operations> {
  call<Name extends keyof Remote & string>(operation: Name, input: Input<Remote[Name]>): Promise<Output<Remote[Name]>>
  /** Fails every call still waiting, as nothing will answer it. */
  close(error: Error): void
}

function failureOf(error: unknown): RemoteFailure {
  if (!(error instanceof Error)) return { message: String(error) }
  const { key, parameters } = error as Partial<RemoteFailure>
  return { message: error.message, ...(key ? { key } : {}), ...(parameters ? { parameters } : {}) }
}

/** Answers the other end's calls with `handlers` and makes calls of its own; both processes use it. */
export function connectWalletSignerRpc<Remote extends Operations, Local extends Operations>(
  port: WalletSignerPort,
  handlers: Local,
  errorFrom: (failure: RemoteFailure) => Error
): WalletSignerRpc<Remote> {
  const pending = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>()
  let lastId = 0
  let closed: Error | undefined
  const answer = async (id: number, operation: string, input: unknown): Promise<void> => {
    try {
      if (!Object.hasOwn(handlers, operation)) throw new Error('Unknown wallet signer operation')
      const handler = (handlers as Record<string, (value: unknown) => Promise<unknown>>)[operation]!
      const value = await handler(input)
      if (!closed) port.postMessage({ type: 'result', id, value } satisfies RpcMessage)
    } catch (error) {
      if (!closed) port.postMessage({ type: 'failure', id, failure: failureOf(error) } satisfies RpcMessage)
    }
  }
  port.onMessage((received) => {
    const message = received as RpcMessage
    if (message.type === 'call') {
      void answer(message.id, message.operation, message.input)
      return
    }
    const waiting = pending.get(message.id)
    pending.delete(message.id)
    if (message.type === 'result') waiting?.resolve(message.value as never)
    else waiting?.reject(errorFrom(message.failure))
  })
  return {
    call: (operation, input) => new Promise((resolve, reject) => {
      if (closed) {
        reject(closed)
        return
      }
      const id = ++lastId
      port.postMessage({ type: 'call', id, operation, input } satisfies RpcMessage)
      pending.set(id, { resolve, reject })
    }),
    close(error) {
      closed ??= error
      for (const { reject } of pending.values()) reject(error)
      pending.clear()
    }
  }
}
