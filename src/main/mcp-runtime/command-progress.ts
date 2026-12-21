/** The shortest time between two reports of how many agent commands run. */
export const COMMAND_PROGRESS_MS = 100

/**
 * Tells the shell how many agent commands run, at once after a quiet moment and then at most every COMMAND_PROGRESS_MS,
 * with the count as it is then. Every command starts and ends, so agents making many short calls sent the shell the
 * whole MCP status twice for each, and it drew each one. The last change always goes out.
 */
export function paceCommandProgress(publish: () => void): () => void {
  let publishedAt = Number.NEGATIVE_INFINITY
  let timer: NodeJS.Timeout | undefined
  const publishNow = (): void => {
    timer = undefined
    publishedAt = performance.now()
    publish()
  }
  return () => {
    if (timer) return
    const wait = publishedAt + COMMAND_PROGRESS_MS - performance.now()
    if (wait <= 0) {
      publishNow()
      return
    }
    timer = setTimeout(() => {
      try { publishNow() } catch (error) { console.error('[mcp] Could not publish command progress:', error) }
    }, wait)
    timer.unref()
  }
}
