import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { computed, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ElementCommentsPanel from '../../src/renderer/src/features/element-comments/ElementCommentsPanel.vue'
import { useElementComments } from '../../src/renderer/src/features/element-comments/useElementComments.js'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserElementComment, BrowserElementComments, BrowserTabState } from '../../src/shared/types.js'

const element = { selector: '#pay', tag: 'button', role: 'button', name: 'Pay now' }
const comment = (overrides: Partial<Pick<BrowserElementComment, 'id' | 'messages' | 'resolved'>> = {}): BrowserElementComment => ({
  id: 'c1', number: 1, url: 'https://shop.example/', element, resolved: false, messages: [{ from: 'person', text: 'Make it green', at: 1 }], ...overrides
})
const tab = (elementComments?: BrowserElementComments, id = 'tab-1') =>
  ({ id, url: 'https://shop.example/', mcpGroupId: 'ws', ...(elementComments ? { elementComments } : {}) }) as BrowserTabState

function renderPanel(elementComments?: BrowserElementComments, separate = false) {
  const activeTab = ref<BrowserTabState | undefined>(tab(elementComments))
  const browser = {
    commentOnRequest: vi.fn(async () => undefined), showCommentMarks: vi.fn(async () => undefined), dropCommentTarget: vi.fn(async () => undefined), addElementComment: vi.fn(async () => undefined),
    replyToElementComment: vi.fn(async () => undefined), removeElementComment: vi.fn(async () => undefined)
  }
  const togglePicker = vi.fn(async () => undefined)
  const reportFailure = vi.fn()
  const onAgentAnswered = vi.fn()
  const onStylesChanged = vi.fn()
  const otherTabs = ref<BrowserTabState[]>([])
  const tabs = computed(() => [...(activeTab.value ? [activeTab.value] : []), ...otherTabs.value])
  const controller = useElementComments({
    activeTab, tabs, browser, onAgentAnswered, onStylesChanged, stylesDraft: () => 'Put this in the code.', picking: ref(false), togglePicker, closeTransientPanels: vi.fn(),
    keepsSeparatePanelOpen: () => separate, reportFailure
  })
  controller.toggle()
  render(ElementCommentsPanel, { global: { plugins: [createHronautI18n('en-US')] }, props: { dock: 'right', controller, activeTab: activeTab.value } })
  return { activeTab, otherTabs, browser, controller, togglePicker, reportFailure, onAgentAnswered, onStylesChanged, user: userEvent.setup() }
}

describe('comments for the agent panel', () => {
  it('starts picking an element from its empty state', async () => {
    const { user, togglePicker } = renderPanel()
    expect(screen.getByText('Point at what you mean')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Pick an element' }))
    expect(togglePicker).toHaveBeenCalledOnce()
  })

  it('focuses the comment on a picked element and sends it, keeping the text when that fails', async () => {
    const { user, browser, reportFailure } = renderPanel({ target: { element }, comments: [] })
    await nextTick()
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your comment' })
    await vi.waitFor(() => expect(document.activeElement).toBe(field))
    browser.addElementComment.mockRejectedValueOnce(new Error('gone'))
    await user.type(field, 'Make it green')
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(reportFailure).toHaveBeenCalledOnce()
    expect(field.value).toBe('Make it green')
    await user.click(screen.getByRole('button', { name: 'Send to the agent' }))
    expect(browser.addElementComment).toHaveBeenLastCalledWith({ tabId: 'tab-1', text: 'Make it green' })
    expect(field.value).toBe('')
  })

  it('shows the thread with its status, answers it and deletes it', async () => {
    const { user, browser } = renderPanel({ comments: [comment({ messages: [
      { from: 'person', text: 'Make it green', at: 1 }, { from: 'agent', text: '<b>Which</b> green?', at: 2 }
    ] })] })
    expect(screen.getByText('Agent answered')).toBeTruthy()
    expect(screen.getByText('<b>Which</b> green?', { exact: false })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Reply' }))
    await user.type(screen.getByRole('textbox', { name: 'Your reply' }), 'Dark')
    await user.click(screen.getByRole('button', { name: 'Send reply' }))
    expect(browser.replyToElementComment).toHaveBeenCalledWith({ tabId: 'tab-1', id: 'c1', text: 'Dark' })
    await user.click(screen.getByRole('button', { name: 'Delete comment' }))
    expect(browser.removeElementComment).toHaveBeenCalledWith({ tabId: 'tab-1', id: 'c1' })
  })

  it('stays open while its tab navigates and closes for another tab, unless it has its own window', async () => {
    const docked = renderPanel({ comments: [comment()] })
    docked.activeTab.value = { ...tab({ comments: [comment()] }), url: 'https://shop.example/next', navigationGeneration: 2 }
    await nextTick()
    expect(docked.controller.panelOpen.value).toBe(true)
    docked.activeTab.value = tab(undefined, 'tab-2')
    await nextTick()
    expect(docked.controller.panelOpen.value).toBe(false)
    const separate = renderPanel(undefined, true)
    separate.activeTab.value = tab(undefined, 'tab-2')
    await nextTick()
    expect(separate.controller.panelOpen.value).toBe(true)
  })

  it('keeps what the person was writing on a tab while they look at another one', async () => {
    const { activeTab, otherTabs, controller, user } = renderPanel({ target: { element }, comments: [] }, true)
    await user.type(screen.getByRole('textbox', { name: 'Your comment' }), 'Make it green')
    otherTabs.value = [tab({ target: { element }, comments: [] })]
    activeTab.value = tab(undefined, 'tab-2')
    await nextTick()
    expect(controller.draft.value).toBe('')
    activeTab.value = tab({ target: { element }, comments: [] })
    await nextTick()
    expect(controller.draft.value).toBe('Make it green')
  })

  it('says once that an agent answered or resolved a comment the person does not see', async () => {
    const { activeTab, otherTabs, controller, onAgentAnswered } = renderPanel({ comments: [comment()] })
    const answered = comment({ messages: [{ from: 'person', text: 'Make it green', at: 1 }, { from: 'agent', text: 'Which?', at: 2 }] })
    activeTab.value = tab({ comments: [answered] })
    await nextTick()
    // The open panel shows it already.
    expect(onAgentAnswered).not.toHaveBeenCalled()
    controller.toggle()
    activeTab.value = tab({ comments: [{ ...answered, resolved: true }] })
    await nextTick()
    activeTab.value = { ...tab({ comments: [{ ...answered, resolved: true }] }), title: 'Shop' }
    await nextTick()
    expect(onAgentAnswered).toHaveBeenCalledOnce()
    expect(onAgentAnswered.mock.calls[0][1]).toMatchObject({ id: 'c1', resolved: true })
    otherTabs.value = [tab({ comments: [comment({ id: 'c2' })] }, 'tab-2')]
    await nextTick()
    otherTabs.value = [tab({ comments: [{ ...answered, id: 'c2' }] }, 'tab-2')]
    await nextTick()
    expect(onAgentAnswered).toHaveBeenCalledTimes(2)
  })

  it('opens for a comment on a request, which it names with its outcome', async () => {
    const { activeTab, browser, controller } = renderPanel()
    controller.toggle()
    await controller.commentOnRequest('r1')
    expect(browser.commentOnRequest).toHaveBeenCalledWith({ tabId: 'tab-1', requestId: 'r1' })
    expect(controller.panelOpen.value).toBe(true)
    activeTab.value = tab({ target: { request: { id: 'r1', method: 'POST', url: 'https://shop.example/api', resourceType: 'fetch', status: 500 } }, comments: [] })
    expect(await screen.findByText('POST https://shop.example/api (500)')).toBeTruthy()
    expect(controller.draft.value).toBe('')
  })

  it('offers styles changed in Developer Tools once, as a comment ready to send', async () => {
    const { activeTab, controller, onStylesChanged, browser, user } = renderPanel()
    controller.toggle()
    const styles = [{ selector: '.pay', within: ['@media print'], source: 'https://shop.example/a.css', line: 3, property: 'color', before: 'red', after: 'green' }]
    activeTab.value = tab({ target: { styles }, comments: [] })
    await nextTick()
    activeTab.value = { ...tab({ target: { styles: [...styles] }, comments: [] }), title: 'Shop' }
    await nextTick()
    expect(onStylesChanged).toHaveBeenCalledOnce()
    controller.open()
    expect(await screen.findByText('Style changes: 1')).toBeTruthy()
    expect(screen.getByText('@media print .pay')).toBeTruthy()
    expect(screen.getByText('green').tagName).toBe('INS')
    await user.click(screen.getByRole('button', { name: 'Send to the agent' }))
    expect(browser.addElementComment).toHaveBeenCalledWith({ tabId: 'tab-1', text: 'Put this in the code.' })
    // An element picked instead starts with an empty comment.
    activeTab.value = tab({ target: { styles: [{ ...styles[0], after: 'blue' }] }, comments: [] })
    await nextTick()
    expect(controller.draft.value).toBe('Put this in the code.')
    activeTab.value = tab({ target: { element }, comments: [] })
    await nextTick()
    expect(controller.draft.value).toBe('')
  })
})
