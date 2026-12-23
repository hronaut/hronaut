import { isAgentGuideId, type AgentGuideId } from '../../shared/agent-guides.js'

export const SETUP_FEEDBACK_URL = 'https://hronaut.dev/go/desktop-setup-feedback'
export const SETUP_HELP_URL = 'https://hronaut.dev/go/desktop-setup-help'

export const AGENT_GUIDE_URLS = Object.freeze({
  codex: 'https://hronaut.dev/codex-browser-mcp',
  'claude-code': 'https://hronaut.dev/claude-code-browser-mcp',
  cursor: 'https://hronaut.dev/cursor-browser-mcp',
  vscode: 'https://hronaut.dev/github-copilot-browser-mcp',
  opencode: 'https://hronaut.dev/opencode-browser-mcp',
  'gemini-cli': 'https://hronaut.dev/gemini-cli-browser-mcp',
  antigravity: 'https://hronaut.dev/antigravity-browser-mcp',
  goose: 'https://hronaut.dev/goose-browser-mcp',
  cline: 'https://hronaut.dev/cline-browser-mcp',
  'zoo-code': 'https://hronaut.dev/zoo-code-browser-mcp',
  kiro: 'https://hronaut.dev/kiro-browser-mcp',
  kilo: 'https://hronaut.dev/kilo-code-browser-mcp',
  'jetbrains-junie': 'https://hronaut.dev/jetbrains-junie-browser-mcp',
  'devin-local': 'https://hronaut.dev/devin-local-browser-mcp',
  zed: 'https://hronaut.dev/zed-browser-mcp',
  'mistral-vibe': 'https://hronaut.dev/mistral-vibe-browser-mcp',
  warp: 'https://hronaut.dev/warp-browser-mcp',
  windsurf: 'https://hronaut.dev/setup#client-configurations',
  'grok-build': 'https://hronaut.dev/grok-build-browser-mcp',
  'qwen-code': 'https://hronaut.dev/qwen-code-browser-mcp',
  generic: 'https://hronaut.dev/setup#client-configurations'
} as const satisfies Readonly<Record<AgentGuideId, `https://hronaut.dev/${string}`>>)

export function setupFeedbackHandler(openExternal: (url: string) => Promise<unknown>): () => Promise<void> {
  return async () => { await openExternal(SETUP_FEEDBACK_URL) }
}

export function setupHelpHandler(openExternal: (url: string) => Promise<unknown>): () => Promise<void> {
  return async () => { await openExternal(SETUP_HELP_URL) }
}

export function agentGuideHandler(openExternal: (url: string) => Promise<unknown>): (event: unknown, clientId: unknown) => Promise<void> {
  return async (_event, clientId) => {
    if (!isAgentGuideId(clientId)) {
      throw new TypeError('Invalid Hronaut Home agent guide ID')
    }
    await openExternal(AGENT_GUIDE_URLS[clientId])
  }
}
