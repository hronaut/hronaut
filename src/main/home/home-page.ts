import { clientConfigurations } from '../../shared/client-configuration.js'
import { localeMessages } from '../../shared/i18n.js'
import type { HomeBootstrap, HomePageOptions } from '../../shared/home.js'

export function homeBootstrap(options: HomePageOptions): HomeBootstrap {
  const platform = options.platform ?? process.platform
  return { locale: options.locale, platform, guides: clientConfigurations({ ...options, platform }),
    messages: localeMessages[options.locale], dashboard: options.initialState,
    workspaces: options.workspaces ?? { mcpTabGroups: [], savedTabGroups: [], tabs: [], activeTabId: null, allHumanInteractionLocked: false } }
}
const escapeHtml = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;')

/** Static, escaped document only. All interactions live in the typed Home entry. */
export function renderHomePage(options: HomePageOptions, assets = { script: '/home.js', styles: [] as string[] }): string {
  const data = homeBootstrap(options)
  const home = data.messages.home
  const library = data.messages.workspaceLibrary
  const tabs = data.messages.tabSearch
  const h = escapeHtml
  const copy = (target: string, label = home.connect.copy): string => `<button class="copy-button" type="button" data-copy-target="${target}">${h(label)}</button>`
  const securityNote = options.authenticationDisabled ? home.security.disabled : options.tokenPath ? home.security.tokenFile.replace('{path}', options.tokenPath) : home.security.tokenEnvironment
  return `<!doctype html>
<html lang="${options.locale}">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${h(home.title)}</title>${assets.styles.map(path => `<link rel="stylesheet" href="${h(path)}">`).join('')}</head>
<body><main class="page">
<header class="hero"><div class="hero-copy"><h1 id="home-view-title">${h(library.title)}</h1><p id="home-view-description" class="hero-description">${h(library.description)}</p></div>
<div class="hero-status" aria-live="polite"><button type="button" id="server-state" class="status-label" data-open-view="connected"></button><details class="status-details"><summary>${h(data.messages.agentStatus.details)}</summary><div class="status-facts"><span id="server-detail" class="status-detail"></span><strong id="active-count" class="status-value"></strong><span id="request-count" class="status-detail"></span><div class="endpoint"><span class="endpoint-label">${h(home.endpoint)}</span><code id="endpoint">${h(options.endpoint)}</code>${copy('endpoint', home.copyUrl)}</div></div></details></div></header>
<section id="mcp-port-problem" class="panel port-problem" role="alert" hidden><p id="mcp-port-problem-text"></p><div class="port-problem-actions"><button type="button" id="mcp-port-use" hidden></button><span id="mcp-port-status" class="port-problem-status" aria-live="polite"></span></div></section>
<section id="home-onboarding" class="panel onboarding" hidden aria-labelledby="onboarding-title">
<h2 id="onboarding-title">${h(home.connect.heading)}</h2><p id="onboarding-description">${h(home.connect.description)}</p>
<div class="onboarding-actions"><button type="button" id="onboarding-claude-setup" class="workspace-primary"
hidden>${h(home.connect.claudeSetup.action)}</button>
<button type="button" id="onboarding-connect" class="workspace-primary" data-open-view="connect"
>${h(home.connect.heading)}</button></div>
<ol><li id="onboarding-client">${h(home.journey.setup)}</li>
<li id="onboarding-connection">${h(home.connect.verify)}</li>
<li id="onboarding-probe">${h(home.firstRun.heading)}</li><li>${h(data.messages.workspaceEditor.create)}</li></ol></section>
<nav class="home-navigation" role="tablist" aria-label="${h(home.navigation.label)}">
${(['tabs', 'workspaces', 'agents'] as const).map(view => `<button id="home-tab-${view}" type="button" role="tab" data-home-view="${view}" aria-selected="${view === 'workspaces'}" tabindex="${view === 'workspaces' ? 0 : -1}" aria-controls="home-${view === 'agents' ? 'agents-view' : view}">${h(view === 'tabs' ? tabs.heading : view === 'workspaces' ? library.title : home.navigation.agents)}</button>`).join('')}</nav>
<div id="home-needs-you" class="needs-you-list" hidden></div><p id="workspace-error" role="alert" hidden></p>
<section id="home-tabs" class="home-view" role="tabpanel" aria-labelledby="home-tab-tabs" hidden><div id="tabs-browse">
<div class="tabs-toolbar"><div class="tabs-search"><label class="visually-hidden"
for="tab-search">${h(tabs.search)}</label><input id="tab-search" type="search" role="searchbox" autocomplete="off" spellcheck="false"
placeholder="${h(tabs.placeholder)}" aria-controls="tab-results"
aria-describedby="tab-search-status"><kbd id="tab-search-keys"></kbd></div><button type="button"
id="tabs-new-tab" class="workspace-primary">${h(tabs.newTab)}</button></div>
<div class="workspace-collections tab-kinds" role="tablist" aria-label="${h(tabs.resultType)}">${([['all', tabs.allResults], ['open', tabs.openTabs],
['closed', tabs.recentlyClosed], ['saved', tabs.archived]] as const)
.map(([kind, label]) => `<button id="tab-kind-${kind}" type="button" role="tab" aria-selected="${kind === 'all'}"
tabindex="${kind === 'all' ? 0 : -1}" aria-controls="tab-results">${h(label)}</button>`).join('')}</div>
<p id="tab-search-status" class="visually-hidden" role="status" aria-live="polite"></p><p id="tabs-error" class="tabs-error" role="alert" hidden></p>
<div id="tab-results" class="tab-results" role="tabpanel" aria-labelledby="tab-kind-all"></div>
<footer class="tabs-hints"><span><kbd>↑</kbd><kbd>↓</kbd> ${h(tabs.navigate)}</span><span><kbd>Enter</kbd> ${h(tabs.open)}</span><span id="tabs-hint-back"
hidden><kbd>Esc</kbd> <span id="tabs-hint-back-text"></span></span></footer></div>
<section id="tab-page-preview" class="tab-page-preview" aria-label="${h(tabs.pagePreview)}" hidden></section></section>
<section id="home-workspaces" class="home-view" role="tabpanel" aria-labelledby="home-tab-workspaces">
<div class="workspace-toolbar"><label class="search-field"><span class="visually-hidden">${h(library.search)}</span><input id="workspace-search" type="search" autocomplete="off" placeholder="${h(library.search)}" aria-controls="workspace-grid"></label><button type="button" class="workspace-primary" data-workspace-action="create">${h(data.messages.workspaceEditor.create)}</button><button type="button" data-workspace-action="templates">${h(data.messages.workspaceTemplates.title)}</button></div>
<div class="workspace-feedback"><p id="workspace-notice" role="status"></p><button id="workspace-undo" type="button" hidden>${h(data.messages.undo.action)}</button></div>
<div class="workspace-collections" role="tablist" aria-label="${h(library.views)}"><button id="workspaces-open" type="button" role="tab" aria-selected="true"
aria-controls="workspace-grid">${h(library.open)}</button><button id="workspaces-archived" type="button" role="tab" aria-selected="false"
aria-controls="workspace-grid" tabindex="-1">${h(library.archived)}</button></div>
<div id="workspace-grid" role="tabpanel" aria-labelledby="workspaces-open"></div></section>
<section id="home-agents-view" class="home-view" role="tabpanel" aria-labelledby="home-tab-agents" hidden>
<div class="workspace-collections agent-sections" role="tablist"
aria-label="${h(home.navigation.agents)}">${(['connected', 'connect', 'overview', 'tools'] as const).map(section => `<button id="agents-section-${section}"
type="button" role="tab" ${section === 'connect' ? 'data-open-setup ' : ''}aria-selected="false" tabindex="-1" aria-controls="home-${section}"
>${h(section === 'connected' ? home.mission.agents : home.navigation[section])}</button>`).join('')}</div>
<section id="home-connected" class="home-view" role="tabpanel" aria-labelledby="agents-section-connected" hidden><div class="connected-layout"><section id="home-agents" class="panel home-agents" aria-labelledby="home-agents-title"><header class="side-heading"><h2 id="home-agents-title">${h(home.mission.agents)}</h2><span id="home-agents-count" class="count" hidden></span><button type="button" class="side-action" data-open-view="connect" title="${h(home.navigation.connect)}" aria-label="${h(home.navigation.connect)}"><span aria-hidden="true">+</span> ${h(home.agentList.connect)}</button></header>
<ul id="home-agent-list" class="home-agent-list" aria-labelledby="home-agents-title" hidden></ul><div id="home-agents-empty" class="home-agents-empty"><strong id="home-agents-empty-title">${h(home.agentList.empty)}</strong><p id="home-agents-empty-help">${h(home.agentList.emptyHelp)}</p></div></section>
<aside id="live-activity" class="panel live-feed" aria-labelledby="live-activity-title"><header class="live-feed-heading"><h2 id="live-activity-title">${h(home.mission.feed.heading)}</h2><span class="live-local"><span class="live-local-dot" aria-hidden="true"></span>${h(home.mission.feed.local)}</span></header><ol id="live-activity-list" class="live-feed-list" aria-labelledby="live-activity-title"></ol><p id="live-activity-empty" class="live-feed-empty">${h(home.mission.feed.empty)}</p><p class="privacy-note">${h(home.mission.feed.privacy)}</p></aside></div></section>
<section id="home-connect" class="home-view" role="tabpanel" aria-labelledby="agents-section-connect" tabindex="0" hidden><div class="connect-layout"><section id="setup" class="panel setup-panel" aria-label="${h(home.journey.setup)}">
<header class="panel-heading"><h2 id="connect-title">${h(home.connect.agentsLabel)}</h2><span class="count">${h(home.connect.clients.replace('{count}', new Intl.NumberFormat(options.locale).format(data.guides.length)))}</span></header>
<div class="agent-layout"><div class="guide-picker"><label class="search-field"><span>${h(home.journey.searchAgents)}</span><input id="agent-search" type="search" autocomplete="off" aria-controls="agent-list"></label><nav id="agent-list" class="agents" aria-label="${h(home.connect.agentsLabel)}"></nav><p id="agent-empty" class="filter-empty" role="status" hidden>${h(home.journey.noAgents)}</p></div>
<div class="guide"><span class="guide-kicker">${h(home.connect.instructions)}</span><h3 id="guide-name"></h3><p id="guide-note" class="guide-note"></p>
<div id="guide-location" class="location"></div>
<div id="claude-setup" class="claude-setup" hidden>
<div class="claude-setup-actions"><button type="button" id="claude-setup-start" class="claude-setup-start"></button>
<span id="claude-setup-status" class="claude-setup-status" role="status" aria-live="polite"></span></div>
<div id="claude-setup-preview" class="claude-setup-preview" hidden><p id="claude-setup-intro"></p>
<pre tabindex="0" aria-labelledby="claude-setup-intro"><code id="claude-setup-after"></code></pre>
<p id="claude-setup-token" hidden>${h(home.connect.claudeSetup.previewToken)}</p>
<div id="claude-setup-before-wrap" hidden><p>${h(home.connect.claudeSetup.previewReplace)}</p>
<pre tabindex="0"><code id="claude-setup-before"></code></pre></div>
<p id="claude-setup-backup" class="claude-setup-backup"></p>
<p class="claude-setup-quit">${h(home.connect.claudeSetup.previewQuit)}</p>
<div class="claude-setup-buttons"><button type="button" id="claude-setup-apply" class="claude-setup-apply">${h(home.connect.claudeSetup.apply)}</button>
<button type="button" id="claude-setup-cancel">${h(home.connect.claudeSetup.cancel)}</button></div></div></div>
<div class="code-wrap"><pre tabindex="0"><code id="guide-code"></code></pre>${copy('guide-code')}</div>
<div id="guide-setup" class="verify" hidden><span class="verify-label">${h(home.connect.beforeLaunch)}</span><code id="guide-setup-command"></code>${copy('guide-setup-command')}</div>
<div id="guide-verify" class="verify" hidden><span class="verify-label">${h(home.connect.verify)}</span><code id="guide-verify-command"></code>${copy('guide-verify-command')}</div>
<div class="guide-doc-action"><button type="button" data-agent-guide aria-describedby="guide-open-status"></button><span id="guide-open-status" class="action-status" role="status" aria-live="polite"></span></div>
${options.authenticationDisabled ? `<div id="guide-primary-action" class="guide-primary-action" hidden><button type="button" data-vscode-install>${h(home.connect.openVsCode)}</button><span id="guide-primary-status" class="guide-primary-status" aria-live="polite"></span></div>` : ''}<p class="security">${h(securityNote)}</p></div></div></section>
<aside class="connect-aside"><section class="connection-check"><span class="section-kicker">${h(home.journey.verify)}</span><h2>${h(home.connect.verify)}</h2><p id="connection-note" class="connection-note" role="status">${h(home.journey.waiting)}</p><p id="connection-probe" role="status"></p><button type="button" class="text-action" data-open-view="overview" data-open-details>${h(home.navigation.overview)} →</button></section>
<section class="panel first-run" aria-labelledby="first-run-title"><div><span class="first-run-kicker">${h(home.journey.tryTask)}</span><h2 id="first-run-title">${h(home.firstRun.heading)}</h2><p>${h(home.firstRun.description)}</p></div><div class="code-wrap"><pre tabindex="0"><code id="first-run-prompt">${h(home.firstRun.prompt)}</code></pre>${copy('first-run-prompt', home.firstRun.copy)}</div><button type="button" data-open-view="workspaces">${h(data.messages.workspaceEditor.create)}</button></section></aside></div></section>
<section id="home-overview" class="home-view" role="tabpanel" aria-labelledby="agents-section-overview" tabindex="0" hidden>
<div class="impact-grid"><div class="impact"><strong id="completed-count">0</strong><span>${h(home.activity.tabActionsCompleted)}</span></div><div class="impact"><strong id="tool-types-count">0</strong><span>${h(home.activity.toolsUsed)}</span></div><div class="impact"><strong id="success-rate">—</strong><span>${h(home.activity.successfulActions)}</span></div></div>
<div class="overview-layout"><section id="activity" class="panel activity" aria-labelledby="activity-title" tabindex="-1"><header class="panel-heading"><h2 id="activity-title">${h(home.activity.recent)}</h2><span id="activity-count" class="count"></span></header><div class="activity-layout"><div class="activity-column"><div id="activity-list" class="activity-list"></div><p class="privacy-note">${h(home.activity.privacy)}</p></div></div></section>
<details class="overview-details"><summary>${h(home.mission.checks.details)}</summary><div class="overview-side"><section class="panel readiness" aria-labelledby="readiness-title"><header class="panel-heading"><div><h2 id="readiness-title">${h(home.readiness.heading)}</h2><p>${h(home.readiness.description)}</p></div></header><div class="readiness-body"><div id="readiness-checks" class="readiness-checks"></div><label class="readiness-inventory" for="readiness-tool-inventory">${h(home.readiness.inventory)}</label><textarea id="readiness-tool-inventory" rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${h(home.readiness.inventoryPlaceholder)}"></textarea><div class="readiness-actions"><button id="readiness-verify" class="copy-button" type="button">${h(home.readiness.verifyInventory)}</button>${copy('readiness-report', home.readiness.copyReport)}</div><pre class="readiness-report" tabindex="0" aria-label="${h(home.readiness.reportLabel)}"><code id="readiness-report"></code></pre><p class="privacy-note">${h(home.readiness.privacy)}</p></div></section>
<section class="panel" aria-labelledby="connections-title"><header class="panel-heading"><div><h2 id="connections-title">${h(home.connections.heading)}</h2><p>${h(home.connections.description)}</p></div><span id="client-count" class="count"></span></header><div id="connections" class="connections-body"></div></section></div></details></div></section>
<section id="home-tools" class="home-view" role="tabpanel" aria-labelledby="agents-section-tools" tabindex="0" hidden><section id="tools" class="panel tools" tabindex="-1" aria-labelledby="tools-title"><header class="panel-heading"><h2 id="tools-title">${h(home.tools.heading)}</h2><span id="tool-count" class="count"></span></header><label class="search-field"><span>${h(home.journey.searchTools)}</span><input id="tool-search" type="search" autocomplete="off" aria-controls="tool-grid"></label><p id="tool-empty" class="filter-empty" role="status" hidden>${h(home.journey.noTools)}</p><div id="tool-grid" class="tool-grid"></div></section></section></section>
<div class="home-bottom">
<details class="support-panel"><summary>${h(home.support.troubleshoot)}</summary><aside class="support-card"><span id="support-kicker">${h(home.support.kicker)}</span><h3 id="support-heading">${h(home.support.heading)}</h3><p id="support-message">${h(home.support.message)}</p>
<button id="support-troubleshoot" type="button" data-setup-help aria-describedby="support-help-status">${h(home.support.troubleshoot)}</button><div id="support-help-status" class="action-status" role="status" aria-live="polite"></div><button id="support-feedback" class="secondary" type="button" data-setup-feedback aria-describedby="support-feedback-status">${h(home.support.reportTrouble)}</button><div id="support-feedback-status" class="action-status" role="status" aria-live="polite"></div>
<button id="support-recommend" class="secondary" type="button" data-copy-target="support-recommend-message" hidden>${h(home.support.recommend)}</button><span id="support-recommend-message" hidden>${h(home.support.recommendMessage)}</span><small id="support-welcome">${h(home.support.helpPrivacy)}</small><small id="support-feedback-privacy">${h(home.support.feedbackPrivacy)}</small><small id="support-recommend-privacy" hidden>${h(home.support.recommendPrivacy)}</small></aside></details></div>
<p id="copy-status" role="status" aria-live="polite"></p><footer class="footer"><span>${h(home.footer)}</span><span id="server-version">Hronaut ${h(options.initialState.version)}</span></footer></main>
<script id="home-bootstrap" type="application/json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script><script type="module" src="${h(assets.script)}"></script></body></html>`
}
