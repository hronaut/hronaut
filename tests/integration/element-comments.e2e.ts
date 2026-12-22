import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'
import { pageAt } from './fixtures.js'

// The person points at an element, writes what should change, and the agent of that workspace answers.

test('a person comments on a picked element and its agent hears, answers and resolves it', async ({ appWindow, capabilities, electronApp }, testInfo) => {
  const { client, workspace, tabId, fixtureUrl, redactedFixtureUrl, openPageTool } = capabilities
  const call = async (name: string, args: Record<string, unknown> = {}) => await client.callTool({ name, arguments: args }) as CallToolResult
  const comments = async (args: Record<string, unknown> = {}) => {
    const result = await call('browser_element_comments', { workspaceId: workspace.workspaceId, ...args })
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as { outcome?: string; comments: Array<{ id: string }>; comment?: Record<string, unknown> }
  }
  const allText = (result: CallToolResult) => result.content.map(item => item.type === 'text' ? item.text : '').join('\n')
  const page = await pageAt(electronApp, fixtureUrl)
  const showButton = () => page.evaluate(() => {
    document.body.innerHTML = '<button id="save" style="margin:80px;width:200px;height:60px">Save order</button>'
  })
  await showButton()
  await call('browser_show', { workspaceId: workspace.workspaceId, tabId })
  expect(await comments()).toEqual({ comments: [] })

  await openPageTool('Comments for the agent: Point at an element and say what to change')
  const panel = appWindow.getByRole('dialog', { name: 'Comments for the agent' })
  const pick = async () => {
    await panel.getByRole('button', { name: 'Pick an element' }).click()
    await expect(panel.getByRole('button', { name: 'Stop picking' })).toBeVisible()
  }
  // Escape ends the pick and leaves the panel open.
  await pick()
  await appWindow.keyboard.press('Escape')
  await expect(panel.getByRole('button', { name: 'Pick an element' })).toBeVisible()

  await pick()
  await electronApp.evaluate(({ webContents }, url) => {
    const contents = webContents.getAllWebContents().find(candidate => candidate.getURL() === url)!
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp'] as const) contents.sendInputEvent({ type, x: 150, y: 110, button: 'left', clickCount: 1 })
  }, fixtureUrl)
  const field = panel.getByRole('textbox', { name: 'Your comment' })
  await expect(field).toBeFocused()
  await expect(panel.locator('.element-comment-new strong')).toHaveText('Save order')

  // An agent already waiting gets the comment as it is sent.
  const waiting = comments({ action: 'wait', timeoutMs: 30_000 })
  await field.fill('Make this button green')
  // The page reloads while the person writes, as after an edit of the site; what they wrote and picked stays.
  await call('browser_history', { workspaceId: workspace.workspaceId, tabId, action: 'reload' })
  await expect(field).toHaveValue('Make this button green')
  await panel.getByRole('button', { name: 'Send to the agent' }).click()
  const heard = await waiting
  expect(heard).toMatchObject({ outcome: 'commented', comments: [{
    tabId, url: redactedFixtureUrl, state: 'waits-for-you', element: { tag: 'button', name: 'Save order' },
    messages: [{ from: 'person', text: 'Make this button green' }]
  }] })
  await expect(panel.getByText('Waits for the agent')).toBeVisible()
  // Its number stands at the element while the panel is open, and a capture for the agent does not show it.
  const marks = page.locator('[data-hronaut-comment-marks]')
  await expect(marks).toBeAttached()
  await showButton()
  await page.waitForTimeout(400)
  await page.screenshot({ path: testInfo.outputPath('element-comment-mark.png') })
  const pictureForAgent = async () => {
    const result = await call('browser_screenshot', { workspaceId: workspace.workspaceId, tabId, format: 'png' })
    return result.content.flatMap(item => item.type === 'image' ? [item.data] : [])[0]!
  }
  const markedPagePicture = await pictureForAgent()
  await expect(marks).toBeAttached()
  await appWindow.screenshot({ path: testInfo.outputPath('element-comments-waiting.png') })
  const commentId = heard.comments[0]!.id
  // It read the comment, so its next result does not repeat it.
  expect(allText(await call('browser_snapshot', { workspaceId: workspace.workspaceId, tabId }))).not.toContain('Make this button green')

  await comments({ action: 'reply', commentId, text: 'Which green?' })
  await expect(panel.getByText('Which green?')).toBeVisible()
  await expect(panel.getByText('Agent answered')).toBeVisible()

  // The person writes back; the agent hears it with whatever it does next.
  await panel.getByRole('button', { name: 'Reply' }).click()
  await panel.getByRole('textbox', { name: 'Your reply' }).fill('The dark one')
  await panel.getByRole('button', { name: 'Send reply' }).click()
  await expect(panel.getByText('The dark one')).toBeVisible()
  const next = allText(await call('browser_tabs', { workspaceId: workspace.workspaceId }))
  expect(next).toMatch(/"elementCommentsWaiting": ?1/u)
  expect(next).toContain('the person commented on "Save order" (#save): "The dark one"')
  expect(allText(await call('browser_snapshot', { workspaceId: workspace.workspaceId, tabId }))).not.toContain('The dark one')

  await comments({ action: 'resolve', commentId, text: 'Done, it is dark green now.' })
  await expect(panel.locator('.element-comment-status')).toHaveText('Resolved')
  await appWindow.screenshot({ path: testInfo.outputPath('element-comments-resolved.png') })
  // A resolved comment has no number on the page, which looks as it did to the agent.
  await expect(marks).not.toBeAttached()
  expect(await pictureForAgent() === markedPagePicture).toBe(true)
  expect(await comments()).toEqual({ comments: [] })
  expect((await comments({ includeResolved: true })).comments).toHaveLength(1)

  // With the panel closed, a message says the agent wrote, and opens it.
  await panel.getByRole('button', { name: 'Close comments' }).click()
  await comments({ action: 'reply', commentId, text: 'Anything else?' })
  await expect(appWindow.getByText('Save order: Anything else?')).toBeAttached()
  await openPageTool('Comments for the agent: Point at an element and say what to change')

  await panel.getByRole('button', { name: 'Delete comment' }).click()
  expect((await comments({ includeResolved: true })).comments).toHaveLength(0)
  expect((await call('browser_element_comments', { workspaceId: workspace.workspaceId, action: 'resolve', commentId })).isError).toBe(true)
})
