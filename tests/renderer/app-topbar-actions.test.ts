import { nextTick, ref } from 'vue'
import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import AppTopbarActions from '../../src/renderer/src/components/AppTopbarActions.vue'
import { useMcpStatusController } from '../../src/renderer/src/features/mcp/useMcpStatusController.js'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type {
  AppUpdateState,
  HronautMcpApi,
  BrowserDownloadState,
  McpControlState
} from '../../src/shared/types.js'

function download(index: number, state: BrowserDownloadState['state'] = 'completed'): BrowserDownloadState {
  return {
    id: `download-${index}`,
    url: `https://download.test/${index}`,
    filename: `${index}.bin`,
    state,
    receivedBytes: state === 'progressing' ? 50 : 100,
    totalBytes: 100,
    startedAt: '2026-08-23T00:00:00.000Z'
  }
}

function renderActions(overrides: Record<string, unknown> = {}) {
  const api: HronautMcpApi = {
    getState: vi.fn(async (): Promise<McpControlState> => ({ status: 'ready', paused: false })),
    setPaused: vi.fn(async (paused: boolean): Promise<McpControlState> => ({ status: paused ? 'paused' : 'ready', paused })),
    moveToSuggestedPort: vi.fn(async (port: number) => ({ result: { outcome: 'moved' as const, port }, state: { status: 'ready' as const, paused: false } })),
    onChanged: vi.fn(() => () => undefined)
  }
  const mcpStatusController = useMcpStatusController({
    api,
    endpoint: ref('http://127.0.0.1:47812/mcp'),
    copyText: vi.fn(async () => true),
    onPauseError: vi.fn()
  })
  mcpStatusController.accept({ status: 'ready', paused: false })
  const updateState: AppUpdateState = { status: 'available', currentVersion: '1.7.3', availableVersion: '1.7.4' }
  const downloads = Array.from({ length: 101 }, (_, index) => download(index))
  const rendered = render(AppTopbarActions, {
    global: { plugins: [createHronautI18n('en-US')] },
    props: {
      commandPaletteOpen: false,
      downloadsOpen: false,
      historyOpen: false,
      settingsOpen: false,
      downloads,
      activeDownloads: [download(200, 'progressing')],
      downloadButtonLabel: '1 download in progress',
      hasWebsiteTabs: true,
      allTabsMuted: false,
      allInteractionLocked: false,
      allInteractionLockLabel: 'Lock all tabs',
      followAgentActivity: false,
      showUpdateStatus: true,
      updateState,
      mcpStatusController,
      ...overrides
    }
  })
  return { ...rendered, mcpStatusController }
}

describe('AppTopbarActions', () => {
  it('renders bounded download status and emits every shell action', async () => {
    const rendered = renderActions()
    const user = userEvent.setup()

    const downloads = screen.getByRole('button', { name: '1 download in progress' })
    expect(downloads).toHaveClass('active')
    expect(downloads).toHaveAttribute('data-tooltip', '1 download in progress')
    expect(screen.getByRole('button', { name: 'Open command palette' })).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+P Meta+Shift+P')
    expect(screen.getByText('99')).toBeVisible()
    // Search tabs opens Home's Tabs view, a tab rather than a panel, so the button shows no open state.
    const searchTabs = screen.getByRole('button', { name: 'Search tabs' })
    expect(searchTabs).toHaveAttribute('data-tooltip', 'Search tabs (Ctrl/Cmd+Shift+A)')
    expect(searchTabs).not.toHaveAttribute('aria-expanded')
    expect(searchTabs).not.toHaveAttribute('aria-pressed')

    await user.click(screen.getByRole('button', { name: 'Open command palette' }))
    await user.click(screen.getByRole('button', { name: 'Search tabs' }))
    await user.click(downloads)
    await user.click(screen.getByRole('button', { name: 'Browsing history' }))
    await user.click(screen.getByRole('button', { name: 'Mute all tabs' }))
    await user.click(screen.getByRole('button', { name: 'Lock all tabs' }))
    await user.click(screen.getByRole('button', { name: 'Follow agent activity without taking keyboard or mouse focus' }))
    await user.click(screen.getByRole('button', { name: /^Open software updates:/ }))
    await user.click(screen.getByRole('button', { name: 'Settings' }))

    expect(rendered.emitted()).toMatchObject({
      toggleCommandPalette: [[]],
      openHomeTabs: [[]],
      toggleDownloads: [[]],
      toggleHistory: [[]],
      toggleAllTabsMuted: [[]],
      toggleAllInteraction: [[]],
      toggleFollowAgentActivity: [[]],
      openUpdateSettings: [[]],
      toggleSettings: [[]]
    })
    rendered.mcpStatusController.dispose()
  })

  it.each(['Search tabs', 'Open command palette'])('keeps a held Enter from pressing %s again', (name) => {
    const rendered = renderActions()
    const button = screen.getByRole('button', { name })
    const press = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    button.dispatchEvent(press)
    button.dispatchEvent(repeat)

    // The palette gives the focus back to its button when it closes, and the held key's repeats pressed it, opening it
    // again. A held Enter on Search tabs would likewise ask for Home's Tabs view over and over.
    expect(press.defaultPrevented).toBe(false)
    expect(repeat.defaultPrevented).toBe(true)
    rendered.mcpStatusController.dispose()
  })

  it('shows the license reminder in red text only when asked, and opens License settings from it', async () => {
    const rendered = renderActions()
    expect(screen.queryByRole('button', { name: 'License needed' })).not.toBeInTheDocument()
    await rendered.rerender({ licenseReminderShown: true })
    const reminder = screen.getByRole('button', { name: 'License needed' })
    expect(reminder).toHaveClass('license-reminder-pill')
    expect(reminder).toHaveAttribute('aria-description', 'Agent automation is locked. Open License settings')
    await userEvent.setup().click(reminder)
    expect(rendered.emitted().openLicenseSettings).toEqual([[]])
    rendered.mcpStatusController.dispose()
  })

  it('counts the trial down calmly and opens License settings from it', async () => {
    const rendered = renderActions()
    await rendered.rerender({ trialLeft: { days: 8, endsAt: '2026-10-21T12:00:00.000Z' } })
    const pill = screen.getByRole('button', { name: 'Trial: 8 days left' })
    expect(pill).toHaveClass('trial')
    expect(pill.getAttribute('aria-description')).toMatch(/^Your 10-day trial ends Oct 21, 2026, .+\. Open License settings$/)
    await userEvent.setup().click(pill)
    expect(rendered.emitted().openLicenseSettings).toEqual([[]])
    await rendered.rerender({ trialLeft: { days: 1, endsAt: '2026-10-21T12:00:00.000Z' } })
    expect(screen.getByRole('button', { name: 'Trial: 1 day left' })).toBeInTheDocument()
    // Access that has ended has its own reminder.
    await rendered.rerender({ licenseReminderShown: true })
    expect(screen.queryByRole('button', { name: /^Trial/ })).toBeNull()
  })

  it('gives the focus to the license reminder when Not now took it with the card', async () => {
    const rendered = renderActions()
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    // Not now closed the card with the focus on it, which leaves it on the page's body.
    expect(document.activeElement).toBe(document.body)
    await rendered.rerender({ licenseReminderShown: true })
    await nextTick()
    const reminder = screen.getByRole('button', { name: 'License needed' })
    expect(reminder).toHaveFocus()
    // The Enter still held from Not now repeats on the reminder, which ignores it.
    const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    reminder.dispatchEvent(repeat)
    expect(repeat.defaultPrevented).toBe(true)
    vi.restoreAllMocks()
    rendered.mcpStatusController.dispose()
  })

  it('leaves the focus where it is when the license reminder appears', async () => {
    const rendered = renderActions()
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const gear = screen.getByRole('button', { name: 'Settings' })
    gear.focus()
    await rendered.rerender({ licenseReminderShown: true })
    await nextTick()
    expect(gear).toHaveFocus()
    vi.restoreAllMocks()
    rendered.mcpStatusController.dispose()
  })

  it('keeps the Settings gear available as a pressed toggle while open', async () => {
    const rendered = renderActions({ settingsOpen: true })
    const gear = screen.getByRole('button', { name: 'Settings' })
    expect(gear).toHaveAttribute('aria-pressed', 'true')
    expect(gear).toHaveAttribute('aria-controls', 'settings-page')
    expect(gear).toHaveClass('active')
    await userEvent.setup().click(gear)
    expect(rendered.emitted().toggleSettings).toEqual([[]])
    await rendered.rerender({ settingsOpen: false })
    expect(gear).toHaveAttribute('aria-pressed', 'false')
    expect(gear).not.toHaveAttribute('aria-controls')
    rendered.mcpStatusController.dispose()
  })

  it('reflects browser mute mode and keeps it available without website tabs', async () => {
    const rendered = renderActions({ allTabsMuted: true })
    const audio = screen.getByRole('button', { name: 'Unmute all tabs' })
    expect(audio).toHaveAttribute('aria-pressed', 'true')

    await rendered.rerender({ hasWebsiteTabs: false })
    expect(screen.getByRole('button', { name: 'Unmute all tabs' })).toBeEnabled()
    rendered.mcpStatusController.dispose()
  })

  it('exposes follow activity as an independent pressed toggle', async () => {
    const rendered = renderActions({ followAgentActivity: true })

    const follow = screen.getByRole('button', { name: 'Stop following agent activity' })
    expect(follow).toHaveAttribute('aria-pressed', 'true')
    expect(follow).toHaveClass('active')
    expect(follow).toHaveTextContent(/^$/)
    expect(follow).toHaveAttribute('data-tooltip', 'Stop following agent activity')
    expect(screen.getByRole('button', { name: 'Lock all tabs' })).toHaveAttribute('aria-pressed', 'false')
    rendered.mcpStatusController.dispose()
  })

  it('preserves the current chrome focus when the lock activates and reflects completed downloads', async () => {
    const rendered = renderActions({
      downloads: [download(1)],
      activeDownloads: [],
      downloadButtonLabel: 'Download complete'
    })
    const completed = screen.getByRole('button', { name: 'Download complete' })
    expect(completed).toHaveClass('complete')
    completed.focus()
    expect(completed).toHaveFocus()

    await rendered.rerender({
      allInteractionLocked: true,
      allInteractionLockLabel: 'Unlock all tabs'
    })

    const lock = screen.getByRole('button', { name: 'Unlock all tabs' })
    await nextTick()
    expect(completed).toHaveFocus()
    expect(lock).toHaveAttribute('aria-pressed', 'true')
    rendered.mcpStatusController.dispose()
  })

  it('does not show the latest download as complete once its file was moved or deleted', () => {
    const rendered = renderActions({ downloads: [{ ...download(1), fileRemoved: true }], activeDownloads: [], downloadButtonLabel: 'Downloads' })
    expect(screen.getByRole('button', { name: 'Downloads' })).not.toHaveClass('complete')
    rendered.mcpStatusController.dispose()
  })
})

// A lock change waiting on a busy page kept the button disabled, so Lock and Unlock seemed to do nothing; a click while
// one waits now queues the next change.
it('queues a lock change asked for while one waits', async () => {
  const view = renderActions({ interactionPending: true })
  const button = view.container.querySelector('.all-lock-button') as HTMLButtonElement
  expect(button).toBeEnabled()
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(button.getAttribute('aria-label')).toContain('Waiting…')
  expect(button.querySelector('.state-spinner')).not.toBeNull()
  button.click()
  expect(view.emitted().toggleAllInteraction).toHaveLength(1)
  await view.rerender({ interactionPending: false })
  expect(button.querySelector('.state-spinner')).toBeNull()
})

it.each([
  ['audioPending', '.all-tabs-audio-button']
])('shows waiting feedback for global %s', async (pending, selector) => {
  const view = renderActions({ [pending]: true })
  const button = view.container.querySelector(selector) as HTMLButtonElement
  expect(button).toBeDisabled()
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(button.getAttribute('aria-label')).toContain('Waiting…')
  expect(button.querySelector('.state-spinner')).not.toBeNull()
  await view.rerender({ [pending]: false })
  expect(button).toBeEnabled()
  expect(button.querySelector('.state-spinner')).toBeNull()
})
