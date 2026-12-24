import { afterEach, beforeEach, expect, it, vi } from 'vitest'

/** What the app shows, and what the requests did to it. */
const { page, selectTabAndWait, notifications } = vi.hoisted(() => ({
  page: {
    activeTabId: 'shop-1',
    tabs: [{ id: 'shop-1', mcpGroupId: 'shop' }, { id: 'shop-2', mcpGroupId: 'shop' }, { id: 'docs-1', mcpGroupId: 'docs' }] as Array<{ id: string; mcpGroupId: string }>,
    mcpTabGroups: [{ id: 'shop', name: 'Shop', activeTabId: 'shop-1' }, { id: 'docs', name: 'Docs', activeTabId: 'docs-1' }],
    splitView: undefined as { firstTabId: string; secondTabId: string } | undefined
  },
  selectTabAndWait: vi.fn(async () => undefined),
  notifications: [] as Array<{ body: string; closed: boolean; click: () => void }>
}))
vi.mock('electron', () => ({
  Tray: class {},
  Menu: { buildFromTemplate: (template: unknown) => template },
  nativeImage: {},
  Notification: class {
    static isSupported() { return true }
    readonly shown: { body: string; closed: boolean; click: () => void }
    constructor(options: { body: string }) {
      this.shown = { body: options.body, closed: false, click: () => undefined }
      notifications.push(this.shown)
    }
    on(_event: string, listener: () => void) { this.shown.click = listener }
    show() {}
    close() { this.shown.closed = true }
  }
}))
vi.mock('../build/icons/24x24.png?asset', () => ({ default: '/icons/tray.png' }))
vi.mock('../build/icons/tray-attention.png?asset', () => ({ default: '/icons/tray-attention.png' }))
vi.mock('../src/main/browser/browser-state/browser-state.js', () => ({ browserState: () => page }))
vi.mock('../src/main/browser/tab-selection/tab-selection.js', () => ({ selectTabAndWait }))
vi.mock('../src/main/browser/mcp-tab-groups/mcp-tab-groups.js', () => ({ listMcpTabGroups: () => page.mcpTabGroups }))
vi.mock('../src/main/attention/person-needed-webhook-ipc.js', () => ({ personNeededWebhook: () => ({ personNeeded: vi.fn(async () => undefined) }) }))
const { createTrayAttention } = await import('../src/main/attention/tray-attention.js')
const { UserAttentionLifecycle } = await import('../src/main/attention/user-attention-lifecycle.js')

const allTabs = [...page.tabs]

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  notifications.length = 0
  selectTabAndWait.mockClear()
  page.activeTabId = 'shop-1'
  page.splitView = undefined
  page.tabs = [...allTabs]
})

function setup() {
  const state = { open: [] }
  const flashFrame = vi.fn()
  const showWindow = vi.fn()
  const lifecycle = new UserAttentionLifecycle()
  // Every agent that asked shows an avatar, whose card can answer it.
  const needsYou = [{ state: 'needs-you' }]
  const attention = createTrayAttention({
    text: (key: string) => key, showWindow, state,
    mainWindow: () => ({ flashFrame, webContents: { isDestroyed: () => false, send: vi.fn() } }),
    tabs: () => ({}), mcpServer: () => null,
    runNativeBrowserAction: (_action: string, callback: () => unknown) => void callback(),
    userAttentionLifecycle: lifecycle,
    agentPresenceSnapshot: () => ({ revision: 1, workspaces: { shop: needsYou, docs: needsYou } }),
    scheduleAgentPresencePublish: vi.fn(),
    settings: () => ({ attentionSound: false })
  } as never)
  const ask = (reason: string, askedBy: string, workspaceId: string, tabId?: string) =>
    attention.requestUserAttention({ reason, askedBy, workspaceId, ...(tabId ? { tabId } : {}) })
  const reasons = () => attention.shellUserAttentions().map(({ reason }) => reason)
  return { attention, lifecycle, ask, reasons, flashFrame, showWindow }
}

it('keeps requests from several agents open at once, and replaces only what the same agent asked about the same page', async () => {
  const { attention, lifecycle, ask, reasons } = setup()
  const login = await ask('Log in.', 'claude', 'shop', 'shop-1')
  const payout = await ask('Approve the payout.', 'codex', 'docs', 'docs-1')
  await ask('Pick a size.', 'codex', 'shop', 'shop-1')
  expect(reasons()).toEqual(['Log in.', 'Approve the payout.', 'Pick a size.'])
  expect(lifecycle.status(login.id, 'shop').state).toBe('pending')
  expect(notifications.map(({ closed }) => closed)).toEqual([false, false, false])

  await ask('Log in with the test account.', 'claude', 'shop', 'shop-1')
  expect(reasons()).toEqual(['Approve the payout.', 'Pick a size.', 'Log in with the test account.'])
  expect(lifecycle.status(login.id, 'shop').state).toBe('superseded')

  // Answering one leaves the others waiting.
  attention.endUserAttention(payout.id)
  expect(reasons()).toEqual(['Pick a size.', 'Log in with the test account.'])
  expect(notifications.map(({ closed }) => closed)).toEqual([true, true, false, false])
})

it('never changes the tab by itself; the notification of a request goes to its page', async () => {
  const { ask, showWindow } = setup()
  await ask('Approve the payout.', 'codex', 'docs', 'docs-1')
  await ask('Look at the shop.', 'claude', 'shop')
  expect(selectTabAndWait).not.toHaveBeenCalled()
  expect(showWindow).not.toHaveBeenCalled()
  notifications[0]!.click()
  await vi.waitFor(() => expect(showWindow).toHaveBeenCalledOnce())
  expect(selectTabAndWait).toHaveBeenCalledExactlyOnceWith({}, 'docs-1')
  // A request about a whole workspace goes to the tab last used there.
  notifications[1]!.click()
  await vi.waitFor(() => expect(selectTabAndWait).toHaveBeenLastCalledWith({}, 'shop-1'))
})

it('takes a click or key as a response only to the requests about the pages in view', async () => {
  const { attention, lifecycle, ask, flashFrame } = setup()
  const login = await ask('Log in.', 'claude', 'shop', 'shop-1')
  const payout = await ask('Approve the payout.', 'codex', 'docs', 'docs-1')
  attention.acknowledgeUserAttention()
  // You are here, so nothing flashes, and the other agent still waits.
  expect(flashFrame).toHaveBeenLastCalledWith(false)
  expect(lifecycle.status(login.id, 'shop').state).toBe('acknowledged')
  expect(lifecycle.status(payout.id, 'docs').state).toBe('pending')
  expect(attention.userAttentionsForAgents().map(({ id }) => id)).toEqual([payout.id])
  expect(attention.openUserAttentionIds()).toEqual([login.id, payout.id])

  page.splitView = { firstTabId: 'shop-1', secondTabId: 'docs-1' }
  attention.acknowledgeUserAttention()
  expect(attention.userAttentionsForAgents()).toEqual([])
  // An agent that goes on after your response ends its own request only.
  attention.agentMovedOn(login.id)
  expect(attention.openUserAttentionIds()).toEqual([payout.id])
})

it('ends the requests whose tab or workspace is gone, and no others', async () => {
  const { attention, ask, reasons } = setup()
  await ask('Log in.', 'claude', 'shop', 'shop-2')
  await ask('Approve the payout.', 'codex', 'docs', 'docs-1')
  page.tabs = page.tabs.filter(({ id }) => id !== 'shop-2')
  attention.reconcileUserAttention(page as never)
  expect(reasons()).toEqual(['Approve the payout.'])
})
