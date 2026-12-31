import { describe, expect, it, vi } from 'vitest'
import type { BrowserState } from '../src/shared/types.js'
import { requireTabAgentControl } from '../src/main/mcp/tab-agent-control.js'
import type { McpToolContext, ToolOptions } from '../src/main/mcp/tools/tool-context.js'
import { registerBrowserElementComments } from '../src/main/mcp/tools/browser-element-comments/index.js'
import { registerBrowserNewTab } from '../src/main/mcp/tools/browser-new-tab/index.js'
import { registerBrowserSavedWorkspaces } from '../src/main/mcp/tools/browser-saved-workspaces/index.js'
import { registerBrowserSiteData } from '../src/main/mcp/tools/browser-site-data/index.js'
import { registerBrowserTabs } from '../src/main/mcp/tools/browser-tabs/index.js'
import { registerBrowserTaskRuns } from '../src/main/mcp/tools/browser-task-runs/index.js'
import { registerBrowserUserAttention } from '../src/main/mcp/tools/browser-user-attention/index.js'
import { registerBrowserWorkspaces } from '../src/main/mcp/tools/browser-workspaces/index.js'

const TOOLS: Record<string, (context: McpToolContext) => void> = {
  browser_element_comments: registerBrowserElementComments,
  browser_new_tab: registerBrowserNewTab,
  browser_saved_workspaces: registerBrowserSavedWorkspaces,
  browser_site_data: registerBrowserSiteData,
  browser_tabs: registerBrowserTabs,
  browser_task_runs: registerBrowserTaskRuns,
  browser_user_attention: registerBrowserUserAttention,
  browser_workspaces: registerBrowserWorkspaces
}

// The fake browsers below stub the functions the check goes through; these reach their stubs.
vi.mock('../src/main/browser/agent-pause/agent-pause.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/agent-pause/agent-pause.js')>(),
  isTabAgentPaused: (browser: { isTabAgentPaused: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.isTabAgentPaused(...args),
  isTabTakenOver: (browser: { isTabTakenOver: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.isTabTakenOver(...args),
  hasPausedAgentTab: (browser: { hasPausedAgentTab: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.hasPausedAgentTab(...args)
}))
vi.mock('../src/main/browser/workspace-scope/workspace-scope.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/workspace-scope/workspace-scope.js')>(),
  getMcpGroupState: (browser: { getMcpGroupState: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.getMcpGroupState(...args),
  mcpGroupTabState: (browser: { getMcpGroupState: (id: string) => { tabs: { id: string }[] } }, groupId: string, tabId: string) =>
    browser.getMcpGroupState(groupId).tabs.find((tab) => tab.id === tabId)
}))

/** What the tool itself declares its call may do while agents are paused. */
function whilePaused(name: string, input: Record<string, unknown>) {
  let declared: ToolOptions<undefined>['whilePaused']
  const register = (_name: string, _config: unknown, _handler: unknown, options?: ToolOptions<undefined>) => { declared = options?.whilePaused }
  const passed = (handler: unknown) => handler
  const context = { registerTool: register, registerWorkspaceTool: register, tool: passed, tabTool: passed, withResolvedTargetWakePolicy: passed }
  TOOLS[name]?.(context as unknown as McpToolContext)
  return declared?.(input)
}

function fixture(global = true) {
  const paused = new Set(['blocked'])
  const state = { activeTabId: 'allowed', tabs: [{ id: 'allowed' }, { id: 'blocked' }] } as BrowserState
  const manager = {
    hasPausedAgentTab: () => state.tabs.some(tab => paused.has(tab.id)),
    getMcpGroupState: (id: string) => {
      if (id !== 'workspace') throw new Error('Unknown workspace')
      return state
    },
    isTabAgentPaused: (id: string) => paused.has(id),
    isTabTakenOver: () => false
  }
  return { paused, state, check: (name: string, input: Record<string, unknown>, targeted = false, resolved?: string) =>
    requireTabAgentControl(manager as never, global, whilePaused(name, input), input, targeted, resolved) }
}

describe('per-tab agent authorization', () => {
  it('allows only the resumed tab, resolving omitted targets and rechecking live state', () => {
    const { check, paused, state } = fixture()
    expect(() => check('browser_snapshot', { workspaceId: 'workspace' }, true)).not.toThrow()
    expect(() => check('browser_click', { workspaceId: 'workspace', tabId: 'blocked' }, true)).toThrow(/paused/)
    expect(() => check('browser_click', { workspaceId: 'workspace', tabId: 'missing' }, true)).toThrow(/paused/)
    state.activeTabId = 'blocked'
    expect(() => check('browser_snapshot', { workspaceId: 'workspace' }, true)).toThrow(/paused/)
    expect(() => check('browser_snapshot', { workspaceId: 'workspace' }, true, 'allowed')).not.toThrow()
    paused.add('allowed')
    expect(() => check('browser_snapshot', { workspaceId: 'workspace' }, true, 'allowed')).toThrow(/paused/)
  })

  it.each(['browser_new_tab', 'browser_site_data', 'browser_task_runs', 'browser_saved_workspaces'])('does not lend a tab exception to %s', name => {
    expect(() => fixture().check(name, { workspaceId: 'workspace', tabId: 'allowed' })).toThrow(/paused/)
  })

  it('allows ownership recovery and discovery without allowing workspace creation', () => {
    const { check } = fixture()
    expect(() => check('browser_workspaces', { action: 'resume', workspaceId: 'workspace' })).not.toThrow()
    expect(() => check('browser_workspaces', { action: 'claim-ownership', workspaceId: 'workspace' })).not.toThrow()
    expect(() => check('browser_tabs', { workspaceId: 'workspace' })).not.toThrow()
    expect(() => check('browser_workspaces', { action: 'create' })).toThrow(/paused/)
  })

  it('keeps per-tab pause effective after global resume without blocking an unrelated new workspace', () => {
    const { check } = fixture(false)
    expect(() => check('browser_snapshot', { workspaceId: 'workspace', tabId: 'blocked' }, true)).toThrow(/paused/)
    expect(() => check('browser_snapshot', { workspaceId: 'workspace', tabId: 'allowed' }, true)).not.toThrow()
    expect(() => check('browser_site_data', { workspaceId: 'workspace' })).toThrow(/paused/)
    expect(() => check('browser_workspaces', { action: 'create' })).not.toThrow()
  })

  it('lets an agent wait for the person while they have a tab of its workspace, but not while all agents are paused', () => {
    expect(() => fixture(false).check('browser_user_attention', { workspaceId: 'workspace', action: 'wait' })).not.toThrow()
    expect(() => fixture(true).check('browser_user_attention', { workspaceId: 'workspace', action: 'wait' })).toThrow(/paused/)
    expect(() => fixture(false).check('browser_element_comments', { workspaceId: 'workspace', action: 'list' })).not.toThrow()
    expect(() => fixture(true).check('browser_element_comments', { workspaceId: 'workspace', action: 'list' })).toThrow(/paused/)
  })
})

describe('a tab the person took over', () => {
  function takenOver(global: boolean) {
    const paused = new Set(['taken'])
    const state = { activeTabId: 'taken', tabs: [{ id: 'free' }, { id: 'taken' }] } as BrowserState
    const manager = {
      hasPausedAgentTab: () => state.tabs.some(tab => paused.has(tab.id)),
      getMcpGroupState: () => state,
      isTabAgentPaused: (id: string) => paused.has(id),
      isTabTakenOver: (id: string) => id === 'taken'
    }
    return (input: Record<string, unknown>) => requireTabAgentControl(manager as never, global, undefined, input, true)
  }

  it('tells the agent the person has control and how it hears of the hand back', () => {
    const check = takenOver(false)
    expect(() => check({ workspaceId: 'workspace', tabId: 'taken' })).toThrow(/^Agents are paused for this tab: the person took it over in the Hronaut window and has control\..*handedBack/)
    expect(() => check({ workspaceId: 'workspace' })).toThrow(/took it over/)
    expect(() => check({ workspaceId: 'workspace', tabId: 'free' })).not.toThrow()
  })

  it('gives the general pause message while all agents are paused', () => {
    expect(() => takenOver(true)({ workspaceId: 'workspace', tabId: 'taken' })).toThrow(/^Agents are paused for this target\./)
  })
})
