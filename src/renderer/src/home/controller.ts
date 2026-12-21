import { agentStepKind } from '../../../shared/agent-steps.js'
import { agentStatus, agentStatusText, agentStatusTone } from '../../../shared/agent-status.js'
import type { HomeBootstrap, HomeDashboard, HronautHomeApi } from '../../../shared/home.js'
import { element, errorText, escapeText as h, interpolate, messageAt, pluralText, remember, renderStatus } from './dom.js'
import { mountAgentList } from './agent-list.js'
import { mountWorkspaces } from './workspaces.js'
import { mountTabs } from './tabs.js'
import { mountClaudeSetup } from './claude-setup.js'
import { mcpPortProblem } from '../../../shared/mcp-port.js'

export function mountHome(data: HomeBootstrap, api: HronautHomeApi, load: typeof fetch = fetch) {
  const { guides, locale } = data
  const messages = data.messages.home
  const library = data.messages.workspaceLibrary
  const mission = messages.mission
  let hasWorkspaces = data.workspaces.mcpTabGroups.length > 0 || data.workspaces.savedTabGroups.length > 0
  let workspaceState = data.workspaces
  // Three views: Tabs, Workspaces and Agents. Agents holds its own sections: the connected agents with their live
  // activity, connecting one, the overview and the tool library.
  const sections = ['tabs', 'workspaces', 'agents'] as const
  type Section = typeof sections[number]
  const agentViews = ['connected', 'connect', 'overview', 'tools'] as const
  type AgentView = typeof agentViews[number]
  type View = Exclude<Section, 'agents'> | AgentView
  const isAgentView = (value: unknown): value is AgentView => agentViews.includes(value as AgentView)
  const isView = (value: unknown): value is View => value === 'tabs' || value === 'workspaces' || isAgentView(value)
  const sectionOf = (view: View): Section => isAgentView(view) ? 'agents' : view
  let dashboard = data.dashboard
  const revision = dashboard.presentationRevision
  const lifetime = new AbortController()
  const signal = lifetime.signal
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (callback: () => void, delay: number): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(() => { timers.delete(timer); if (!signal.aborted) callback() }, delay)
    timers.add(timer); return timer
  }
  const text = (id: string, value: string | number): void => {
    const target = element(id)
    const next = String(value)
    if (target.textContent !== next) target.textContent = next
  }
  // Disabling the focused button while its action runs sends Chromium's focus to the page body, so the next Tab would
  // start at the top of Home. The button gets it back once it works again, unless the person moved the focus.
  const giveFocusBack = (button: HTMLButtonElement, hadFocus: boolean): void => {
    if (!hadFocus) return
    const restore = (): void => {
      const active = document.activeElement
      if (button.disabled || !button.isConnected || button.closest('[hidden]') || (active && active !== document.body)) return
      button.focus({ preventScroll: true })
    }
    // A guide or VS Code opening in front of Hronaut takes the window's focus; the button gets it when the person is back.
    if (document.hasFocus()) restore()
    else window.addEventListener('focus', restore, { once: true, signal })
  }
  // Each count takes the form its language uses for it: 1 клієнт, 2 клієнти, 5 клієнтів.
  const count = (message: string, value: number): string => pluralText(locale, message, value)
  const node = (tag: string, className: string, value = ''): HTMLElement => {
    const created = document.createElement(tag)
    if (className) created.className = className
    created.textContent = value
    return created
  }
  let selectedGuide = guides.find(guide => guide.id === remember('hronaut.home.guide'))?.id ?? guides[0]!.id
  // An agent found on this computer becomes the first guide until the person picks one.
  let guideChosen = guides.some(guide => guide.id === remember('hronaut.home.guide'))
  let guideSequence = 0
  let vscodeSequence = 0
  const guideButton = document.querySelector<HTMLButtonElement>('[data-agent-guide]')!
  const vscodeButton = document.querySelector<HTMLButtonElement>('[data-vscode-install]')
  type CopyState = { label: string; title: string; sequence: number; timer?: ReturnType<typeof setTimeout> }
  const copyStates = new Map<HTMLButtonElement, CopyState>()
  let copyFeedbackSequence = 0
  const guideLabel = (): string => interpolate(messages.connect.openGuide, { name: guides.find(guide => guide.id === selectedGuide)!.name })
  const resetCopies = (): void => {
    copyFeedbackSequence++
    copyStates.forEach((state, button) => {
      if (!button.dataset.copyTarget?.startsWith('guide-')) return
      state.sequence++; clearTimeout(state.timer)
      button.textContent = state.label; button.title = state.title
    })
    text('copy-status', '')
  }
  const claudeSetup = mountClaudeSetup(data, api, signal)
  function renderGuide(): void {
    const guide = guides.find(guide => guide.id === selectedGuide)!
    claudeSetup.show(guide.id === 'claude-code')
    document.querySelectorAll<HTMLButtonElement>('[data-guide]').forEach(button => {
      const active = button.dataset.guide === selectedGuide
      button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active))
    })
    text('guide-name', guide.name); text('guide-note', guide.note); text('guide-location', guide.location); text('guide-code', guide.code)
    element('guide-setup').hidden = !guide.setupCommand; text('guide-setup-command', guide.setupCommand ?? '')
    element('guide-verify').hidden = !guide.verifyCommand; text('guide-verify-command', guide.verifyCommand ?? '')
    guideSequence++; vscodeSequence++
    guideButton.disabled = false; guideButton.title = ''; guideButton.textContent = guideLabel(); text('guide-open-status', '')
    if (vscodeButton) {
      element('guide-primary-action').hidden = guide.action !== 'open-vscode-install'
      vscodeButton.disabled = false; vscodeButton.title = ''; text('guide-primary-status', '')
    }
    resetCopies()
  }
  const agentList = element('agent-list')
  for (const guide of guides) {
    const button = document.createElement('button')
    button.type = 'button'; button.className = 'agent-button'; button.dataset.guide = guide.id; button.textContent = guide.name
    button.addEventListener('click', () => { selectedGuide = guide.id; guideChosen = true; remember('hronaut.home.guide', guide.id); renderGuide() }, { signal })
    agentList.append(button)
  }
  guideButton.addEventListener('click', async () => {
    if (guideButton.disabled) return
    const sequence = ++guideSequence
    const hadFocus = document.activeElement === guideButton
    guideButton.disabled = true; guideButton.title = ''; text('guide-open-status', ''); guideButton.textContent = guideLabel()
    try {
      if (!api?.openAgentGuide) throw new Error(messages.connect.guideUnavailable)
      await api.openAgentGuide(selectedGuide)
    } catch (error) {
      if (sequence !== guideSequence || signal.aborted) return
      guideButton.title = errorText(error, messages.connect.guideUnavailable)
      text('guide-open-status', guideButton.title); guideButton.textContent = `${messages.journey.retry} · ${guideLabel()}`
    } finally {
      if (sequence === guideSequence && !signal.aborted) { guideButton.disabled = false; giveFocusBack(guideButton, hadFocus) }
    }
  }, { signal })
  vscodeButton?.addEventListener('click', async () => {
    if (vscodeButton.disabled) return
    const sequence = ++vscodeSequence
    const hadFocus = document.activeElement === vscodeButton
    vscodeButton.disabled = true; text('guide-primary-status', messages.connect.openingVsCode)
    try {
      if (!api?.openVsCodeInstall) throw new Error(messages.connect.vscodeUnavailable)
      await api.openVsCodeInstall()
      if (sequence === vscodeSequence && !signal.aborted) text('guide-primary-status', messages.connect.vscodeOpened)
    } catch (error) {
      if (sequence === vscodeSequence && !signal.aborted) {
        text('guide-primary-status', messages.connect.vscodeFailed)
        vscodeButton.title = errorText(error, messages.connect.vscodeUnavailable)
      }
    } finally {
      if (sequence === vscodeSequence && !signal.aborted) { vscodeButton.disabled = false; giveFocusBack(vscodeButton, hadFocus) }
    }
  }, { signal })
  for (const [id, method, status, unavailable, label] of [
    ['support-feedback', 'openSetupFeedback', 'support-feedback-status', messages.support.feedbackUnavailable, messages.support.reportTrouble],
    ['support-troubleshoot', 'openSetupHelp', 'support-help-status', messages.support.troubleshootUnavailable, messages.support.troubleshoot]
  ] as const) {
    const button = element<HTMLButtonElement>(id)
    button.addEventListener('click', async () => {
      if (button.disabled) return
      const hadFocus = document.activeElement === button
      button.disabled = true; button.title = ''; button.textContent = label; text(status, '')
      try { if (!api?.[method]) throw new Error(unavailable); await api[method]() }
      catch (error) {
        if (signal.aborted) return
        button.title = errorText(error, unavailable)
        text(status, button.title); button.hidden = false; button.textContent = `${messages.journey.retry} · ${label}`
      } finally { if (!signal.aborted) { button.disabled = false; giveFocusBack(button, hadFocus) } }
    }, { signal })
  }
  document.querySelectorAll<HTMLButtonElement>('[data-copy-target]').forEach(button => {
    const state: CopyState = { label: button.textContent ?? '', title: button.title, sequence: 0 }
    copyStates.set(button, state)
    button.addEventListener('click', async () => {
      const target = element(button.dataset.copyTarget!)
      const value = target.textContent ?? ''
      const sequence = ++state.sequence
      const feedbackSequence = ++copyFeedbackSequence
      clearTimeout(state.timer); button.textContent = state.label; button.title = state.title; text('copy-status', '')
      try {
        if (!api?.copyText) throw new Error(messages.copy.unavailable)
        await api.copyText(value)
        if (signal.aborted || sequence !== state.sequence || target.textContent !== value) return
        button.textContent = messages.copy.copied
      } catch (error) {
        if (signal.aborted || sequence !== state.sequence || target.textContent !== value) return
        button.textContent = messages.copy.failed
        button.title = errorText(error, messages.copy.rejected)
        if (feedbackSequence === copyFeedbackSequence) {
          text('copy-status', `${messages.copy.failed} ${messages.copy.rejected}`)
          const selection = window.getSelection(); const range = document.createRange()
          range.selectNodeContents(target); selection?.removeAllRanges(); selection?.addRange(range)
        }
      }
      state.timer = later(() => { if (sequence === state.sequence) { button.textContent = state.label; button.title = state.title } }, 1200)
    }, { signal })
  })
  let observedTools: string[] | null = null
  function renderReadiness(): void {
    const report = structuredClone(dashboard.readiness)
    if (observedTools !== null) {
      const advertised = [...new Set(dashboard.tools.map(tool => tool.name).filter(name => /^(?:browser|wallet)_[a-z0-9_]{1,80}$/.test(name)))].sort()
      const missing = advertised.filter(name => !observedTools!.includes(name))
      const complete = advertised.length > 0 && !missing.length
      report.checks.clientVisibility = { state: complete ? 'client_tools_verified' : 'partial_tool_inventory', nextAction: complete ? 'none' : 'list_tools_in_active_client', evidence: { observedToolCount: advertised.length - missing.length, missingToolCount: missing.length, ...(missing.length ? { missingTools: missing.slice(0, 12) } : {}) } }
    }
    // Each check in words; its typed state stays in the copied diagnostic below. Built as nodes: the pasted tool list
    // feeds this report, so none of it is read as markup.
    const tone = (state: string): 'ok' | 'failed' | 'pending' => /_(?:ready|initialized|advertised|verified)$/u.test(state) ? 'ok' : state === 'blocked' || state.endsWith('_failed') ? 'failed' : 'pending'
    element('readiness-checks').replaceChildren(...Object.entries(report.checks).map(([name, check]) => {
      const state = tone(check.state)
      const dot = node('span', `readiness-dot ${state}`)
      dot.setAttribute('aria-hidden', 'true')
      const title = node('div', 'readiness-title')
      title.append(node('strong', '', messages.readiness.checks[name as keyof typeof report.checks]), node('span', `readiness-tone ${state}`, mission.checks[state]))
      const words = node('div', '')
      words.append(title, node('span', 'readiness-next', messages.readiness.nextAction[check.nextAction]))
      const row = node('div', 'readiness-check')
      row.append(dot, words)
      return row
    }))
    text('readiness-report', JSON.stringify(report, null, 2))
  }
  element('readiness-verify').addEventListener('click', () => {
    observedTools = [...new Set(Array.from(element<HTMLTextAreaElement>('readiness-tool-inventory').value.matchAll(/(?:^|[^a-z0-9_])((?:browser|wallet)_[a-z0-9_]{1,80})(?=$|[^a-z0-9_])/g), match => match[1]!))]
    renderReadiness()
  }, { signal })
  let renderedCatalog = ''
  function renderTools(): void {
    const query = element<HTMLInputElement>('tool-search').value.trim().toLocaleLowerCase(locale)
    const terms = query.split(/\s+/).filter(Boolean)
    const tools = dashboard.tools.filter(tool => {
      const text = `${tool.name} ${tool.category} ${tool.description}`.toLocaleLowerCase(locale)
      return terms.every(term => text.includes(term))
    })
    element('tool-empty').hidden = !query || tools.length > 0
    if (JSON.stringify(tools) === renderedCatalog) return
    renderedCatalog = JSON.stringify(tools)
    const grid = element('tool-grid')
    const focused = grid.contains(document.activeElement) ? document.activeElement as HTMLElement : null
    const existing = new Map(Array.from(grid.children, child => [(child as HTMLElement).dataset.tool, child as HTMLDetailsElement]))
    const names = new Set(tools.map(tool => tool.name))
    for (const [name, child] of existing) if (!names.has(name ?? '')) child.remove()
    tools.forEach((tool, index) => {
      let details = existing.get(tool.name)
      if (!details) {
        details = document.createElement('details'); details.className = 'tool'; details.dataset.tool = tool.name
        const summary = document.createElement('summary')
        const heading = document.createElement('span'); heading.className = 'tool-top'
        const name = document.createElement('code')
        const category = document.createElement('span'); category.className = 'category'
        heading.append(name, category); summary.append(heading)
        details.append(summary, document.createElement('p'))
      }
      details.querySelector('code')!.textContent = tool.name
      details.querySelector('.category')!.textContent = tool.category
      details.querySelector('p')!.textContent = tool.description
      if (grid.children[index] !== details) grid.insertBefore(details, grid.children[index] ?? null)
    })
    if (focused?.isConnected && document.activeElement !== focused) focused.focus()
  }
  const relativeTime = (value: string): string => {
    const elapsed = Date.now() - new Date(value).getTime()
    if (elapsed < 5000) return messages.relativeTime.now
    if (elapsed < 3600000) return interpolate(messages.relativeTime[elapsed < 60000 ? 'seconds' : 'minutes'], { count: new Intl.NumberFormat(locale).format(Math.floor(elapsed / (elapsed < 60000 ? 1000 : 60000))) })
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  }
  /** Agents Home can name: none while the MCP server is not ready. */
  const connectedAgents = () => dashboard.status === 'ready' ? dashboard.agents ?? [] : []
  /** "3 open · 1 archived", or what workspaces are for while there are none. */
  const workspaceSummary = (): string => {
    const open = workspaceState.mcpTabGroups.length
    const archived = workspaceState.savedTabGroups.length
    if (!open && !archived) return library.description
    return [count(library.openCount, open), ...(archived ? [count(library.archivedCount, archived)] : [])].join(' · ')
  }
  /** What the agents section in view is for; the connected agents say how many there are. */
  const agentSummary = (view: AgentView): string => {
    const agents = connectedAgents().length
    if (view === 'connected') return agents ? count(mission.agentsConnected, agents) : messages.connect.description
    return view === 'connect' ? messages.connect.description : view === 'overview' ? messages.activity.description : messages.tools.description
  }
  /** One header for every view: its name and what it holds, never a greeting. */
  function renderHeading(): void {
    const section = sectionOf(selectedView)
    text('home-view-title', section === 'tabs' ? data.messages.tabSearch.heading : section === 'workspaces' ? library.title : messages.navigation.agents)
    text('home-view-description', section === 'tabs' ? tabs.summary() : section === 'workspaces' ? workspaceSummary() : agentSummary(selectedView as AgentView))
  }
  /** The connected agents, grouped by client, with the workspace each one is in. */
  const connectedAgentList = mountAgentList(data, signal)
  function renderAgents(): void {
    connectedAgentList.update(dashboard.agents ?? [], {
      ready: dashboard.status === 'ready',
      status: agentStatusText(agentStatus(dashboard.status, dashboard.agents ?? []), data.messages.agentStatus, locale),
      workspace: id => {
        const group = workspaceState.mcpTabGroups.find(candidate => candidate.id === id)
        return group && { name: group.name, color: group.color }
      }
    })
  }
  function update(next: HomeDashboard): void {
    if (signal.aborted) return
    dashboard = next
    document.documentElement.dataset.theme = dashboard.theme ?? 'light'
    const status = dashboard.status
    const statusLabels = { starting: messages.status.starting, ready: messages.status.online, paused: messages.status.paused, error: messages.status.error }
    // One wording with the toolbar; the server's own state and any error stay under Details.
    const agents = agentStatus(status, dashboard.agents ?? [])
    renderStatus(element('server-state'), agentStatusTone(agents.kind), agentStatusText(agents, data.messages.agentStatus, locale))
    renderAgents(); renderHeading()
    workspaces.setLive(dashboard)
    claudeSetup.update(dashboard)
    renderSetupOffer()
    renderPortProblem()
    text('server-detail', status === 'error' ? `${statusLabels.error}: ${dashboard.error ?? messages.status.unknownError}` : statusLabels[status])
    text('active-count', status === 'paused' ? messages.status.pausedValue : status === 'error' ? messages.status.unavailable : status === 'starting' ? messages.status.startingValue : count(messages.status.active, dashboard.activeRequests))
    text('request-count', dashboard.totalRequests ? count(messages.counts.requestsHandled, dashboard.totalRequests) : messages.status.waiting)
    text('client-count', count(messages.counts.clients, dashboard.clients.length))
    text('tool-count', count(messages.counts.tools, dashboard.tools.length))
    text('server-version', `Hronaut ${dashboard.version}`)
    const completed = dashboard.completedToolCalls || 0
    const successful = Math.max(0, completed - dashboard.toolMetrics.reduce((total, metric) => total + metric.failures, 0))
    text('activity-count', count(messages.counts.actions, completed))
    text('completed-count', new Intl.NumberFormat(locale).format(completed)); text('tool-types-count', dashboard.toolMetrics.length)
    text('success-rate', completed ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(successful / completed) : '—')
    renderReadiness()
    text('support-kicker', successful ? messages.support.activeKicker : messages.support.kicker)
    text('support-heading', successful ? count(messages.support.activeHeading, successful) : completed ? messages.support.failedHeading : messages.support.heading)
    text('support-message', successful ? messages.support.activeMessage : completed ? messages.support.failedMessage : messages.support.message)
    const help = element<HTMLButtonElement>('support-troubleshoot')
    // It stays while the person is on it, or waits for it, which takes its focus.
    help.hidden = successful > 0 && document.activeElement !== help && !help.disabled && !element('support-help-status').textContent
    if (!element('support-feedback-status').textContent) text('support-feedback', successful ? messages.support.feedback : messages.support.reportTrouble)
    element('support-recommend').hidden = !successful; element('support-welcome').hidden = successful > 0; element('support-recommend-privacy').hidden = !successful
    const outcomes = { succeeded: messages.activity.done, failed: messages.activity.failed, cancelled: messages.activity.cancelled, blocked: messages.activity.blocked, 'timed-out': messages.activity.timedOut, interrupted: messages.activity.interrupted, 'outcome-unknown': messages.activity.unknown }
    element('activity-list').innerHTML = dashboard.recentActivity.length ? dashboard.recentActivity.slice(0, 8).map(activity => {
      const outcome = activity.result.outcome
      // Plain words, as in the live activity: what was done, or what was tried when it did not succeed. The tool's name
      // and timing stay in the row's tooltip.
      const technical = `${activity.toolName} · ${new Intl.NumberFormat(locale).format(activity.durationMs)} ms`
      const words = messageAt(data.messages, `shell.${outcome === 'succeeded' ? 'agentCard' : 'agents'}.steps.${agentStepKind(activity.toolName)}`)
      return `<div class="activity-item" title="${h(technical)}"><div><div class="activity-step">${h(words)}</div><div class="activity-meta">${h(relativeTime(activity.completedAt))}</div></div><span class="outcome ${outcome === 'succeeded' ? '' : outcome === 'failed' ? 'failed' : 'attention'}">${h(outcomes[outcome])}</span></div>`
    }).join('') : `<div class="empty"><div><strong>${h(messages.activity.emptyHeading)}</strong><span>${h(messages.activity.emptyDescription)}</span></div></div>`
    text('connection-note', dashboard.clients.length ? messages.journey.observed : messages.journey.waiting)
    const verified = dashboard.readiness.checks.probe.state === 'probe_verified'
    text('connection-probe', messages.readiness.nextAction[dashboard.readiness.checks.probe.nextAction])
    if (verified) remember('hronaut.home.onboarded', 'true')
    renderOnboarding()
    element('onboarding-client').dataset.complete = String(dashboard.readiness.checks.initialization.state === 'client_initialized')
    element('onboarding-connection').dataset.complete = String(dashboard.readiness.checks.initialization.state === 'client_initialized')
    element('onboarding-probe').dataset.complete = String(verified)
    // Built as nodes, so nothing a client reports, such as its name or version, is read as markup.
    const connection = (client: HomeDashboard['clients'][number]): HTMLElement => {
      const words = node('div', '')
      words.append(
        node('div', 'client-name', client.name),
        node('div', 'client-meta', `${client.version ?? messages.connections.versionUnknown} · ${relativeTime(client.lastSeenAt)} · ${count(messages.counts.requests, client.requestCount)}`)
      )
      const row = node('div', 'connection')
      row.append(
        node('span', 'client-icon', client.name.trim().charAt(0)),
        words,
        node('span', client.activeRequests ? 'connection-state active' : 'connection-state', client.activeRequests ? messages.connections.active : messages.connections.recent)
      )
      return row
    }
    const noConnections = (): HTMLElement => {
      const words = node('div', '')
      words.append(node('strong', '', messages.connections.emptyHeading), node('span', '', messages.connections.emptyDescription))
      const empty = node('div', 'empty')
      empty.append(words)
      return empty
    }
    element('connections').replaceChildren(...(dashboard.clients.length ? dashboard.clients.map(connection) : [noConnections()]))
    renderTools()
  }
  /** A busy or refused port says so and offers the free port main found; anything else stays under Details. */
  let portSequence = 0
  let portFailure: { outcome: 'taken' | 'failed'; port: number } | null = null
  function renderPortProblem(): void {
    const problem = mcpPortProblem(dashboard)
    element('mcp-port-problem').hidden = !problem
    if (!problem) { portFailure = null; return }
    const mcp = data.messages.runtime.mcp
    const suggested = dashboard.suggestedPort
    // Only changed text is written: Home refreshes every few seconds and the section is an alert.
    text('mcp-port-problem-text', `${interpolate(mcp[problem.key], { port: problem.port })} ${suggested ? mcp.portNote : mcp.portNoneFree}`)
    element<HTMLButtonElement>('mcp-port-use').hidden = !suggested
    if (suggested) text('mcp-port-use', interpolate(mcp.usePort, { port: suggested }))
    text('mcp-port-status', portFailure ? interpolate(portFailure.outcome === 'taken' ? mcp.portTaken : mcp.portMoveFailed, { port: portFailure.port }) : '')
  }
  element<HTMLButtonElement>('mcp-port-use').addEventListener('click', async () => {
    const button = element<HTMLButtonElement>('mcp-port-use')
    const port = dashboard.suggestedPort
    if (!port || button.disabled || !api?.useMcpPort) return
    const current = ++portSequence
    const hadFocus = document.activeElement === button
    button.disabled = true
    portFailure = null
    text('mcp-port-status', '')
    try {
      // Home reloads on the new address once the listener moves; a taken port comes back with the next offer.
      const result = await api.useMcpPort(port)
      if (current === portSequence && !signal.aborted && (result.outcome === 'taken' || result.outcome === 'failed')) {
        portFailure = { outcome: result.outcome, port: result.port }
        renderPortProblem()
      }
    } catch {
      if (current === portSequence && !signal.aborted) { portFailure = { outcome: 'failed', port }; renderPortProblem() }
    } finally {
      if (current === portSequence && !signal.aborted) { button.disabled = false; giveFocusBack(button, hadFocus) }
    }
  }, { signal })
  /** First run: offer to add Hronaut to Claude Code when it is installed and not set up for this address. */
  function renderSetupOffer(): void {
    const offered = claudeSetup.offered()
    // One filled action per panel: the setup Hronaut can do itself, or else the guides.
    element('onboarding-claude-setup').hidden = !offered
    const connect = element('onboarding-connect')
    connect.classList.toggle('workspace-primary', !offered)
    connect.textContent = offered ? messages.connect.another : messages.connect.heading
    text('onboarding-description', offered ? messages.connect.claudeSetup.firstRun : messages.connect.description)
  }
  element('onboarding-claude-setup').addEventListener('click', () => {
    selectedGuide = 'claude-code'; guideChosen = true; remember('hronaut.home.guide', selectedGuide)
    selectView('connect'); renderGuide(); claudeSetup.start()
  }, { signal })
  void claudeSetup.refresh().then(state => {
    if (!state || signal.aborted) return
    const found = guides.filter(guide => state.detected.includes(guide.id))
    // Found agents lead the list, each marked, in the guides' own order, without taking keyboard focus away.
    const focused = document.activeElement
    for (const guide of [...found].reverse()) {
      const button = agentList.querySelector<HTMLButtonElement>(`[data-guide="${guide.id}"]`)
      if (!button) continue
      if (!button.querySelector('.agent-found')) {
        const mark = document.createElement('span')
        mark.className = 'agent-found'
        mark.textContent = messages.connect.claudeSetup.found
        button.append(mark)
      }
      agentList.prepend(button)
    }
    if (focused instanceof HTMLElement && focused !== document.activeElement) focused.focus({ preventScroll: true })
    // The first found agent's guide, unless the person picked one before or is already reading the guides.
    if (!guideChosen && selectedView !== 'connect' && found[0] && found[0].id !== selectedGuide) { selectedGuide = found[0].id; renderGuide() }
    renderSetupOffer()
  })
  function renderOnboarding(): void {
    element('home-onboarding').hidden = dashboard.readiness.checks.probe.state === 'probe_verified' || remember('hronaut.home.onboarded') === 'true' || hasWorkspaces
  }
  const workspaces = mountWorkspaces(data, api, signal, state => {
    hasWorkspaces = state.mcpTabGroups.length > 0 || state.savedTabGroups.length > 0
    workspaceState = state
    renderOnboarding()
    renderAgents()
    renderHeading()
  })
  let selectedView: View = 'workspaces'
  const savedView = remember('hronaut.home.view.v2')
  if (isView(savedView)) selectedView = savedView
  // Agents opens on the section last shown there; at first, on the connected agents once one is, else on connecting one.
  // Connecting one is a task, so once an agent is connected Agents opens on the connected agents instead.
  let agentView: AgentView | null = null
  const savedAgentView = remember('hronaut.home.agents.view')
  if (isAgentView(savedAgentView)) agentView = savedAgentView
  const tabs = mountTabs(data, api, signal, () => { if (selectedView === 'tabs') renderHeading() })
  /** Shows a view, or Agents on its last section. Focus goes to the tab chosen: Agents' own, or the section's. */
  function selectView(target: View | 'agents', focus = false): void {
    const connected = connectedAgents().length > 0
    const view: View = target !== 'agents' ? target : agentView && !(agentView === 'connect' && connected) ? agentView : connected ? 'connected' : 'connect'
    const section = sectionOf(view)
    selectedView = view
    if (isAgentView(view)) { agentView = view; remember('hronaut.home.agents.view', view) }
    document.documentElement.dataset.homeSelectedView = view
    sections.forEach(id => {
      const button = element<HTMLButtonElement>(`home-tab-${id}`)
      button.setAttribute('aria-selected', String(id === section)); button.tabIndex = id === section ? 0 : -1
      element(id === 'agents' ? 'home-agents-view' : `home-${id}`).hidden = id !== section
    })
    agentViews.forEach(id => {
      const button = element<HTMLButtonElement>(`agents-section-${id}`)
      // The section shown keeps its place in the Tab order while another view shows, as the open collection does.
      button.setAttribute('aria-selected', String(id === agentView)); button.tabIndex = id === (agentView ?? 'connected') ? 0 : -1
      element(`home-${id}`).hidden = id !== view
    })
    tabs.setVisible(view === 'tabs')
    renderHeading()
    if (focus) element(target === 'agents' || !isAgentView(view) ? `home-tab-${section}` : `agents-section-${view}`).focus()
    remember('hronaut.home.view.v2', view)
    if (view === 'connect') {
      const selected = document.querySelector<HTMLElement>(`[data-guide="${selectedGuide}"]`)!
      if (!selected.hidden) agentList.scrollTop += selected.getBoundingClientRect().top - agentList.getBoundingClientRect().top
    }
  }
  // Arrow keys, Home and End move along a tab list and show the tab reached, as the tabs pattern asks.
  const tabList = <T extends View | 'agents'>(list: readonly T[], id: (view: T) => string): void => list.forEach((view, index) => {
    const button = element(id(view))
    button.addEventListener('click', () => selectView(view), { signal })
    button.addEventListener('keydown', event => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      const next = event.key === 'ArrowRight' ? (index + 1) % list.length : event.key === 'ArrowLeft' ? (index + list.length - 1) % list.length : event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : -1
      if (next >= 0) { event.preventDefault(); selectView(list[next]!, true) }
    }, { signal })
  })
  tabList(sections, view => `home-tab-${view}`)
  tabList(agentViews, view => `agents-section-${view}`)
  document.querySelectorAll<HTMLElement>('[data-open-view]').forEach(button => button.addEventListener('click', () => {
    const target = button.dataset.openView
    if (target !== 'agents' && !isView(target)) return
    // The connection check's link leads to the checks themselves, not to Details folded over them.
    if (button.dataset.openDetails !== undefined) document.querySelector<HTMLDetailsElement>('.overview-details')!.open = true
    selectView(target, true)
  }, { signal }))
  // Details opens over the page, so it closes on Escape, a click elsewhere or focus moving past it, as a menu does.
  const statusDetails = document.querySelector<HTMLDetailsElement>('.status-details')!
  document.addEventListener('click', event => {
    if (statusDetails.open && !statusDetails.contains(event.target as Node)) statusDetails.open = false
  }, { signal })
  document.addEventListener('focusin', event => {
    if (statusDetails.open && !statusDetails.contains(event.target as Node)) statusDetails.open = false
  }, { signal })
  // Escape works while focus is on the page too, as after clicking its text; focus returns to Details from inside it.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || !statusDetails.open) return
    event.preventDefault()
    const inside = statusDetails.contains(event.target as Node)
    statusDetails.open = false
    if (inside) statusDetails.querySelector('summary')?.focus()
  }, { signal })
  const unsubscribe = api?.onShowWorkspaces?.(() => selectView('workspaces'))
  // Search tabs: the Tabs view with its search field focused.
  const unsubscribeShowTabs = api?.onShowTabs?.(() => { selectView('tabs'); tabs.present() })
  element<HTMLInputElement>('agent-search').addEventListener('input', event => {
    const query = (event.target as HTMLInputElement).value.trim().toLocaleLowerCase(locale)
    let visible = 0
    document.querySelectorAll<HTMLButtonElement>('[data-guide]').forEach(button => { button.hidden = !guides.find(guide => guide.id === button.dataset.guide)!.name.toLocaleLowerCase(locale).includes(query); if (!button.hidden) visible++ })
    element('agent-empty').hidden = visible > 0
  }, { signal })
  element('tool-search').addEventListener('input', renderTools, { signal })
  for (const id of ['agent-search', 'tool-search']) element<HTMLInputElement>(id).addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return
    const input = event.currentTarget as HTMLInputElement
    input.value = ''; input.dispatchEvent(new Event('input'))
  }, { signal })
  let requestSequence = 0
  // A refresh always reads, and the newest read wins. Main's change notices wait for a read in flight and then read
  // once more, so under a busy agent a slow read is never dropped for a newer one that is dropped in turn.
  let reading: Promise<void> | null = null
  let readAgain = false
  function refresh(): Promise<void> {
    const current = read()
    reading = current
    void current.finally(() => {
      if (reading !== current) return
      reading = null
      if (readAgain && !signal.aborted) { readAgain = false; void refresh() }
    })
    return current
  }
  function refreshSoon(): void {
    if (reading) readAgain = true
    else void refresh()
  }
  // Main answers a read at once. A read with no answer by then counts as failed, so the next one still comes and Home
  // never stops showing what agents do; it would otherwise wait for that read forever.
  const READ_LIMIT_MS = 10_000
  async function read(): Promise<void> {
    if (signal.aborted) return
    void workspaces.refresh()
    // The Tabs view reads while it shows; a hidden Home reads its tabs once shown again.
    if (!document.hidden) void tabs.refresh()
    const sequence = ++requestSequence
    const attempt = new AbortController()
    const abandon = (): void => attempt.abort()
    signal.addEventListener('abort', abandon, { once: true })
    const limit = later(abandon, READ_LIMIT_MS)
    try {
      const response = await load('hronaut://home/api/status', { cache: 'no-store', signal: attempt.signal })
      if (!response.ok) throw new Error('Local status unavailable')
      const next = await response.json() as HomeDashboard
      if (signal.aborted || sequence !== requestSequence) return
      if (!next || typeof next.version !== 'string' || !Number.isFinite(next.activeRequests) || !Array.isArray(next.clients) || !Array.isArray(next.tools) || !next.readiness) throw new Error('Invalid local status response')
      if (next.presentationRevision !== revision) { window.location.reload(); return }
      update(next)
    } catch {
      if (signal.aborted || sequence !== requestSequence) return
      renderStatus(element('server-state'), 'error', messages.status.unavailable)
      text('server-detail', messages.status.reconnecting); text('active-count', messages.status.unavailable); text('request-count', messages.status.reconnecting); text('connection-note', messages.journey.unavailable)
      text('connection-probe', messages.journey.unavailable)
    } finally {
      clearTimeout(limit); timers.delete(limit)
      signal.removeEventListener('abort', abandon)
    }
  }
  async function poll(): Promise<void> { await refresh(); if (!signal.aborted) later(() => void poll(), 2000) }
  // Main says when agents change; reading at most every 250 ms keeps a busy agent from flooding Home. Polling stays as
  // the fallback. A hidden Home reads once it is shown again.
  let changeQueued = false
  let changedWhileHidden = false
  const unsubscribeChanges = api?.onChanged?.(() => {
    if (changeQueued || signal.aborted) return
    if (document.hidden) { changedWhileHidden = true; return }
    changeQueued = true
    later(() => { changeQueued = false; refreshSoon() }, 250)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !changedWhileHidden) return
    changedWhileHidden = false
    refreshSoon()
  }, { signal })
  // Tab changes come often while pages load; the Tabs view reads them at most every 250 ms, and only while it shows.
  let tabsChangeQueued = false
  const unsubscribeTabChanges = api?.onTabsChanged?.(() => {
    if (tabsChangeQueued || signal.aborted || selectedView !== 'tabs' || document.hidden) return
    tabsChangeQueued = true
    later(() => { tabsChangeQueued = false; void tabs.refresh() }, 250)
  })
  // The change that brings Home into view, such as choosing its tab in the strip, comes while it is still hidden, so the
  // Tabs view reads the tabs as soon as it shows.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && selectedView === 'tabs') void tabs.refresh()
  }, { signal })
  function dispose(): void {
    lifetime.abort(); requestSequence++; timers.forEach(clearTimeout); timers.clear()
    unsubscribe?.(); unsubscribeShowTabs?.(); unsubscribeChanges?.(); unsubscribeTabChanges?.()
  }
  window.addEventListener('pagehide', dispose, { once: true, signal })
  renderGuide(); selectView(selectedView); update(dashboard); void poll()
  return { update, refresh, dispose }
}
