import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { BrowserState } from '../../src/shared/types.js'
import { PAGE_CARD_GUTTER } from '../../src/shared/page-card.js'
import { useMcpWorkspace } from '../../scripts/mcp-workspace.js'
import { closeHronaut, expect, launchHronaut, test } from './fixtures.js'
import { openTabsView } from './home-tabs-view.js'
import { hronautWindowCount, launchRejected, quitNotice, type Scope } from './workspace-metadata-fixtures.js'
import { evaluateInSidebarOverlay, sidebarOverlayShown, sidebarOverlayView } from './sidebar-overlay-view.js'

const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const WORKSPACE_RESUME_KEY_PATTERN = /^hrw1_[A-Za-z0-9_-]{43}$/

function text(result: CallToolResult): string {
  const content = result.content.find((item) => item.type === 'text')
  return content?.type === 'text' ? content.text : ''
}

async function connectClient(name: string, port: number, token: string): Promise<Client> {
  await expect.poll(async () => {
    try {
      return (await fetch(`http://127.0.0.1:${port}/healthz`, {
        headers: { authorization: `Bearer ${token}` }
      })).ok
    } catch {
      return false
    }
  }).toBe(true)
  const client = new Client({ name, version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } }
  }))
  return client
}

async function createWorkspaceAccess(client: Client, name: string, color?: string, description?: string): Promise<{ id: string; resumeKey: string }> {
  const result = await client.callTool({
    name: 'browser_workspaces',
    arguments: { action: 'create', name, ...(color ? { color } : {}), ...(description ? { description } : {}) }
  }) as CallToolResult
  expect(result.isError, text(result)).not.toBe(true)
  const workspace = JSON.parse(text(result)) as { id: string; resumeKey: string }
  expect(workspace.resumeKey).toMatch(WORKSPACE_RESUME_KEY_PATTERN)
  return workspace
}

async function createWorkspace(client: Client, name: string, color?: string): Promise<string> {
  return (await createWorkspaceAccess(client, name, color)).id
}

test('uses UUIDv7 for tabs and returns to Home without creating Default', async ({ appWindow }) => {
  const initial = await appWindow.evaluate(`window.hronaut.getState()`) as BrowserState
  expect(initial.tabs).toHaveLength(1)
  expect(initial.tabs[0]!.id).toMatch(UUID_V7_PATTERN)
  await appWindow.evaluate(`window.hronaut.closeTab(${JSON.stringify(initial.tabs[0]!.id)})`)
  const replacement = await appWindow.evaluate(`window.hronaut.getState()`) as BrowserState
  expect(initial.mcpTabGroups).toEqual([])
  expect(replacement.mcpTabGroups).toEqual([])
  expect(replacement.tabs).toEqual([
    expect.objectContaining({
      id: expect.stringMatching(UUID_V7_PATTERN),
      url: 'hronaut://home/'
    })
  ])
})

test('keeps empty workspaces visible and opens a tab from each workspace action', async ({
  appWindow,
  mcpPort,
  mcpToken
}) => {
  const client = await connectClient('empty-workspace-ui', mcpPort, mcpToken)
  try {
    const workspaceId = await createWorkspace(client, 'Empty investigation', 'cyan')
    const workspaceControl = appWindow.locator('.tab-group-label', { hasText: 'Empty investigation' })
    await expect(workspaceControl).toBeVisible()
    await expect(workspaceControl).toHaveAccessibleName('Collapse workspace Empty investigation, 0 tabs')
    await expect(appWindow.getByRole('tab')).toHaveCount(0)

    const workspaceNewTab = appWindow.getByRole('button', { name: 'New tab in Empty investigation workspace' })
    const createWorkspaceButton = appWindow.getByRole('button', { name: 'Create workspace' })
    const createWorkspaceLabel = createWorkspaceButton.locator('span')
    const [workspaceBounds, newTabBounds, createBounds, createLabelBounds] = await Promise.all([
      workspaceControl.boundingBox(),
      workspaceNewTab.boundingBox(),
      createWorkspaceButton.boundingBox(),
      createWorkspaceLabel.boundingBox()
    ])
    expect(Math.round(workspaceBounds?.height ?? 0)).toBe(29)
    expect(Math.round(newTabBounds?.height ?? 0)).toBe(28)
    expect(Math.round(createBounds?.height ?? 0)).toBe(28)
    const groupBounds = await workspaceControl.locator('..').boundingBox()
    expect(groupBounds).not.toBeNull()
    expect(workspaceBounds!.y).toBeGreaterThan(groupBounds!.y)
    expect(newTabBounds!.x).toBeGreaterThanOrEqual(workspaceBounds!.x + workspaceBounds!.width)
    expect(newTabBounds!.x + newTabBounds!.width).toBeLessThan(groupBounds!.x + groupBounds!.width)
    expect(newTabBounds!.y + newTabBounds!.height).toBeLessThan(groupBounds!.y + groupBounds!.height)
    expect(createLabelBounds?.x ?? 0).toBeGreaterThanOrEqual(createBounds?.x ?? 1)
    expect((createLabelBounds?.x ?? 0) + (createLabelBounds?.width ?? 0))
      .toBeLessThanOrEqual((createBounds?.x ?? 0) + (createBounds?.width ?? 0))
    await expect(createWorkspaceButton).toHaveText('Workspace')
    await createWorkspaceLabel.click()
    const createWorkspaceDialog = appWindow.getByRole('dialog', { name: 'Create workspace' })
    await expect(createWorkspaceDialog).toBeVisible()
    await createWorkspaceDialog.getByRole('button', { name: 'Close workspace editor' }).click()

    await workspaceNewTab.click()
    await expect.poll(() => appWindow.evaluate(`window.hronaut.getState().then((state) => ({
      activeTabId: state.activeTabId,
      workspaceTabIds: state.tabs
        .filter((tab) => tab.mcpGroupId === ${JSON.stringify(workspaceId)})
        .map((tab) => tab.id)
    }))`)).toEqual({
      activeTabId: expect.stringMatching(UUID_V7_PATTERN),
      workspaceTabIds: [expect.stringMatching(UUID_V7_PATTERN)]
    })
    await expect(workspaceControl).toHaveAccessibleName('Collapse workspace Empty investigation, 1 tab')
    await expect(appWindow.getByRole('button', { name: 'New tab in Default workspace' })).toHaveCount(0)
  } finally {
    await client.close()
  }
})

test('keeps many open tabs reachable without covering the fixed topbar actions', async ({ appWindow, electronApp }) => {
  const lastTabId = await appWindow.evaluate(`(async () => {
    const initial = await window.hronaut.createWorkspace({ name: 'Overflow workspace', storage: 'scratch' });
    const workspaceId = initial.mcpTabGroups.find((workspace) => workspace.name === 'Overflow workspace')?.id;
    if (!workspaceId) throw new Error('Overflow workspace was not found');
    await window.hronaut.closeTab(initial.activeTabId);
    let lastTabId = '';
    for (let index = 1; index <= 12; index += 1) {
      const url = 'data:text/html,<title>Overflow tab ' + index + '</title><main>Overflow ' + index + '</main>';
      const state = await window.hronaut.newTab({ url, active: false, mcpGroupId: workspaceId });
      lastTabId = state.tabs.find((tab) => tab.url === url)?.id ?? '';
    }
    return lastTabId;
  })()`) as string
  expect(lastTabId).toMatch(UUID_V7_PATTERN)

  const strip = appWindow.getByRole('group', { name: 'Browser tabs and workspaces' })
  await expect.poll(() => strip.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
  const previousTabs = appWindow.locator('.tabs-scroll-button.previous')
  const moreTabs = appWindow.getByRole('button', { name: 'Show more tabs' })
  await expect(previousTabs).toBeHidden()
  await expect(moreTabs).toBeEnabled()

  const [moreBounds, actionsBounds] = await Promise.all([
    moreTabs.boundingBox(),
    appWindow.locator('.topbar-actions').boundingBox()
  ])
  expect((moreBounds?.x ?? 0) + (moreBounds?.width ?? 0)).toBeLessThanOrEqual(actionsBounds?.x ?? 0)

  await strip.dispatchEvent('wheel', { deltaY: 220 })
  await expect.poll(() => strip.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)

  await strip.evaluate((element) => { element.scrollLeft = 0 })
  await moreTabs.click()
  await expect.poll(() => strip.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)

  await appWindow.evaluate(`window.hronaut.selectTab(${JSON.stringify(lastTabId)})`)
  await expect.poll(() => appWindow.locator('[data-active-tab="true"]').evaluate((element) => {
    const tab = element.getBoundingClientRect()
    const strip = element.closest('.tabs-strip')?.getBoundingClientRect()
    return Boolean(strip && tab.left >= strip.left + 30 && tab.right <= strip.right - 30)
  })).toBe(true)
  await expect(previousTabs).toBeVisible()
  await expect(previousTabs).toBeEnabled()
  await expect.poll(() => appWindow.locator('.tabs-strip-shell').evaluate((shell) => {
    const stripBounds = shell.querySelector<HTMLElement>('.tabs-strip')?.getBoundingClientRect()
    if (!stripBounds) throw new Error('Horizontal tab strip was not found')
    const controls = [...shell.querySelectorAll<HTMLElement>('.tabs-scroll-button')]
      .filter((control) => getComputedStyle(control).visibility !== 'hidden')
      .map((control) => ({ label: control.getAttribute('aria-label'), bounds: control.getBoundingClientRect() }))
    return [...shell.querySelectorAll<HTMLElement>('.tab-group-label, .workspace-new-tab, .tab, .new-workspace')]
      .flatMap((item) => {
        const itemBounds = item.getBoundingClientRect()
        const visibleItemBounds = {
          left: Math.max(itemBounds.left, stripBounds.left),
          right: Math.min(itemBounds.right, stripBounds.right),
          top: Math.max(itemBounds.top, stripBounds.top),
          bottom: Math.min(itemBounds.bottom, stripBounds.bottom)
        }
        return controls
          .filter(({ bounds }) => (
            visibleItemBounds.left < bounds.right
            && visibleItemBounds.right > bounds.left
            && visibleItemBounds.top < bounds.bottom
            && visibleItemBounds.bottom > bounds.top
          ))
          .map(({ label }) => `${item.getAttribute('aria-label') ?? item.textContent?.trim()} intersects ${label}`)
      })
  })).toEqual([])

  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(760, 600))
  await expect.poll(() => appWindow.locator('[data-active-tab="true"]').evaluate((element) => {
    const tab = element.getBoundingClientRect()
    const strip = element.closest('.tabs-strip')?.getBoundingClientRect()
    return Boolean(strip && tab.left >= strip.left + 30 && tab.right <= strip.right - 30)
  })).toBe(true)

  const firstTabId = await appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs.find((tab) => tab.title === 'Overflow tab 1')?.id)`) as string
  const partiallyVisibleTabId = await appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs.find((tab) => tab.title === 'Overflow tab 8')?.id)`) as string
  expect(firstTabId).toMatch(UUID_V7_PATTERN)
  expect(partiallyVisibleTabId).toMatch(UUID_V7_PATTERN)
  await appWindow.evaluate(`window.hronaut.selectTab(${JSON.stringify(partiallyVisibleTabId)})`)
  await expect.poll(() => strip.evaluate(async (element) => {
    const before = element.scrollLeft
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    return Math.abs(element.scrollLeft - before) < 1
  })).toBe(true)
  await strip.evaluate((element) => {
    const active = element.querySelector<HTMLElement>('[data-active-tab="true"]')
    if (!active) throw new Error('Active crowded tab was not found')
    element.scrollLeft = active.offsetLeft + active.offsetWidth / 2
  })
  await expect.poll(() => appWindow.locator('[data-active-tab="true"]').evaluate((element) => {
    const tab = element.getBoundingClientRect()
    const stripBounds = element.closest('.tabs-strip')?.getBoundingClientRect()
    return Boolean(stripBounds && tab.left < stripBounds.left && tab.right > stripBounds.left)
  })).toBe(true)
  await appWindow.evaluate(`window.hronaut.setTabPinned(${JSON.stringify(firstTabId)}, true)`)
  await expect.poll(() => appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs.find((tab) => tab.id === ${JSON.stringify(firstTabId)})?.pinned)`)).toBe(true)
  await expect.poll(() => appWindow.locator('[data-active-tab="true"]').evaluate((element) => {
    const tab = element.getBoundingClientRect()
    const stripBounds = element.closest('.tabs-strip')?.getBoundingClientRect()
    return Boolean(stripBounds && tab.left >= stripBounds.left + 30 && tab.right <= stripBounds.right - 30)
  })).toBe(true)
  await appWindow.evaluate(`window.hronaut.setTabPinned(${JSON.stringify(firstTabId)}, false)`)
  await expect.poll(() => appWindow.locator('[data-active-tab="true"]').evaluate((element) => {
    const tab = element.getBoundingClientRect()
    const strip = element.closest('.tabs-strip')?.getBoundingClientRect()
    return Boolean(strip && tab.left >= strip.left + 30 && tab.right <= strip.right - 30)
  })).toBe(true)
  await appWindow.evaluate(`window.hronaut.selectTab(${JSON.stringify(lastTabId)})`)

  const firstTab = appWindow.getByRole('tab', { name: /^Overflow tab 1 —/ })
  const lastTab = appWindow.getByRole('tab', { name: /^Overflow tab 12 —/ })
  const previousTab = appWindow.getByRole('tab', { name: /^Overflow tab 11 —/ })
  await lastTab.focus()
  await lastTab.press('Home')
  await expect(firstTab).toBeFocused()
  expect(await appWindow.evaluate(`window.hronaut.getState().then((state) => state.activeTabId)`)).toBe(lastTabId)

  await firstTab.press('End')
  await expect(lastTab).toBeFocused()
  await lastTab.press('ArrowLeft')
  await expect(previousTab).toBeFocused()
  await expect(previousTab).toHaveAttribute('tabindex', '0')
  await expect(appWindow.locator('.tab[tabindex="0"]')).toHaveCount(1)
  expect(await appWindow.evaluate(`window.hronaut.getState().then((state) => state.activeTabId)`)).toBe(lastTabId)

  await previousTab.press('Enter')
  await expect.poll(() => appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs.find((tab) => tab.active)?.title)`)).toBe('Overflow tab 11')

  const middleClickTarget = appWindow.getByRole('tab', { name: /^Overflow tab 10 —/ })
  await middleClickTarget.dispatchEvent('auxclick', { button: 1 })
  await expect(middleClickTarget).toHaveCount(0)
  await expect.poll(() => appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs.find((tab) => tab.active)?.title)`)).toBe('Overflow tab 11')

  await appWindow.getByRole('button', { name: 'Settings' }).click()
  await appWindow.getByRole('button', { name: /^Appearance/ }).click()
  await appWindow.getByRole('combobox', { name: 'Tab position' }).selectOption('left')
  await appWindow.getByRole('button', { name: 'Close settings', exact: true }).click()
  const verticalNavigation = appWindow.getByRole('navigation', { name: 'Tab navigation' })
  await expect(verticalNavigation).toHaveClass(/vertical/)
  await expect.poll(() => appWindow.evaluate(() => {
    const toolbar = document.querySelector<HTMLElement>('.toolbar')?.getBoundingClientRect()
    const rail = document.querySelector<HTMLElement>('.topbar')?.getBoundingClientRect()
    const navigation = document.querySelector<HTMLElement>('.browser-tabs-bar.vertical')?.getBoundingClientRect()
    const actions = document.querySelector<HTMLElement>('.topbar-actions')?.getBoundingClientRect()
    if (!toolbar || !rail || !navigation || !actions) return null
    return {
      toolbarIsRightTopRow: Math.round(toolbar.top) === 0
        && toolbar.left >= rail.right - 1
        && Math.round(toolbar.right) === window.innerWidth,
      railIsLeftColumn: Math.round(rail.left) === 0
        && rail.right > 0
        && rail.right <= 280
        && Math.round(rail.top) === 0
        && Math.round(rail.bottom) === window.innerHeight,
      navigationInsideRail: navigation.left >= rail.left
        && navigation.right <= rail.right
        && navigation.top >= rail.top
        && navigation.bottom <= actions.top,
      actionsInsideRail: actions.left >= rail.left
        && actions.right <= rail.right
        && actions.top >= navigation.bottom
        && actions.bottom <= rail.bottom
    }
  })).toEqual({
    toolbarIsRightTopRow: true,
    railIsLeftColumn: true,
    navigationInsideRail: true,
    actionsInsideRail: true
  })
  await expect.poll(() => appWindow.locator('[data-active-tab="true"]').evaluate((element) => {
    const tab = element.getBoundingClientRect()
    const stripBounds = element.closest('.tabs-strip')?.getBoundingClientRect()
    return Boolean(stripBounds && tab.top >= stripBounds.top && tab.bottom <= stripBounds.bottom)
  })).toBe(true)
  await expect.poll(() => strip.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await strip.evaluate((element) => { element.scrollTop = (element.scrollHeight - element.clientHeight) / 2 })
  await expect.poll(() => strip.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await expect.poll(() => appWindow.locator('.tabs-scroll-button.previous').isEnabled()).toBe(true)
  await expect.poll(() => appWindow.locator('.tabs-scroll-button.next').isEnabled()).toBe(true)
  expect(await verticalNavigation.evaluate((navigation) => {
    const strip = navigation.querySelector<HTMLElement>('.tabs-strip')
    if (!strip) throw new Error('Vertical tab strip was not found')
    const stripBounds = strip.getBoundingClientRect()
    const controls = [...navigation.querySelectorAll<HTMLElement>('.tabs-scroll-button')]
      .filter((control) => getComputedStyle(control).visibility !== 'hidden')
      .map((control) => ({ label: control.getAttribute('aria-label'), bounds: control.getBoundingClientRect() }))
    return [...navigation.querySelectorAll<HTMLElement>('.tab')].flatMap((tab) => {
      const tabBounds = tab.getBoundingClientRect()
      const visibleTabBounds = {
        left: Math.max(tabBounds.left, stripBounds.left),
        right: Math.min(tabBounds.right, stripBounds.right),
        top: Math.max(tabBounds.top, stripBounds.top),
        bottom: Math.min(tabBounds.bottom, stripBounds.bottom)
      }
      return controls
        .filter(({ bounds }) => (
          visibleTabBounds.left < bounds.right
          && visibleTabBounds.right > bounds.left
          && visibleTabBounds.top < bounds.bottom
          && visibleTabBounds.bottom > bounds.top
        ))
        .map(({ label }) => `${tab.getAttribute('aria-label')} intersects ${label}`)
    })
  })).toEqual([])
  // Closing the Settings tab restores keyboard focus to the selected page tab.
  // First verify the rail stays usable, then leave it before checking compact
  // native page bounds: keyboard focus must keep an expanded rail available.
  await appWindow.getByRole('combobox', { name: 'Address' }).hover()
  await appWindow.getByRole('combobox', { name: 'Address' }).focus()
  await expect(verticalNavigation).toHaveClass(/rail-collapsed/)
  // The folded rail is 56 px; the page card keeps its gutter at the right edge.
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    const websiteView = window?.contentView.children[0]
    return {
      x: websiteView?.getBounds().x,
      width: websiteView?.getBounds().width,
      contentWidth: window?.getContentBounds().width
    }
  })).toEqual({ x: 56, width: 760 - 56 - PAGE_CARD_GUTTER, contentWidth: 760 })

  const unpinRail = appWindow.getByRole('button', { name: 'Collapse tab rail when not in use' })
  await expect(unpinRail).toHaveAttribute('aria-pressed', 'true')
  await unpinRail.click()
  await appWindow.getByRole('combobox', { name: 'Address' }).hover()
  await appWindow.getByRole('combobox', { name: 'Address' }).focus()
  await expect(verticalNavigation).toHaveClass(/rail-collapsed/)
  await expect(appWindow.locator('.topbar')).toHaveClass(/rail-collapsed/)
  await expect(appWindow.locator('.topbar-actions')).toBeHidden()
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    const websiteView = window?.contentView.children[0]
    return {
      x: websiteView?.getBounds().x,
      width: websiteView?.getBounds().width,
      contentWidth: window?.getContentBounds().width
    }
  })).toEqual({ x: 56, width: 760 - 56 - PAGE_CARD_GUTTER, contentWidth: 760 })
  expect(await appWindow.evaluate("localStorage.getItem('hronaut:vertical-tab-rail-pinned')")).toBe('false')
  const selectedRailTab = appWindow.locator('[data-active-tab="true"]')
  await expect(selectedRailTab).toHaveAttribute('aria-selected', 'true')
  await expect(selectedRailTab.locator('.tab-active-indicator')).toBeVisible()
  expect(await selectedRailTab.evaluate((element) => {
    const indicator = element.querySelector<HTMLElement>('.tab-active-indicator')
    const indicatorBounds = indicator?.getBoundingClientRect()
    const style = getComputedStyle(element)
    return {
      markerVisible: (indicatorBounds?.width ?? 0) >= 8 && (indicatorBounds?.height ?? 0) >= 8,
      backgroundVisible: style.backgroundColor !== 'rgba(0, 0, 0, 0)',
      shadowVisible: style.boxShadow !== 'none'
    }
  })).toEqual({
    markerVisible: true,
    backgroundVisible: true,
    shadowVisible: true
  })
  await expect(verticalNavigation.locator('.tab:not(.active) .tab-active-indicator')).toHaveCount(0)

  // The pointer opens the rail over the page, in main's view, with its footer commands; the shell's own rail stays
  // folded and the page keeps its place beside it.
  await verticalNavigation.hover()
  await expect.poll(() => sidebarOverlayShown(electronApp)).toBe(true)
  await expect(verticalNavigation).toHaveClass(/rail-collapsed/)
  await expect(appWindow.locator('.topbar')).toHaveClass(/rail-collapsed/)
  const openRail = (await sidebarOverlayView(electronApp))!
  expect(openRail.bounds).toMatchObject({ x: 0, width: 280 })
  expect(await evaluateInSidebarOverlay<boolean>(electronApp, `(() => {
    const rail = document.querySelector('.topbar')?.getBoundingClientRect()
    const buttons = [...document.querySelectorAll('.topbar-actions button')]
    if (!rail || !buttons.length) return false
    return buttons.every((button) => {
      const bounds = button.getBoundingClientRect()
      return bounds.width > 0 && bounds.left >= rail.left && bounds.right <= rail.right && bounds.bottom <= rail.bottom
    })
  })()`)).toBe(true)
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    const websiteView = window?.contentView.children[0]
    return websiteView?.getBounds().x
  })).toBe(56)

  await appWindow.getByRole('combobox', { name: 'Address' }).hover()
  await expect.poll(() => sidebarOverlayShown(electronApp)).toBe(false)
  await expect(verticalNavigation).toHaveClass(/rail-collapsed/)
  await expect.poll(() => electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]
    const websiteView = window?.contentView.children[0]
    return websiteView?.getBounds().x
  })).toBe(56)

  await lastTab.focus()
  await lastTab.press('ArrowUp')
  await expect(previousTab).toBeFocused()
  await strip.evaluate((element) => { element.scrollTop = 0 })
  await strip.dispatchEvent('wheel', { deltaY: 180 })
  await expect.poll(() => strip.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)

  const tabsToClose = await appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs
    .filter((tab) => /^Overflow tab [1-8]$/.test(tab.title))
    .map((tab) => tab.id))`) as string[]
  expect(tabsToClose).toHaveLength(8)
  for (const tabId of tabsToClose) await appWindow.evaluate(`window.hronaut.closeTab(${JSON.stringify(tabId)})`)
  await expect.poll(() => strip.evaluate((element) => {
    const shell = element.closest<HTMLElement>('.tabs-strip-shell')
    return Boolean(shell && element.scrollHeight <= shell.clientHeight + 1)
  })).toBe(true)
  await expect(appWindow.locator('.tabs-scroll-button')).toHaveCount(0)
  await expect(appWindow.locator('.tabs-strip-shell')).not.toHaveClass(/has-tab-overflow/)

  await appWindow.getByRole('button', { name: 'Open Hronaut Home' }).click()
  await expect(appWindow.locator('.toolbar')).toHaveCount(0)
  await expect.poll(() => appWindow.locator('.topbar').evaluate((rail) => {
    const bounds = rail.getBoundingClientRect()
    return Math.round(bounds.top) === 0 && Math.round(bounds.bottom) === window.innerHeight
  })).toBe(true)
})

test('does not offer or attempt tab reordering across workspace boundaries', async ({ appWindow }) => {
  await appWindow.evaluate(`window.hronaut.newTab({
    url: 'data:text/html,<title>Default drag source</title><main>Default</main>',
    active: true
  })`)
  const isolatedState = await appWindow.evaluate(`window.hronaut.createWorkspace({
    name: 'Drag isolation',
    color: 'cyan',
    storage: 'scratch'
  })`) as BrowserState
  const isolatedTabId = isolatedState.activeTabId
  expect(isolatedTabId).toMatch(UUID_V7_PATTERN)
  await appWindow.evaluate(`window.hronaut.navigate({
    tabId: ${JSON.stringify(isolatedTabId)},
    url: 'data:text/html,<title>Isolated drag target</title><main>Isolated</main>'
  })`)
  await expect(appWindow.getByRole('tab', { name: /^Default drag source/ })).toBeVisible()
  await expect(appWindow.getByRole('tab', { name: /^Isolated drag target/ })).toBeVisible()

  const before = await appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs
    .filter((tab) => !tab.url.startsWith('hronaut://'))
    .map(({ id, mcpGroupId }) => ({ id, mcpGroupId })))`)
  await appWindow.getByRole('tab', { name: /^Default drag source/ }).dragTo(
    appWindow.getByRole('tab', { name: /^Isolated drag target/ }),
    { targetPosition: { x: 3, y: 18 } }
  )

  await expect.poll(() => appWindow.evaluate(`window.hronaut.getState().then((state) => state.tabs
    .filter((tab) => !tab.url.startsWith('hronaut://'))
    .map(({ id, mcpGroupId }) => ({ id, mcpGroupId })))`)).toEqual(before)
  await expect(appWindow.getByRole('alert', { name: 'Browser action failed' })).toHaveCount(0)
})

test('keeps destructive tab cleanup actions inside the selected workspace', async ({
  appWindow,
  electronApp
}) => {
  const sharedUrl = 'data:text/html,<title>Workspace cleanup duplicate</title><main>Duplicate</main>'
  const defaultRightUrl = 'data:text/html,<title>Default cleanup right</title><main>Default right</main>'
  const isolatedOtherUrl = 'data:text/html,<title>Isolated cleanup survivor</title><main>Isolated survivor</main>'
  const defaultOtherUrl = 'data:text/html,<title>Default cleanup other</title><main>Default other</main>'
  const initial = await appWindow.evaluate("window.hronaut.createWorkspace({ name: 'Human cleanup', storage: 'scratch' })") as BrowserState
  const defaultWorkspaceId = initial.mcpTabGroups.find((workspace) => workspace.name === 'Human cleanup')?.id
  await appWindow.evaluate(`window.hronaut.closeTab(${JSON.stringify(initial.activeTabId)})`)
  expect(defaultWorkspaceId).toMatch(UUID_V7_PATTERN)

  const defaultSourceId = await appWindow.evaluate(`window.hronaut.newTab({
    url: ${JSON.stringify(sharedUrl)},
    active: true,
    mcpGroupId: ${JSON.stringify(defaultWorkspaceId)}
  }).then((state) => state.activeTabId)`) as string
  const defaultDuplicateId = await appWindow.evaluate(`window.hronaut.newTab({
    url: ${JSON.stringify(sharedUrl)},
    active: false,
    mcpGroupId: ${JSON.stringify(defaultWorkspaceId)}
  }).then((state) => state.tabs.find((tab) => tab.id !== ${JSON.stringify(defaultSourceId)} && tab.url === ${JSON.stringify(sharedUrl)})?.id)`) as string
  const defaultRightId = await appWindow.evaluate(`window.hronaut.newTab({
    url: ${JSON.stringify(defaultRightUrl)},
    active: false,
    mcpGroupId: ${JSON.stringify(defaultWorkspaceId)}
  }).then((state) => state.tabs.find((tab) => tab.url === ${JSON.stringify(defaultRightUrl)})?.id)`) as string

  const isolatedState = await appWindow.evaluate(`window.hronaut.createWorkspace({
    name: 'Cleanup isolation',
    color: 'cyan',
    storage: 'scratch'
  })`) as BrowserState
  const isolatedWorkspaceId = isolatedState.mcpTabGroups.find((workspace) => workspace.name === 'Cleanup isolation')?.id
  const isolatedDuplicateId = isolatedState.activeTabId
  expect(isolatedWorkspaceId).toMatch(UUID_V7_PATTERN)
  expect(isolatedDuplicateId).toMatch(UUID_V7_PATTERN)
  await appWindow.evaluate(`window.hronaut.navigate({
    tabId: ${JSON.stringify(isolatedDuplicateId)},
    url: ${JSON.stringify(sharedUrl)}
  })`)
  const isolatedOtherId = await appWindow.evaluate(`window.hronaut.newTab({
    url: ${JSON.stringify(isolatedOtherUrl)},
    active: false,
    mcpGroupId: ${JSON.stringify(isolatedWorkspaceId)}
  }).then((state) => state.tabs.find((tab) => tab.url === ${JSON.stringify(isolatedOtherUrl)})?.id)`) as string

  await electronApp.evaluate(({ Menu }) => {
    ;(globalThis as typeof globalThis & { __hronautWorkspaceCleanupMenu?: Electron.Menu })
      .__hronautWorkspaceCleanupMenu = undefined
    Menu.prototype.popup = function (): void {
      ;(globalThis as typeof globalThis & { __hronautWorkspaceCleanupMenu?: Electron.Menu })
        .__hronautWorkspaceCleanupMenu = this
    }
  })
  const openSourceMenu = async (): Promise<void> => {
    await appWindow.getByRole('tab', { name: /^Workspace cleanup duplicate/ }).first().click({ button: 'right' })
  }
  const clickMenuItem = (id: string): Promise<void> => electronApp.evaluate((_electron, menuId) => {
    const menu = (globalThis as typeof globalThis & { __hronautWorkspaceCleanupMenu?: Electron.Menu })
      .__hronautWorkspaceCleanupMenu
    const item = menu?.getMenuItemById(menuId)
    if (!item?.click || !item.enabled) throw new Error(`Enabled ${menuId} context action was not found`)
    ;(item.click as unknown as () => void)()
  }, id)
  const openTabIds = (): Promise<string[]> => appWindow.evaluate(
    'window.hronaut.getState().then((state) => state.tabs.map((tab) => tab.id))'
  )

  await openSourceMenu()
  await clickMenuItem('close-duplicate-tabs')
  await expect.poll(openTabIds).toEqual(expect.arrayContaining([
    defaultSourceId,
    defaultRightId,
    isolatedDuplicateId,
    isolatedOtherId
  ]))
  await expect.poll(openTabIds).not.toContain(defaultDuplicateId)

  await openSourceMenu()
  await expect.poll(() => electronApp.evaluate(() => {
    const menu = (globalThis as typeof globalThis & { __hronautWorkspaceCleanupMenu?: Electron.Menu })
      .__hronautWorkspaceCleanupMenu
    return menu?.getMenuItemById('close-duplicate-tabs')?.enabled
  })).toBe(false)
  await clickMenuItem('close-tabs-to-right')
  await expect.poll(openTabIds).toEqual(expect.arrayContaining([
    defaultSourceId,
    isolatedDuplicateId,
    isolatedOtherId
  ]))
  await expect.poll(openTabIds).not.toContain(defaultRightId)

  await openSourceMenu()
  await expect.poll(() => electronApp.evaluate(() => {
    const menu = (globalThis as typeof globalThis & { __hronautWorkspaceCleanupMenu?: Electron.Menu })
      .__hronautWorkspaceCleanupMenu
    return ['close-other-tabs', 'close-tabs-to-right', 'close-duplicate-tabs']
      .map((id) => ({ id, enabled: menu?.getMenuItemById(id)?.enabled }))
  })).toEqual([
    { id: 'close-other-tabs', enabled: false },
    { id: 'close-tabs-to-right', enabled: false },
    { id: 'close-duplicate-tabs', enabled: false }
  ])

  const defaultOtherId = await appWindow.evaluate(`window.hronaut.newTab({
    url: ${JSON.stringify(defaultOtherUrl)},
    active: false,
    mcpGroupId: ${JSON.stringify(defaultWorkspaceId)}
  }).then((state) => state.tabs.find((tab) => tab.url === ${JSON.stringify(defaultOtherUrl)})?.id)`) as string
  await openSourceMenu()
  await clickMenuItem('close-other-tabs')
  await expect.poll(openTabIds).toEqual(expect.arrayContaining([
    defaultSourceId,
    isolatedDuplicateId,
    isolatedOtherId
  ]))
  await expect.poll(openTabIds).not.toContain(defaultOtherId)
})

test('requires visible workspaces and keeps each tool inside its selected workspace', async ({
  appWindow,
  mcpPort,
  mcpToken
}) => {
  const first = await connectClient('group-test-first', mcpPort, mcpToken)
  const second = await connectClient('group-test-second', mcpPort, mcpToken)
  try {
    const availableTools = await first.listTools()
    const groupsTool = availableTools.tools.find((tool) => tool.name === 'browser_workspaces')
    expect(groupsTool?.description).toContain('Start with action=list to see existing workspaces marked forkOnly')
    expect(groupsTool?.description).toContain('Creation choice 1 — from scratch: storage=scratch (the default)')
    expect(groupsTool?.description).toContain('{"action":"create","name":"Task name","storage":"scratch"}')
    expect(groupsTool?.description).toContain('Pass the stable UUIDv7 id returned by your own create call as workspaceId')
    expect(groupsTool?.description).toContain('Create also returns a private resumeKey')
    expect(groupsTool?.description).toContain('action=list returns owned or resumed workspaces with direct access, plus forkOnly metadata')
    expect(groupsTool?.inputSchema).toMatchObject({
      properties: {
        action: {
          enum: expect.arrayContaining(['create', 'resume', 'claim-ownership', 'release-ownership'])
        },
        workspaceId: {
          description: expect.stringContaining('Stable UUIDv7 id returned by your own create call')
        },
        resumeKey: {
          description: expect.stringContaining('Only for resume: the private key')
        },
        storage: {
          enum: ['scratch', 'fork-workspace'],
          description: expect.stringContaining('scratch (default) starts clean')
        },
        origins: {
          type: 'array',
          description: expect.stringContaining('For fork-workspace: copy only these HTTP(S) origins')
        }
      }
    })
    const initialWorkspaces = await first.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(initialWorkspaces))).toEqual([])
    const defaultWorkspaceId = await appWindow.evaluate(`(async () => {
      const state = await window.hronaut.createWorkspace({ name: 'Human workspace', storage: 'scratch' });
      const id = state.mcpTabGroups.find((workspace) => workspace.name === 'Human workspace')?.id;
      await window.hronaut.closeTab(state.activeTabId);
      return id;
    })()`) as string
    expect(defaultWorkspaceId).toMatch(UUID_V7_PATTERN)
    const defaultStatus = await first.callTool({
      name: 'browser_status',
      arguments: { workspaceId: defaultWorkspaceId }
    }) as CallToolResult
    expect(defaultStatus.isError).toBe(true)
    expect(text(defaultStatus)).toContain('not authorized for this MCP client')
    const defaultOrigins = await first.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'list-origins', workspaceId: defaultWorkspaceId }
    }) as CallToolResult
    expect(defaultOrigins.isError).toBe(true)
    expect(text(defaultOrigins)).toContain('not authorized for this MCP client')
    const defaultRename = await first.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'rename', workspaceId: defaultWorkspaceId, name: 'Agent profile' }
    }) as CallToolResult
    expect(defaultRename.isError).toBe(true)
    expect(text(defaultRename)).toContain('not authorized for this MCP client')

    const unscoped = await first.callTool({ name: 'browser_status', arguments: {} }) as CallToolResult
    expect(unscoped.isError).toBe(true)
    expect(text(unscoped)).toContain('workspaceId')

    const firstGroupId = (await createWorkspaceAccess(first, 'Checkout agent', 'blue', 'Reproduce and diagnose checkout failures')).id
    const secondGroupId = await createWorkspace(second, 'Documentation agent', 'cyan')
    expect(firstGroupId).toMatch(UUID_V7_PATTERN)
    expect(secondGroupId).toMatch(UUID_V7_PATTERN)
    const listed = await first.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(listed))).toEqual([
      expect.objectContaining({ id: firstGroupId, name: 'Checkout agent', description: 'Reproduce and diagnose checkout failures', color: 'blue', tabCount: 0 })
    ])
    expect(text(listed)).not.toContain(secondGroupId)

    const renamed = await first.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'rename', workspaceId: firstGroupId, name: 'Checkout debugging' }
    }) as CallToolResult
    expect(renamed.isError, text(renamed)).not.toBe(true)
    expect(JSON.parse(text(renamed))).toMatchObject({ id: firstGroupId, name: 'Checkout debugging' })
    const afterRename = await first.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(afterRename))).toContainEqual(expect.objectContaining({
      id: firstGroupId,
      name: 'Checkout debugging',
      color: 'blue'
    }))
    const duplicateRename = await second.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'rename', workspaceId: secondGroupId, name: ' checkout debugging ' }
    }) as CallToolResult
    expect(duplicateRename.isError, text(duplicateRename)).not.toBe(true)
    expect(JSON.parse(text(duplicateRename))).toMatchObject({
      id: secondGroupId,
      name: 'checkout debugging'
    })
    const recolored = await first.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'update', workspaceId: firstGroupId, description: 'Checkout regression investigation', color: 'orange' }
    }) as CallToolResult
    expect(recolored.isError, text(recolored)).not.toBe(true)
    expect(JSON.parse(text(recolored))).toMatchObject({ id: firstGroupId, name: 'Checkout debugging', description: 'Checkout regression investigation', color: 'orange' })
    const listedOrigins = await first.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'list-origins', workspaceId: firstGroupId }
    }) as CallToolResult
    expect(listedOrigins.isError, text(listedOrigins)).not.toBe(true)
    expect(JSON.parse(text(listedOrigins))).toEqual([])
    const imported = await first.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'import-default', workspaceId: firstGroupId, origins: [] }
    }) as CallToolResult
    expect(imported.isError).toBe(true)
    expect(text(imported)).toContain('Invalid')

    const firstOpened = await first.callTool({
      name: 'browser_new_tab',
      arguments: { workspaceId: firstGroupId, url: 'data:text/html,<title>Checkout workspace</title><h1>Checkout</h1>' }
    }) as CallToolResult
    const firstState = JSON.parse(text(firstOpened)) as { activeTabId: string; tabs: Array<{ id: string; workspaceId: string }> }
    const firstTabId = firstState.activeTabId
    expect(firstTabId).toMatch(UUID_V7_PATTERN)
    expect(firstState.tabs).toEqual([expect.objectContaining({ id: firstTabId, workspaceId: firstGroupId })])
    const malformedTabId = await first.callTool({
      name: 'browser_select_tab',
      arguments: { workspaceId: firstGroupId, tabId: 'not-a-uuid-v7' }
    }) as CallToolResult
    expect(malformedTabId.isError).toBe(true)
    expect(text(malformedTabId)).toContain('Tab ID must be a UUIDv7')

    const secondOpened = await second.callTool({
      name: 'browser_new_tab',
      arguments: { workspaceId: secondGroupId, url: 'data:text/html,<title>Docs workspace</title><h1>Docs</h1>' }
    }) as CallToolResult
    const secondTabId = (JSON.parse(text(secondOpened)) as { activeTabId: string }).activeTabId

    await appWindow.evaluate(`window.hronaut.newTab({ url: 'data:text/html,<title>Human default tab</title><h1>Human</h1>', active: true, mcpGroupId: ${JSON.stringify(defaultWorkspaceId)} })`)
    await appWindow.evaluate(`window.hronaut.newTab({ url: 'data:text/html,<title>Another human tab</title><h1>Human two</h1>', active: false, mcpGroupId: ${JSON.stringify(defaultWorkspaceId)} })`)
    const humanState = await appWindow.evaluate(`window.hronaut.getState()`) as BrowserState
    const defaultGroup = humanState.mcpTabGroups.find((group) => group.id === defaultWorkspaceId)
    expect(defaultGroup).toMatchObject({ name: 'Human workspace', tabCount: 2 })
    expect(humanState.tabs.filter((tab) => tab.mcpGroupId === defaultGroup?.id)).toHaveLength(2)
    await expect(appWindow.locator('.tab-group-label', { hasText: 'Human workspace' })).toContainText('Human workspace')

    const firstTabs = await first.callTool({ name: 'browser_tabs', arguments: { workspaceId: firstGroupId } }) as CallToolResult
    expect(JSON.parse(text(firstTabs))).toEqual([expect.objectContaining({ id: firstTabId })])
    expect(text(firstTabs)).not.toContain(secondTabId)

    const crossGroupSnapshot = await second.callTool({
      name: 'browser_snapshot',
      arguments: { workspaceId: secondGroupId, tabId: firstTabId }
    }) as CallToolResult
    expect(crossGroupSnapshot.isError).toBe(true)
    expect(text(crossGroupSnapshot)).toContain('does not belong to workspace')

    await expect(appWindow.locator(`.tab-group-label[data-tooltip*="${firstGroupId}"]`)).toContainText('Checkout debugging')
    await expect(appWindow.locator(`.tab-group-label[data-tooltip*="${secondGroupId}"]`)).toContainText('checkout debugging')

    const popup = await first.callTool({
      name: 'browser_evaluate',
      arguments: {
        workspaceId: firstGroupId,
        tabId: firstTabId,
        script: "window.open('data:text/html,<title>Checkout popup</title><h1>Popup</h1>'); true"
      }
    })
    expect(popup.isError, text(popup as CallToolResult)).not.toBe(true)
    await expect.poll(async () => {
      const result = await first.callTool({ name: 'browser_tabs', arguments: { workspaceId: firstGroupId } }) as CallToolResult
      return (JSON.parse(text(result)) as unknown[]).length
    }).toBe(2)
  } finally {
    await first.close()
    await second.close()
  }
})

test('allows private MCP clients to use the same human label without revealing name collisions', async ({ appWindow, mcpPort, mcpToken }) => {
  const first = await connectClient('same-name-first', mcpPort, mcpToken)
  const second = await connectClient('same-name-second', mcpPort, mcpToken)
  try {
    const firstWorkspaceId = await useMcpWorkspace(first, 'Shared test label', false)
    const secondWorkspaceId = await useMcpWorkspace(second, 'Shared test label', false)
    expect(secondWorkspaceId).not.toBe(firstWorkspaceId)
    const firstList = await first.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    const secondList = await second.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(firstList))).toEqual([
      expect.objectContaining({ id: firstWorkspaceId })
    ])
    expect(JSON.parse(text(secondList))).toEqual([
      expect.objectContaining({ id: secondWorkspaceId })
    ])
    const humanUpdate = await appWindow.evaluate(`window.hronaut.updateTabGroup(${JSON.stringify(firstWorkspaceId)}, {
      name: 'Shared test label',
      color: 'pink'
    }).then(() => 'updated', (error) => String(error.message ?? error))`)
    expect(humanUpdate).toBe('updated')
  } finally {
    await first.close()
    await second.close()
  }
})

test('shows fork metadata while keeping page access private to the creating MCP client', async ({ mcpPort, mcpToken }) => {
  const owner = await connectClient('workspace-owner', mcpPort, mcpToken)
  const other = await connectClient('workspace-other-client', mcpPort, mcpToken)
  try {
    const workspaceId = await createWorkspace(owner, 'Private client workspace', 'purple')
    const opened = await owner.callTool({
      name: 'browser_new_tab',
      arguments: {
        workspaceId,
        url: 'data:text/html,<title>Private client tab</title><h1>Owner only</h1>'
      }
    }) as CallToolResult
    const tabId = (JSON.parse(text(opened)) as { activeTabId: string }).activeTabId

    const listedByOther = await other.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'list' }
    }) as CallToolResult
    expect(JSON.parse(text(listedByOther))).not.toContainEqual(expect.objectContaining({ id: workspaceId }))

    const tabsByOther = await other.callTool({
      name: 'browser_tabs',
      arguments: { workspaceId }
    }) as CallToolResult
    expect(tabsByOther.isError).toBe(true)
    expect(text(tabsByOther)).toContain('not authorized for this MCP client')

    const snapshotByOther = await other.callTool({
      name: 'browser_snapshot',
      arguments: { workspaceId, tabId }
    }) as CallToolResult
    expect(snapshotByOther.isError).toBe(true)
    expect(text(snapshotByOther)).toContain('not authorized for this MCP client')

    const ownerTabs = await owner.callTool({
      name: 'browser_tabs',
      arguments: { workspaceId }
    }) as CallToolResult
    expect(ownerTabs.isError, text(ownerTabs)).not.toBe(true)
    expect(JSON.parse(text(ownerTabs))).toContainEqual(expect.objectContaining({ id: tabId }))

    const archivedByOwner = await owner.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'save', workspaceId }
    }) as CallToolResult
    expect(archivedByOwner.isError, text(archivedByOwner)).not.toBe(true)
    const archived = JSON.parse(text(archivedByOwner)) as { id: string; resumeKey: string }
    expect(archived.resumeKey).toMatch(WORKSPACE_RESUME_KEY_PATTERN)

    const archivesByOther = await other.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'list' }
    }) as CallToolResult
    expect(JSON.parse(text(archivesByOther))).toEqual([{
      id: archived.id, name: 'Private client workspace', description: '', color: 'purple',
      archived: true, agentAccess: true, forkOnly: true,
      forkWith: { action: 'create', storage: 'fork-workspace', sourceWorkspaceId: archived.id }
    }])
    expect(text(archivesByOther)).not.toContain(archived.resumeKey)
    expect(text(archivesByOther)).not.toContain('Private client tab')
    const deleteByOther = await other.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'delete', savedWorkspaceId: archived.id }
    }) as CallToolResult
    expect(deleteByOther.isError).toBe(true)
    expect(text(deleteByOther)).toContain('not authorized for this MCP client')
  } finally {
    await owner.close()
    await other.close()
  }
})

test('caps new and restored workspaces so profiles cannot grow without bound', async ({ mcpPort, mcpToken }) => {
  const client = await connectClient('workspace-limit', mcpPort, mcpToken)
  try {
    const archivedWorkspaceId = await createWorkspace(client, 'Archived at the limit')
    await client.callTool({
      name: 'browser_new_tab',
      arguments: { workspaceId: archivedWorkspaceId, url: 'data:text/html,<title>Archived limit tab</title>' }
    })
    const archiveResult = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'save', workspaceId: archivedWorkspaceId }
    }) as CallToolResult
    expect(archiveResult.isError, text(archiveResult)).not.toBe(true)
    const archivedWorkspace = JSON.parse(text(archiveResult)) as { id: string }

    for (let index = 1; index <= 50; index += 1) {
      const result = await client.callTool({
        name: 'browser_workspaces',
        arguments: { action: 'create', name: `Bounded workspace ${index}` }
      }) as CallToolResult
      expect(result.isError, text(result)).not.toBe(true)
    }
    const overflow = await client.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'create', name: 'Workspace over the limit' }
    }) as CallToolResult
    expect(overflow.isError).toBe(true)
    expect(text(overflow)).toContain('up to 50 active workspaces')

    const restoredOverflow = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'open', savedWorkspaceId: archivedWorkspace.id }
    }) as CallToolResult
    expect(restoredOverflow.isError).toBe(true)
    expect(text(restoredOverflow)).toContain('up to 50 active workspaces')
    const savedAfterRejectedRestore = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'list' }
    }) as CallToolResult
    expect(JSON.parse(text(savedAfterRejectedRestore))).toContainEqual(expect.objectContaining({ id: archivedWorkspace.id }))
  } finally {
    await client.close()
  }
})

test('archives an agent workspace and reopens it with the same stable workspace id', async ({ mcpPort, mcpToken }) => {
  const client = await connectClient('saved-group-test', mcpPort, mcpToken)
  try {
    const workspaceId = (await createWorkspaceAccess(client, 'Deferred investigation', 'pink', 'Preserve this investigation for later')).id
    await client.callTool({
      name: 'browser_new_tab',
      arguments: { workspaceId, url: 'data:text/html,<title>Deferred tab</title><h1>Later</h1>' }
    })
    const savedResult = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'save', workspaceId }
    }) as CallToolResult
    expect(savedResult.isError, text(savedResult)).not.toBe(true)
    const saved = JSON.parse(text(savedResult)) as { id: string; name: string; description: string; color: string; tabs: Array<{ url: string }> }
    expect(saved.id).toMatch(UUID_V7_PATTERN)
    expect(saved).toMatchObject({ name: 'Deferred investigation', description: 'Preserve this investigation for later', color: 'pink' })
    expect(saved.tabs).toEqual([expect.objectContaining({ url: expect.stringContaining('<title>Deferred tab</title>') })])

    const activeGroups = await client.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(activeGroups))).not.toContainEqual(expect.objectContaining({ id: workspaceId }))
    const listedSaved = await client.callTool({ name: 'browser_saved_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(listedSaved))).toContainEqual(expect.objectContaining({ id: saved.id, name: 'Deferred investigation', description: 'Preserve this investigation for later' }))

    const openedResult = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'open', savedWorkspaceId: saved.id }
    }) as CallToolResult
    expect(openedResult.isError, text(openedResult)).not.toBe(true)
    const opened = JSON.parse(text(openedResult)) as { id: string; name: string; description: string; color: string; tabCount: number }
    expect(opened).toMatchObject({ name: 'Deferred investigation', description: 'Preserve this investigation for later', color: 'pink', tabCount: 1 })
    expect(opened.id).toMatch(UUID_V7_PATTERN)
    expect(opened.id).toBe(workspaceId)
    const emptySaved = await client.callTool({ name: 'browser_saved_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(emptySaved))).toEqual([])
  } finally {
    await client.close()
  }
})

test('requires the private resume key to recover an archived workspace after reconnecting', async ({ mcpPort, mcpToken }) => {
  const owner = await connectClient('archived-resume-owner', mcpPort, mcpToken)
  const created = await createWorkspaceAccess(owner, 'Archived private workspace', 'orange')
  const opened = await owner.callTool({
    name: 'browser_new_tab',
    arguments: {
      workspaceId: created.id,
      url: 'data:text/html,<title>Archived private tab</title><h1>Resume me</h1>'
    }
  }) as CallToolResult
  expect(opened.isError, text(opened)).not.toBe(true)
  const savedResult = await owner.callTool({
    name: 'browser_saved_workspaces',
    arguments: { action: 'save', workspaceId: created.id }
  }) as CallToolResult
  expect(savedResult.isError, text(savedResult)).not.toBe(true)
  const saved = JSON.parse(text(savedResult)) as { id: string; resumeKey: string }
  expect(saved.resumeKey).toBe(created.resumeKey)
  await owner.close()

  const resumedClient = await connectClient('archived-resume-after', mcpPort, mcpToken)
  try {
    const initialList = await resumedClient.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'list' }
    }) as CallToolResult
    expect(JSON.parse(text(initialList))).toEqual([{
      id: saved.id, name: 'Archived private workspace', description: '', color: 'orange',
      archived: true, agentAccess: true, forkOnly: true,
      forkWith: { action: 'create', storage: 'fork-workspace', sourceWorkspaceId: saved.id }
    }])
    expect(text(initialList)).not.toContain(saved.resumeKey)
    expect(text(initialList)).not.toContain('Archived private tab')

    const openBeforeResume = await resumedClient.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'open', savedWorkspaceId: saved.id }
    }) as CallToolResult
    expect(openBeforeResume.isError).toBe(true)
    expect(text(openBeforeResume)).toContain('not authorized for this MCP client')

    const resumed = await resumedClient.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'resume', savedWorkspaceId: saved.id, resumeKey: saved.resumeKey }
    }) as CallToolResult
    expect(resumed.isError, text(resumed)).not.toBe(true)
    expect(JSON.parse(text(resumed))).toMatchObject({ id: saved.id, resumeKey: saved.resumeKey })

    const reopenedResult = await resumedClient.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'open', savedWorkspaceId: saved.id }
    }) as CallToolResult
    expect(reopenedResult.isError, text(reopenedResult)).not.toBe(true)
    const reopened = JSON.parse(text(reopenedResult)) as { id: string; resumeKey: string; tabCount: number }
    expect(reopened).toMatchObject({ resumeKey: saved.resumeKey, tabCount: 1 })
    expect(reopened.id).toBe(created.id)

    const tabs = await resumedClient.callTool({
      name: 'browser_tabs',
      arguments: { workspaceId: reopened.id }
    }) as CallToolResult
    expect(tabs.isError, text(tabs)).not.toBe(true)
    expect(JSON.parse(text(tabs))).toContainEqual(expect.objectContaining({
      url: expect.stringContaining('<title>Archived private tab</title>')
    }))
  } finally {
    await resumedClient.close()
  }
})

test('keeps a failed archive restore under one active owner when rollback also fails', async ({
  appWindow,
  electronApp,
  mcpPort,
  mcpToken,
  profileDirectory
}) => {
  const client = await connectClient('saved-group-rollback-test', mcpPort, mcpToken)
  try {
    const workspaceId = await createWorkspace(client, 'Recoverable archive', 'orange')
    await client.callTool({
      name: 'browser_new_tab',
      arguments: { workspaceId, url: 'data:text/html,<title>Recoverable tab</title><h1>Keep me</h1>' }
    })
    const savedResult = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'save', workspaceId }
    }) as CallToolResult
    expect(savedResult.isError, text(savedResult)).not.toBe(true)
    const savedWorkspaceId = (JSON.parse(text(savedResult)) as { id: string }).id

    await electronApp.evaluate(({ webContents }) => {
      // An agent's restore leaves the restored tab out of the window, so both faults are on its page: wiring the page
      // up fails once after its tab is registered, which fails the restore, and closing it fails once, which fails the
      // rollback.
      type Method = (...args: unknown[]) => unknown
      const prototype = Object.getPrototypeOf(webContents.getAllWebContents()[0]) as { setWindowOpenHandler: Method; close: Method }
      const originalSetWindowOpenHandler = prototype.setWindowOpenHandler
      const originalClose = prototype.close
      const existing = new Set(webContents.getAllWebContents().map((contents) => contents.id))
      let restored: Electron.WebContents | null = null
      let closeFailed = false
      prototype.setWindowOpenHandler = function (this: Electron.WebContents, ...args: unknown[]): unknown {
        if (!restored && !existing.has(this.id)) {
          restored = this
          throw new Error('Injected archive restore wiring failure')
        }
        return originalSetWindowOpenHandler.apply(this, args)
      }
      prototype.close = function (this: Electron.WebContents, ...args: unknown[]): unknown {
        if (this === restored && !closeFailed) {
          closeFailed = true
          throw new Error('Injected archive rollback close failure')
        }
        return originalClose.apply(this, args)
      }
      ;(globalThis as typeof globalThis & {
        __hronautArchiveRestoreFault?: { prototype: { setWindowOpenHandler: Method; close: Method }; originalSetWindowOpenHandler: Method; originalClose: Method }
      }).__hronautArchiveRestoreFault = { prototype, originalSetWindowOpenHandler, originalClose }
    })

    const openedResult = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'open', savedWorkspaceId }
    }) as CallToolResult
    expect(openedResult.isError).toBe(true)
    expect(text(openedResult)).toContain('could not be restored or rolled back')

    await electronApp.evaluate(() => {
      const state = (globalThis as typeof globalThis & {
        __hronautArchiveRestoreFault?: {
          prototype: { setWindowOpenHandler: unknown; close: unknown }
          originalSetWindowOpenHandler: unknown
          originalClose: unknown
        }
      }).__hronautArchiveRestoreFault
      if (!state) return
      state.prototype.setWindowOpenHandler = state.originalSetWindowOpenHandler
      state.prototype.close = state.originalClose
      delete (globalThis as typeof globalThis & { __hronautArchiveRestoreFault?: unknown }).__hronautArchiveRestoreFault
    })

    await expect.poll(() => appWindow.evaluate(`window.hronaut.getState().then((state) => ({
      active: state.mcpTabGroups.filter((workspace) => workspace.name === 'Recoverable archive').length,
      archived: state.savedTabGroups.filter((workspace) => workspace.name === 'Recoverable archive').length
    }))`)).toEqual({ active: 1, archived: 0 })
    await expect.poll(async () => {
      const source = await readFile(join(profileDirectory, 'tabs.json'), 'utf8').catch(() => '')
      if (!source) return null
      const persisted = JSON.parse(source) as {
        mcpTabGroups: Array<{ name: string }>
        savedTabGroups?: Array<{ name: string }>
      }
      return {
        active: persisted.mcpTabGroups.filter((workspace) => workspace.name === 'Recoverable archive').length,
        archived: (persisted.savedTabGroups ?? []).filter((workspace) => workspace.name === 'Recoverable archive').length
      }
    }).toEqual({ active: 1, archived: 0 })

    const activeGroups = await client.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'list' }
    }) as CallToolResult
    expect(JSON.parse(text(activeGroups))).toContainEqual(expect.objectContaining({ id: workspaceId }))
    const savedGroups = await client.callTool({
      name: 'browser_saved_workspaces',
      arguments: { action: 'list' }
    }) as CallToolResult
    expect(JSON.parse(text(savedGroups))).toEqual([])
    const tabs = await client.callTool({
      name: 'browser_tabs',
      arguments: { workspaceId }
    }) as CallToolResult
    expect(tabs.isError, text(tabs)).not.toBe(true)
  } finally {
    await electronApp.evaluate(() => {
      const state = (globalThis as typeof globalThis & {
        __hronautArchiveRestoreFault?: {
          prototype: { setWindowOpenHandler: unknown; close: unknown }
          originalSetWindowOpenHandler: unknown
          originalClose: unknown
        }
      }).__hronautArchiveRestoreFault
      if (!state) return
      state.prototype.setWindowOpenHandler = state.originalSetWindowOpenHandler
      state.prototype.close = state.originalClose
      delete (globalThis as typeof globalThis & { __hronautArchiveRestoreFault?: unknown }).__hronautArchiveRestoreFault
    }).catch(() => undefined)
    await client.close()
  }
})

test('restores workspace identity and tabs after an application restart', async ({ profileDirectory, mcpPort }) => {
  let instance = await launchHronaut(profileDirectory, mcpPort)
  let client: Client | undefined
  try {
    const token = (await readFile(join(profileDirectory, 'mcp-token'), 'utf8')).trim()
    client = await connectClient('group-restart-before', mcpPort, token)
    const createdWorkspace = await createWorkspaceAccess(client, 'Persistent investigation', 'green')
    const workspaceId = createdWorkspace.id
    const opened = await client.callTool({
      name: 'browser_new_tab',
      arguments: { workspaceId, url: 'data:text/html,<title>Persistent grouped tab</title><h1>Still here</h1>' }
    }) as CallToolResult
    const tabId = (JSON.parse(text(opened)) as { activeTabId: string }).activeTabId
    // The page opens at its address in place of the workspace's blank tab. Playwright emulates focus in every page it
    // attaches to, and Chromium's renderer can crash (FocusController::FocusHasChanged) when that emulation ends as an
    // unfocused page swaps out its blank document for the first address it navigates to.
    const defaultGroupId = await instance.window.evaluate(`(async () => {
      const state = await window.hronaut.createWorkspace({ name: 'Persistent human workspace', storage: 'scratch' });
      const group = state.mcpTabGroups.find((workspace) => workspace.name === 'Persistent human workspace');
      await window.hronaut.newTab({ url: 'data:text/html,<title>Persistent human tab</title><h1>Mine</h1>', active: true, mcpGroupId: group.id });
      await window.hronaut.closeTab(state.activeTabId);
      return group.id;
    })()`) as string
    // Navigation completion and Chromium's title notification are separate IPC
    // events. Establish the state this restart test intends to persist first.
    await expect.poll(() => instance.window.evaluate(`window.hronaut.getState().then(state => state.tabs.find(tab => tab.mcpGroupId === ${JSON.stringify(defaultGroupId)})?.title)`)).toBe('Persistent human tab')
    await instance.window.evaluate(`window.hronaut.selectTab(${JSON.stringify(tabId)})`)
    const groupControl = instance.window.locator('.tab-group-label', { hasText: 'Persistent investigation' })
    await expect(groupControl).toHaveAttribute('aria-expanded', 'true')
    await expect(groupControl).toHaveAccessibleName('Collapse workspace Persistent investigation, 1 tab')
    await groupControl.click()
    await expect(groupControl).toHaveAttribute('aria-expanded', 'false')
    await expect(instance.window.getByRole('tab', { name: /^Persistent grouped tab/ })).toBeHidden()
    expect(await instance.window.evaluate('JSON.parse(localStorage.getItem("hronaut:collapsed-tab-groups"))')).toEqual([workspaceId])
    await client.close()
    await closeHronaut(instance.app)

    instance = await launchHronaut(profileDirectory, mcpPort)
    client = await connectClient('group-restart-after', mcpPort, token)
    const restoredGroupControl = instance.window.locator('.tab-group-label', { hasText: 'Persistent investigation' })
    await expect.poll(() => instance.window.evaluate(`window.hronaut.getState().then((state) => ({
      defaultGroup: state.mcpTabGroups.find((group) => group.id === ${JSON.stringify(defaultGroupId)}),
      humanGroupId: state.tabs.find((tab) => tab.title === 'Persistent human tab')?.mcpGroupId
    }))`)).toMatchObject({
      defaultGroup: { id: defaultGroupId, name: 'Persistent human workspace' },
      humanGroupId: defaultGroupId
    })
    await expect(restoredGroupControl).toHaveAttribute('aria-expanded', 'true')
    await expect(restoredGroupControl).toHaveAccessibleName('Collapse workspace Persistent investigation, 1 tab')
    await expect(instance.window.getByRole('tab', { name: /^Persistent grouped tab/ })).toBeVisible()
    expect(await instance.window.evaluate('JSON.parse(localStorage.getItem("hronaut:collapsed-tab-groups"))')).toEqual([])
    const humanTabId = await instance.window.evaluate(`window.hronaut.getState().then((state) => state.tabs.find((tab) => tab.title === 'Persistent human tab')?.id)`) as string
    await instance.window.evaluate(`window.hronaut.selectTab('${humanTabId}')`)
    await expect.poll(() => instance.window.evaluate(`window.hronaut.getState().then((state) => state.activeTabId)`)).toBe(humanTabId)
    await instance.window.evaluate(`window.hronaut.selectTab('${tabId}')`)
    await expect(restoredGroupControl).toHaveAttribute('aria-expanded', 'true')
    await expect(instance.window.getByRole('tab', { name: /^Persistent grouped tab/ })).toBeVisible()
    await restoredGroupControl.press('Space')
    await expect(restoredGroupControl).toHaveAttribute('aria-expanded', 'false')
    const { results } = await openTabsView(instance.window, instance.app)
    await results.locator('.tab-card-open', { hasText: 'Persistent grouped tab' }).click()
    await expect(restoredGroupControl).toHaveAttribute('aria-expanded', 'true')
    await expect(instance.window.getByRole('tab', { name: /^Persistent grouped tab/ })).toBeVisible()
    const listed = await client.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(listed))).toEqual([])
    const statusBeforeResume = await client.callTool({ name: 'browser_status', arguments: { workspaceId } }) as CallToolResult
    expect(statusBeforeResume.isError).toBe(true)
    expect(text(statusBeforeResume)).toContain('not authorized for this MCP client')
    const wrongResume = await client.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'resume', workspaceId, resumeKey: `hrw1_${'A'.repeat(43)}` }
    }) as CallToolResult
    expect(wrongResume.isError).toBe(true)
    expect(text(wrongResume)).toContain('not authorized for this MCP client')
    const resumed = await client.callTool({
      name: 'browser_workspaces',
      arguments: { action: 'resume', workspaceId, resumeKey: createdWorkspace.resumeKey }
    }) as CallToolResult
    expect(resumed.isError, text(resumed)).not.toBe(true)
    expect(JSON.parse(text(resumed))).toMatchObject({
      id: workspaceId,
      resumeKey: createdWorkspace.resumeKey
    })
    const listedAfterResume = await client.callTool({ name: 'browser_workspaces', arguments: { action: 'list' } }) as CallToolResult
    expect(JSON.parse(text(listedAfterResume))).toContainEqual(expect.objectContaining({
      id: workspaceId,
      name: 'Persistent investigation',
      color: 'green',
      tabCount: 1,
      activeTabId: tabId
    }))
    const status = await client.callTool({ name: 'browser_status', arguments: { workspaceId } }) as CallToolResult
    expect(JSON.parse(text(status))).toMatchObject({
      activeTabId: tabId,
      tabs: [expect.objectContaining({ id: tabId, workspaceId })]
    })
  } finally {
    try {
      await client?.close()
    } finally {
      await closeHronaut(instance.app)
    }
  }
})

test('preserves legacy tab state and storage for recovery instead of creating a fresh workspace', async ({ profileDirectory, mcpPort }) => {
  await writeFile(join(profileDirectory, 'tabs.json'), `${JSON.stringify({
    activeTabId: 'legacy-human-tab',
    splitView: {
      firstTabId: 'legacy-human-tab',
      secondTabId: 'legacy-agent-tab',
      orientation: 'vertical',
      ratio: 0.5
    },
    mcpTabGroups: [
      {
        id: '8a513dbb-7f70-451e-8e27-f6c1d92168aa',
        name: 'Legacy agent workspace',
        color: 'cyan',
        createdAt: '2026-08-14T09:00:00.000Z',
        lastUsedAt: '2026-08-14T09:01:00.000Z'
      }
    ],
    tabs: [
      {
        id: 'legacy-human-tab',
        title: 'Legacy human tab',
        url: 'data:text/html,<title>Legacy human tab</title><h1>Legacy</h1>'
      },
      {
        id: 'legacy-agent-tab',
        title: 'Legacy agent tab',
        url: 'data:text/html,<title>Legacy agent tab</title><h1>Agent</h1>',
        mcpGroupId: '8a513dbb-7f70-451e-8e27-f6c1d92168aa'
      }
    ]
  }, null, 2)}\n`, 'utf8')

  const metadata = join(profileDirectory, 'tabs.json')
  const original = await readFile(metadata, 'utf8')
  const markers = ['hronaut', 'hronaut-workspace-8a513dbb-7f70-451e-8e27-f6c1d92168aa'].map(name => join(profileDirectory, 'Partitions', name, 'marker'))
  for (const marker of markers) {
    await mkdir(join(marker, '..'), { recursive: true })
    await writeFile(marker, 'synthetic-legacy-storage')
  }
  const app = await launchRejected(profileDirectory, mcpPort)
  try {
    await expect.poll(() => app.evaluate(() => Boolean((globalThis as Scope).metadataFixture.notice))).toBe(true)
    const notice = await app.evaluate(() => (globalThis as Scope).metadataFixture.notice!)
    expect(notice.buttons).toEqual(['Quit'])
    expect(notice.message).toContain('Startup stopped')
    expect(notice.detail).toContain('tabs.json')
    expect(JSON.stringify(notice)).not.toContain('Legacy agent workspace')
    expect(JSON.stringify(notice)).not.toContain('data:text/html')
    expect(await hronautWindowCount(app)).toBe(0)
    await expect(fetch(`http://127.0.0.1:${mcpPort}/mcp`)).rejects.toThrow()
    expect(await readFile(metadata, 'utf8')).toBe(original)
    for (const marker of markers) expect(await readFile(marker, 'utf8')).toBe('synthetic-legacy-storage')
    await quitNotice(app)
    expect(await readFile(metadata, 'utf8')).toBe(original)
    for (const marker of markers) expect(await readFile(marker, 'utf8')).toBe('synthetic-legacy-storage')
  } finally { await app.close().catch(() => undefined) }
})

test('closes an unregistered tab when its initial native layout fails and permits a retry', async ({ appWindow, electronApp }) => {
  await expect.poll(() => appWindow.evaluate('window.hronaut.getState().then(state => state.tabs.every(tab => !tab.loading))')).toBe(true)
  const before = await appWindow.evaluate('window.hronaut.getState()') as BrowserState
  const contentsBefore = await electronApp.evaluate(({ webContents }) => webContents.getAllWebContents().map(contents => contents.id).sort((a, b) => a - b))
  await electronApp.evaluate(({ WebContentsView, webContents }) => {
    const existingIds = new Set(webContents.getAllWebContents().map(contents => contents.id))
    const original = WebContentsView.prototype.setBounds
    ;(globalThis as typeof globalThis & { __initialBoundsRestore?: () => void }).__initialBoundsRestore = () => {
      WebContentsView.prototype.setBounds = original
    }
    WebContentsView.prototype.setBounds = function (bounds): void {
      if (!existingIds.has(this.webContents.id)) throw new Error('Injected initial native layout failure')
      return original.call(this, bounds)
    }
  })
  try {
    await expect(appWindow.evaluate('window.hronaut.newTab({url:"about:blank",active:false})')).rejects.toThrow('Injected initial native layout failure')
    // Every reading of the state has a revision of its own.
    const comparable = ({ revision: _revision, ...state }: BrowserState): Omit<BrowserState, 'revision'> => ({
      ...state,
      tabs: state.tabs.map(tab => {
        const snapshot = { ...tab }
        // CDP issues can arrive after loading settles, independently of the
        // attempted allocation. Preserve every other state/lifecycle assertion.
        delete snapshot.inspectorIssueCount
        return snapshot
      })
    })
    const after = await appWindow.evaluate('window.hronaut.getState()') as BrowserState
    expect(comparable(after)).toEqual(comparable(before))
    await expect.poll(() => electronApp.evaluate(({ webContents }) => webContents.getAllWebContents().map(contents => contents.id).sort((a, b) => a - b))).toEqual(contentsBefore)
  } finally {
    await electronApp.evaluate(() => {
      const state = globalThis as typeof globalThis & { __initialBoundsRestore?: () => void }
      state.__initialBoundsRestore?.()
      delete state.__initialBoundsRestore
    })
  }
  const retried = await appWindow.evaluate('window.hronaut.newTab({url:"about:blank",active:false})') as BrowserState
  expect(retried.tabs).toHaveLength(before.tabs.length + 1)
  expect(retried.activeTabId).toBe(before.activeTabId)
})
