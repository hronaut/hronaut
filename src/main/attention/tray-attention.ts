import { randomUUID } from 'node:crypto'
import { Menu, nativeImage, Notification, Tray, type BrowserWindow, type NativeImage } from 'electron'
import { bindTrayActivation } from './tray-activation.js'
import { watchStatusNotifierWatcher } from './status-notifier-watcher.js'
import trayIconPath from '../../../build/icons/24x24.png?asset'
import trayAttentionIconPath from '../../../build/icons/tray-attention.png?asset'
import type { Browser } from '../browser/browser.js'
import type { McpHttpServer } from '../mcp/server.js'
import type { UserAttentionLifecycle } from './user-attention-lifecycle.js'
import {
  attentionTouched,
  findAttention,
  OPEN_ATTENTION_LIMIT,
  replacedAttention,
  shellAttention,
  tabsInView,
  type OpenAttention,
  type TouchedPage,
  type UserAttentionState
} from './open-attention.js'
import type { AgentPresenceSnapshot } from '../../shared/agent-presence.js'
import { humanDecisionFromAttentionReason } from '../../shared/human-waiting.js'
import type { MessageKey, MessageParameters } from '../../shared/i18n.js'
import type {
  AppSettings,
  AppUpdateState,
  BrowserState,
  McpTabActivity,
  UserAttentionInput,
  UserAttentionRequest
} from '../../shared/types.js'
import { browserState } from '../browser/browser-state/browser-state.js'
import { selectTabAndWait } from '../browser/tab-selection/tab-selection.js'
import { UPDATES_IPC } from '../../shared/ipc/updates.js'
import { ATTENTION_IPC } from '../../shared/ipc/attention.js'
import { sendTo } from '../typed-ipc.js'
import { listMcpTabGroups } from '../browser/mcp-tab-groups/mcp-tab-groups.js'
import { personNeededWebhook } from './person-needed-webhook-ipc.js'

interface TrayAttentionHost {
  /** Translates into the current interface language; read on every use because the language can change. */
  text(key: MessageKey, parameters?: MessageParameters): string
  showWindow(): void
  /** The main window; read on every use because it opens after startup and goes when it closes. */
  mainWindow(): Pick<BrowserWindow, 'flashFrame' | 'webContents'> | null
  tabs(): Browser
  mcpServer(): Pick<McpHttpServer, 'recordAgentAnswer'> | null
  /** Runs a browser action from native UI and reports its failure to the shell; skipped until saved workspaces are up. */
  runNativeBrowserAction(action: string, callback: () => unknown): void
  checkForUpdates(): Promise<AppUpdateState>
  /** Quits, after asking first when downloads are in progress; the tray's Quit uses it. */
  requestQuit(): void
  /** The record of attention requests agents read; it lives as long as the app. */
  userAttentionLifecycle: Pick<UserAttentionLifecycle, 'acknowledge' | 'reconcile' | 'request' | 'supersede'>
  /** The open requests; createRuntime creates the record, and the shell, the IPC handlers and agents read it too. */
  state: UserAttentionState
  agentPresenceSnapshot(): AgentPresenceSnapshot
  scheduleAgentPresencePublish(): void
  /** The current settings; read on every use because each committed update replaces the object. */
  settings(): AppSettings
  /** Replaces the runtime settings without saving them. */
  setSettings(value: AppSettings): void
  publishSettings(): void
  updateSettings(updates: Partial<AppSettings>): Promise<AppSettings>
}

function loadTrayIcon(path: string): NativeImage {
  const icon = nativeImage.createFromPath(path)
  if (icon.isEmpty()) throw new Error(`Tray icon could not be loaded: ${path}`)
  return icon
}

function compactAttentionReason(reason: string): string {
  const compact = reason.replace(/\s+/g, ' ').trim()
  return compact.length > 72 ? `${compact.slice(0, 69)}…` : compact
}

/**
 * The tray icon and its menu, and how agents' requests for the user's attention show: a pulsing tray icon, a
 * flashing window frame, a system notification and the shell's needs-you state. Requests wait side by side, each until
 * the user answers it or it ends. The tray, its icons, the signals and the agent commands still running on pages,
 * during which a key or click is not a response, live here; the open requests are the UserAttentionState record
 * createRuntime creates, because other features read it.
 */
export function createTrayAttention(host: TrayAttentionHost): {
  setTrayContextMenu(): void
  shellUserAttentions(): UserAttentionRequest[]
  userAttentionShown(id: string, workspaces: AgentPresenceSnapshot['workspaces']): boolean
  quietUserAttention(id: string): void
  endUserAttention(id: string, disposition?: 'acknowledged' | 'dismissed'): void
  reconcileUserAttention(state: BrowserState): void
  acknowledgeUserAttention(touched?: TouchedPage): void
  requestUserAttention(input: UserAttentionInput): Promise<UserAttentionRequest>
  userAttentionsForAgents(): UserAttentionRequest[]
  openUserAttentionIds(): string[]
  agentMovedOn(attentionId: string): void
  noteMcpTabActivity(activity: Pick<McpTabActivity, 'activityId' | 'phase'>): void
  createTray(): boolean
} {
  let tray: Tray | null = null
  let attentionPulseTimer: NodeJS.Timeout | null = null
  let attentionPulseOn = false
  let trayIcon: NativeImage | null = null
  let trayAttentionIcon: NativeImage | null = null
  let followingDesktopTray = false
  /** Agent commands still running on a page; a key or click during one is not a response. */
  const activeMcpActivities = new Set<string>()

  /**
   * Why a request needs the user, as the tray and the system notification say it: a decision's fixed English
   * line in the interface language, and any other reason as the agent wrote it. Agents keep the English line.
   */
  function attentionReasonText(open: OpenAttention): string {
    const decision = open.decisionId ? humanDecisionFromAttentionReason(open.request.reason) : undefined
    return decision ? host.text(`shell.agentCard.decisionReasons.${decision}`) : open.request.reason
  }

  /** The request the tray names: the newest one the user has not responded to, or else the newest. */
  function trayAttention(): OpenAttention | undefined {
    return host.state.open.findLast((open) => !open.quiet) ?? host.state.open.at(-1)
  }

  /** Shows the page a request is about, which only the user asks for: a request never changes the tab by itself. */
  function showAttention(id: string): void {
    const open = findAttention(host.state, id)
    if (!open) return
    const { tabId, workspaceId } = open.request
    host.runNativeBrowserAction('show the requested tab', async () => {
      const target = tabId ?? (workspaceId && listMcpTabGroups(host.tabs()).find((group) => group.id === workspaceId)?.activeTabId)
      if (target) await selectTabAndWait(host.tabs(), target)
      if (!findAttention(host.state, id)) return
      host.showWindow()
      quietUserAttention(id)
    })
  }

  /** The tray's tooltip and menu for the request it names, or for none; the interface language reruns it. */
  function setTrayContextMenu(): void {
    if (!tray || tray.isDestroyed()) return
    const open = trayAttention()
    const reason = open ? compactAttentionReason(attentionReasonText(open)) : ''
    tray.setToolTip(open ? host.text('native.tray.tooltipAttention', { reason }) : 'Hronaut')
    const contextMenu = Menu.buildFromTemplate([
      ...(open
        ? [
            { label: host.text('native.tray.attention', { reason: reason.replaceAll('&', '&&') }), enabled: false },
            { label: host.text('native.tray.showRequested'), click: () => showAttention(open.request.id) },
            {
              label: host.text('native.tray.dismissAttention'),
              click: () => {
                // The request can end while the menu is open. Dismissing leaves a decision open, so it is not an answer to one.
                if (!findAttention(host.state, open.request.id)) return
                if (!open.decisionId) host.mcpServer()?.recordAgentAnswer(open.request.id, 'dismissed')
                endUserAttention(open.request.id, 'dismissed')
              }
            },
            { type: 'separator' as const }
          ]
        : []),
      { label: host.text('native.tray.show'), click: host.showWindow },
      {
        label: host.text('native.menu.checkUpdates'),
        click: () => {
          host.showWindow()
          const mainWindow = host.mainWindow()
          if (mainWindow) sendTo(mainWindow.webContents, UPDATES_IPC.open)
          void host.checkForUpdates()
        }
      },
      { type: 'separator' },
      {
        label: host.text('native.tray.quit'),
        click: host.requestQuit
      }
    ])
    tray.setContextMenu(contextMenu)
  }

  function renderAttentionPulse(): void {
    if (!tray || tray.isDestroyed() || !trayIcon || !trayAttentionIcon) return
    attentionPulseOn = !attentionPulseOn
    tray.setImage(attentionPulseOn ? trayAttentionIcon : trayIcon)
  }

  /** The open requests as the shell shows them, oldest first. */
  function shellUserAttentions(): UserAttentionRequest[] {
    return host.state.open.map(shellAttention)
  }

  function publishUserAttentions(): void {
    const window = host.mainWindow()
    if (window && !window.webContents.isDestroyed()) sendTo(window.webContents, ATTENTION_IPC.changed, shellUserAttentions())
    host.scheduleAgentPresencePublish()
    setTrayContextMenu()
  }

  function closeNotification(open: OpenAttention): void {
    open.notification?.close()
    open.notification = undefined
  }

  /** Stops the pulse, the flash and every notification. */
  function stopAttentionSignals(): void {
    for (const open of host.state.open) closeNotification(open)
    if (!attentionPulseTimer) return
    clearInterval(attentionPulseTimer)
    attentionPulseTimer = null
    attentionPulseOn = false
    host.mainWindow()?.flashFrame(false)
    if (tray && !tray.isDestroyed() && trayIcon) tray.setImage(trayIcon)
  }

  /** Whether an agent's avatar shows the request, so that its card can answer it. */
  function userAttentionShown(id: string, workspaces: AgentPresenceSnapshot['workspaces']): boolean {
    const workspaceId = findAttention(host.state, id)?.request.workspaceId
    return Boolean(workspaceId && workspaces[workspaceId]?.some((agent) => agent.state === 'needs-you'))
  }

  /**
   * The user responded to this request with a click or key: its signals stop and agents see it as answered. It still
   * shows as needs you until it is answered or ends; without an avatar whose card can answer it, the response ends it.
   */
  function quietUserAttention(id: string): void {
    const open = findAttention(host.state, id)
    if (!open || open.quiet) return
    if (!userAttentionShown(id, host.agentPresenceSnapshot().workspaces)) {
      endUserAttention(id)
      return
    }
    open.quiet = true
    host.userAttentionLifecycle.acknowledge(id, 'acknowledged')
    closeNotification(open)
    if (host.state.open.every((other) => other.quiet)) stopAttentionSignals()
    setTrayContextMenu()
  }

  /** Takes a request out of the open ones; the others keep waiting, and the signals stop once none needs a response. */
  function removeAttention(open: OpenAttention): void {
    clearTimeout(open.expiryTimer)
    closeNotification(open)
    host.state.open.splice(host.state.open.indexOf(open), 1)
    if (host.state.open.every((other) => other.quiet)) stopAttentionSignals()
  }

  /** The request ended: answered, dismissed, expired, or its tab, workspace or decision is gone. */
  function endUserAttention(id: string, disposition: 'acknowledged' | 'dismissed' = 'acknowledged'): void {
    const open = findAttention(host.state, id)
    if (!open) return
    host.userAttentionLifecycle.acknowledge(id, disposition)
    removeAttention(open)
    publishUserAttentions()
  }

  function reconcileUserAttention(state: BrowserState): void {
    host.userAttentionLifecycle.reconcile(state.tabs, state.mcpTabGroups.map(workspace => workspace.id))
    for (const { request } of [...host.state.open]) {
      const workspaceExists = !request.workspaceId
        || state.mcpTabGroups.some((workspace) => workspace.id === request.workspaceId)
      const requestedTab = request.tabId
        ? state.tabs.find((tab) => tab.id === request.tabId)
        : undefined
      const tabExistsInTargetWorkspace = !request.tabId
        || Boolean(requestedTab && (!request.workspaceId || requestedTab.mcpGroupId === request.workspaceId))
      if (!workspaceExists || !tabExistsInTargetWorkspace) endUserAttention(request.id)
    }
  }

  /**
   * The user clicked or pressed a key, in this page or else in the shell: they are here, so the signals stop, and the
   * requests about what they have in view count as responded to. A request about another page goes on waiting.
   */
  function acknowledgeUserAttention(touched?: TouchedPage): void {
    if (activeMcpActivities.size > 0 || host.state.open.length === 0) return
    stopAttentionSignals()
    const pages = touched ? [touched] : tabsInView(browserState(host.tabs()))
    for (const open of [...host.state.open]) if (attentionTouched(open.request, pages)) quietUserAttention(open.request.id)
  }

  /** An agent command started or settled on a page, as the MCP server reports its tab activity. */
  function noteMcpTabActivity(activity: Pick<McpTabActivity, 'activityId' | 'phase'>): void {
    if (activity.phase === 'started') activeMcpActivities.add(activity.activityId)
    else activeMcpActivities.delete(activity.activityId)
  }

  /**
   * The person's webhook, when they turned it on, also tells them: which agent needs them in which workspace, and what
   * it asked, in the interface language for a decision. It never waits for the message or fails the request.
   */
  function messagePersonElsewhere(request: UserAttentionRequest, input: UserAttentionInput): void {
    const workspace = request.workspaceId ? listMcpTabGroups(host.tabs()).find(group => group.id === request.workspaceId)?.name : undefined
    const decision = input.humanWaitingDecisionId ? humanDecisionFromAttentionReason(request.reason) : undefined
    void personNeededWebhook().personNeeded({
      id: request.id,
      requestedAt: request.requestedAt,
      ...(workspace ? { workspace } : {}),
      ...(input.agentName ? { agent: input.agentName } : {}),
      reason: decision ? host.text(`shell.agentCard.decisionReasons.${decision}`) : request.reason,
      ...(request.notificationMessage ? { message: request.notificationMessage } : {}),
      decision: Boolean(input.humanWaitingDecisionId)
    })
  }

  /** Pulses the tray icon and flashes the window's frame until the user responds. */
  function startAttentionSignals(): void {
    if (attentionPulseTimer) clearInterval(attentionPulseTimer)
    attentionPulseTimer = setInterval(renderAttentionPulse, 650)
    attentionPulseTimer.unref()
    attentionPulseOn = false
    renderAttentionPulse()
    host.mainWindow()?.flashFrame(true)
  }

  function notifyAttention(open: OpenAttention): void {
    if (!Notification.isSupported()) return
    try {
      // The shell plays the attention sound the person picked; the notification's own sound would double it.
      const notification = new Notification({
        title: 'Hronaut',
        body: open.request.notificationMessage || attentionReasonText(open),
        silent: host.settings().attentionSound
      })
      open.notification = notification
      notification.on('click', () => showAttention(open.request.id))
      notification.show()
    } catch (error) {
      console.error('[attention] Failed to show system notification:', error)
    }
  }

  /**
   * Opens a request beside the ones already waiting. It replaces only what the same agent asked about the same page or
   * workspace before, and never changes the tab or the focus: the user goes there when they choose.
   */
  async function requestUserAttention(input: UserAttentionInput): Promise<UserAttentionRequest> {
    if (input.expiresAt !== undefined && (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= Date.now())) throw new Error('User attention request expired')
    const request: UserAttentionRequest = {
      id: randomUUID(),
      reason: input.reason.replace(/\s+/g, ' ').trim(),
      ...(input.notificationMessage && { notificationMessage: input.notificationMessage.replace(/\s+/g, ' ').trim() }),
      requestedAt: new Date().toISOString(),
      ...(input.workspaceId && { workspaceId: input.workspaceId }),
      ...(input.tabId && { tabId: input.tabId })
    }
    const replaced = replacedAttention(host.state, input) ?? (host.state.open.length >= OPEN_ATTENTION_LIMIT ? host.state.open[0] : undefined)
    if (replaced) {
      host.userAttentionLifecycle.supersede(replaced.request.id)
      removeAttention(replaced)
    }
    if (input.workspaceId && !input.humanWaitingDecisionId) host.userAttentionLifecycle.request(request)
    const open: OpenAttention = { request, quiet: false, decisionId: input.humanWaitingDecisionId, askedBy: input.askedBy }
    host.state.open.push(open)
    const expiresAt = input.expiresAt ?? (input.workspaceId && !input.humanWaitingDecisionId ? Date.now() + 86_400_000 : undefined)
    if (expiresAt !== undefined) {
      open.expiryTimer = setTimeout(() => endUserAttention(request.id), Math.min(86_400_000, Math.max(1, expiresAt - Date.now())))
      open.expiryTimer.unref()
    }
    startAttentionSignals()
    publishUserAttentions()
    const window = host.mainWindow()
    if (window && !window.webContents.isDestroyed()) sendTo(window.webContents, ATTENTION_IPC.requested)
    messagePersonElsewhere(request, input)
    notifyAttention(open)
    return { ...request }
  }

  /** The requests agents see in status and preflight, as copies, oldest first: open and not yet answered by a click or key. */
  function userAttentionsForAgents(): UserAttentionRequest[] {
    return host.state.open.filter((open) => !open.quiet).map((open) => ({ ...open.request }))
  }

  /** The ids of the requests still open for the user, which agents see as needs you even once they are quiet. */
  function openUserAttentionIds(): string[] {
    return host.state.open.map((open) => open.request.id)
  }

  /** The agent that asked for this plain request acted on a page in its workspace again. */
  function agentMovedOn(attentionId: string): void {
    // After the user responded, the agent acting again on a page ends its own request.
    const open = findAttention(host.state, attentionId)
    if (open?.quiet && !open.decisionId) endUserAttention(attentionId)
  }

  function createTray(): boolean {
    if (tray && !tray.isDestroyed()) return true
    try {
      if (
        process.env.HRONAUT_INTEGRATION_TEST_HOOKS === '1'
        && process.env.HRONAUT_TEST_TRAY_CREATION_FAILURE === '1'
      ) throw new Error('Simulated tray creation failure')
      trayIcon = loadTrayIcon(trayIconPath)
      trayAttentionIcon = loadTrayIcon(trayAttentionIconPath)
      tray = new Tray(trayIcon)
      setTrayContextMenu()
      bindTrayActivation(tray, host.showWindow, process.platform)
      if (process.platform === 'linux' && !followingDesktopTray) {
        followingDesktopTray = true
        watchStatusNotifierWatcher(recreateTray)
      }
      return true
    } catch (error) {
      if (tray && !tray.isDestroyed()) tray.destroy()
      tray = null
      console.error('[tray] Failed to create tray:', error)
      if (host.settings().hideInTray) {
        host.setSettings({ ...host.settings(), hideInTray: false })
        host.publishSettings()
        void host.updateSettings({ hideInTray: false }).catch((saveError) =>
          console.error('[tray] Failed to disable hide-in-tray after tray creation failed:', saveError)
        )
      }
      return false
    }
  }

  /**
   * Creates the tray icon again once the desktop's tray starts, such as a panel that starts after Hronaut opened at
   * login, or one restarting: Chromium places the icon in the desktop's tray only if one runs when the icon is created.
   * The icon keeps the attention it shows. Should that fail, the window opens, since nothing else would open it.
   */
  function recreateTray(): void {
    if (!tray || tray.isDestroyed()) return
    tray.destroy()
    tray = null
    if (!createTray()) {
      host.showWindow()
      return
    }
    if (attentionPulseOn) {
      attentionPulseOn = false
      renderAttentionPulse()
    }
  }

  return {
    setTrayContextMenu,
    shellUserAttentions,
    userAttentionShown,
    quietUserAttention,
    endUserAttention,
    reconcileUserAttention,
    acknowledgeUserAttention,
    requestUserAttention,
    userAttentionsForAgents,
    openUserAttentionIds,
    agentMovedOn,
    noteMcpTabActivity,
    createTray
  }
}
