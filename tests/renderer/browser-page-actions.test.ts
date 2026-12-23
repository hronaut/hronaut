import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { nextTick, shallowRef } from 'vue'
import BrowserPageActions from '../../src/renderer/src/components/BrowserPageActions.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserState, BrowserTabState } from '../../src/shared/types.js'

function tab(overrides: Partial<BrowserTabState> = {}): BrowserTabState {
  return {
    id: 'tab-1',
    title: 'Example',
    url: 'https://example.test/',
    loading: false,
    navigationGeneration: 0,
    canGoBack: false,
    canGoForward: false,
    active: true,
    pinned: false,
    sleeping: false,
    humanInteractionLocked: false,
    preserveDiagnosticLogs: false,
    zoomPercent: 100,
    audible: false,
    muted: false,
    devToolsOpen: false,
    ...overrides
  }
}

function state(activeTab = tab()): BrowserState {
  return {
    revision: 1,
    tabs: [activeTab],
    closedTabs: [],
    activeTabId: activeTab.id,
    allHumanInteractionLocked: false,
    mcpUrl: 'http://127.0.0.1:47812/mcp',
    profilePath: '/tmp/profile',
    mcpTabGroups: [],
    savedTabGroups: []
  }
}

function renderActions(
  areaCaptureState: 'idle' | 'picking' | 'capturing' | 'copied' | 'error' = 'idle',
  activeTab = tab()
) {
  const current = shallowRef(state(activeTab))
  const view = render(BrowserPageActions, {
    global: { plugins: [createHronautI18n('en-US')] },
    props: {
      readState: () => current.value,
      activeTab,
      browser: {
        openSplitView: vi.fn(),
        updateSplitView: vi.fn(),
        closeSplitView: vi.fn()
      },
      acceptState: vi.fn(),
      closeOtherMenus: vi.fn(),
      effectiveHumanInteractionLocked: false,
      tabHumanInteractionLocked: false,
      tabInteractionLockLabel: 'Lock page input in this tab',
      areaCaptureState,
      areaCaptureLabel: 'Capture page area',
      elementPickerState: 'idle',
      elementPickerTitle: 'Pick a page element',
      elementPickerLabel: 'Pick element for agent context',
      pageToolsOpen: false,
      splitMenuOpen: false
    }
  })
  return Object.assign(view, { setState: async (next: BrowserState) => { current.value = next; await nextTick() } })
}

describe('BrowserPageActions', () => {
  it('presents independent tab controls with consistent action labels', async () => {
    const view = renderActions()
    const group = screen.getByRole('group', { name: 'Tab controls' })
    const buttons = [...group.querySelectorAll('button')]
    expect(buttons).toHaveLength(4)
    // Icon toggles: no visible words, so the tab pause cannot be confused with
    // the rail's pause-all, and every toggle keeps a name, tooltip and state.
    for (const button of buttons) {
      expect(button).toHaveTextContent(/^$/)
      expect(button.getAttribute('data-tooltip')).toBeTruthy()
      expect(button).toHaveAttribute('aria-pressed')
    }
    expect(screen.getByRole('button', { name: 'Pause agents for this tab' })).toHaveAttribute('data-tooltip', 'Pause agents for this tab')
    expect(screen.getByRole('button', { name: 'Lock page input in this tab' })).toHaveAttribute('aria-pressed', 'false')
    const freeze = screen.getByRole('button', { name: 'Freeze this live page for deterministic review' })
    const pause = screen.getByRole('button', { name: 'Pause agents for this tab' })
    // Freeze and pause previously shared the same pause-circle icon in icon-only layouts.
    expect(freeze.querySelector('svg')!.innerHTML).not.toBe(pause.querySelector('svg')!.innerHTML)
    await view.rerender({
      activeTab: tab({ agentPaused: true, muted: true, pageLifecycleState: 'frozen' }),
      tabHumanInteractionLocked: true,
      effectiveHumanInteractionLocked: true,
      tabInteractionLockLabel: 'Unlock page input in this tab'
    })
    expect(screen.getByRole('button', { name: 'Resume agents for this tab' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Unlock page input in this tab' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Unmute Tab' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Resume this frozen page' })).toHaveClass('frozen')
  })

  it('mutes a silent tab and reflects the authoritative state when switching tabs', async () => {
    const activeTab = tab()
    const view = renderActions('idle', activeTab)
    const mute = screen.getByRole('button', { name: 'Mute Tab' })
    expect(mute).toHaveAttribute('data-tooltip', 'Mute Example')
    expect(mute).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(mute)
    expect(view.emitted().toggleTabMuted).toEqual([[activeTab]])
    await view.rerender({ activeTab: tab({ id: 'tab-2', title: 'Music', muted: true }) })
    const unmute = screen.getByRole('button', { name: 'Unmute Tab' })
    expect(unmute).toHaveAttribute('data-tooltip', 'Unmute Music')
    expect(unmute).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(unmute)
    expect(view.emitted().toggleTabMuted?.[1]).toEqual([expect.objectContaining({ id: 'tab-2', muted: true })])
  })

  it('delegates the website toolbar actions with accessible controls', async () => {
    const view = renderActions()
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Lock page input in this tab' }))
    await user.click(screen.getByRole('button', { name: 'Capture page area' }))
    await user.click(screen.getByRole('button', { name: 'Pick element for agent context' }))
    await user.click(screen.getByRole('button', { name: 'Page tools' }))

    expect(view.emitted().toggleTabInteraction).toHaveLength(1)
    expect(view.emitted().toggleAreaCapture).toHaveLength(1)
    expect(view.emitted().toggleElementPicker).toHaveLength(1)
    expect(view.emitted().togglePageTools).toHaveLength(1)
  })

  it('keeps agent pause separate from Live/Frozen and disables protected overrides', async () => {
    const activeTab = tab({ agentPaused: true, pageLifecycleState: 'active' })
    const view = renderActions('idle', activeTab)
    await userEvent.click(screen.getByRole('button', { name: 'Resume agents for this tab' }))
    expect(view.emitted().toggleTabAgentPaused).toEqual([[activeTab]])
    expect(view.emitted().togglePageLifecycle).toBeUndefined()
    expect(screen.getByRole('button', { name: 'Freeze this live page for deterministic review' })).toBeEnabled()
    await view.setState({ ...state(activeTab), agentControlLocked: true })
    expect(screen.getByRole('button', { name: 'Resume agents for this tab' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Freeze this live page for deterministic review' })).toBeEnabled()
  })

  it('exposes the authoritative page lifecycle without silently retrying an unknown hold', async () => {
    const activeTab = tab({ pageLifecycleState: 'active' })
    const view = renderActions('idle', activeTab)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Freeze this live page for deterministic review' }))
    expect(view.emitted().togglePageLifecycle).toEqual([[activeTab]])

    await view.rerender({ activeTab: tab({ pageLifecycleState: 'frozen' }) })
    const resume = screen.getByRole('button', { name: 'Resume this frozen page' })
    expect(resume).toHaveAttribute('aria-pressed', 'true')

    await view.rerender({ activeTab: tab({ pageLifecycleState: 'unknown' }) })
    expect(screen.getByRole('button', { name: /Page hold outcome is unknown/ })).toBeDisabled()
  })

  it('blocks native picker work while a page screenshot is capturing', () => {
    renderActions('capturing')

    expect(screen.getByRole('button', { name: 'Capture page area' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pick element for agent context' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Page tools' })).toBeEnabled()
  })

  it('disables page-specific controls for an internal application tab', () => {
    renderActions('idle', tab({ url: 'hronaut://home/' }))

    expect(screen.getByRole('button', { name: 'Lock page input in this tab' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Freeze this live page for deterministic review' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Capture page area' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pick element for agent context' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Page tools' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Mute Tab' })).toBeDisabled()
  })
})

it('queues a tab lock change asked for while one waits', async () => {
  const view = renderActions()
  await view.rerender({ interactionPending: true })
  const button = view.container.querySelector('.tab-interaction-lock-button') as HTMLButtonElement
  expect(button).toBeEnabled()
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(button.getAttribute('aria-label')).toContain('Waiting…')
  button.click()
  expect(view.emitted().toggleTabInteraction).toHaveLength(1)
  await view.rerender({ interactionPending: false })
  expect(button.querySelector('.state-spinner')).toBeNull()
})

it.each([
  ['audioPending', '.tab-mute-button', 'toggleTabMuted'],
  ['agentPending', '.tab-agent-control-button', 'toggleTabAgentPaused'],
  ['lifecyclePending', '.page-lifecycle-button', 'togglePageLifecycle']
])('shows waiting feedback for %s until the request settles', async (pending, selector, event) => {
  const view = renderActions()
  await view.rerender({ [pending]: true })
  const button = view.container.querySelector(selector) as HTMLButtonElement
  expect(button).toBeDisabled()
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(button.getAttribute('aria-label')).toContain('Waiting…')
  expect(button.querySelector('.state-spinner')).not.toBeNull()
  button.click()
  expect(view.emitted()[event]).toBeUndefined()
  await view.rerender({ [pending]: false })
  expect(button).toBeEnabled()
  expect(button).toHaveAttribute('aria-busy', 'false')
  expect(button.querySelector('.state-spinner')).toBeNull()
})
