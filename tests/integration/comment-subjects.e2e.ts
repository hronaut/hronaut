import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'
import { pageAt } from './fixtures.js'
import { toastText } from './toast-view.js'

// A person comments on a request in the Network panel, and on the styles they tried out in Developer Tools.

test('a person sends the agent a request and their style changes from Developer Tools', async ({ appWindow, capabilities, electronApp }, testInfo) => {
  const { client, workspace, tabId, fixtureUrl, openPageTool } = capabilities
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: { workspaceId: workspace.workspaceId, ...args } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return result
  }
  const comments = async () => (JSON.parse(text(await call('browser_element_comments'))) as { comments: Array<Record<string, unknown>> }).comments
  const page = await pageAt(electronApp, fixtureUrl)
  await call('browser_show')
  await page.evaluate(async () => {
    const style = document.createElement('style')
    style.textContent = '.pay { color: red; top: 0 }\n@media screen { .pay { left: 1px } }'
    document.head.append(style)
    const scripted = document.createElement('style')
    document.head.append(scripted)
    scripted.sheet!.insertRule('.scripted { top: 0 }')
    await fetch('/api/subject?token=private-canary', { method: 'POST' })
  })

  await openPageTool('Open network monitor')
  const network = appWindow.getByRole('dialog', { name: 'Network' })
  await network.getByRole('searchbox', { name: 'Filter network requests', exact: true }).fill('api/subject')
  await network.getByRole('listbox', { name: 'Network requests', exact: true }).getByRole('option').click()
  await network.getByRole('button', { name: 'Comments for the agent' }).click()
  const panel = appWindow.getByRole('dialog', { name: 'Comments for the agent' })
  const field = panel.getByRole('textbox', { name: 'Your comment' })
  await expect(field).toBeFocused()
  await field.fill('Why does this fail?')
  await appWindow.screenshot({ path: testInfo.outputPath('comment-on-request.png') })
  await panel.getByRole('button', { name: 'Send to the agent' }).click()
  await expect(panel.getByText('Waits for the agent')).toBeVisible()
  const [onRequest] = await comments()
  expect(onRequest).toMatchObject({ request: { method: 'POST' }, messages: [{ text: 'Why does this fail?' }] })
  expect(JSON.stringify(onRequest)).not.toContain('private-canary')
  const { id: requestId } = onRequest!.request as { id: string }
  expect(JSON.parse(text(await call('browser_network_request', { tabId, requestId })))).toMatchObject({ id: requestId, method: 'POST' })
  await panel.getByRole('button', { name: 'Close comments' }).click()

  const devTools = (open: boolean) => electronApp.evaluate(({ webContents }, [url, wanted]) => {
    const contents = webContents.getAllWebContents().find(candidate => candidate.getURL() === url)!
    return contents.isDevToolsOpened() === wanted
  }, [fixtureUrl, open] as const)
  await appWindow.evaluate(id => (window as unknown as { hronaut: { toggleDevTools(id: string): Promise<boolean> } }).hronaut.toggleDevTools(id), tabId)
  await expect.poll(() => devTools(true)).toBe(true)
  const edit = `(async () => {
    const SDK = await import('./core/sdk/sdk.js')
    const css = SDK.TargetManager.TargetManager.instance().primaryPageTarget()?.model(SDK.CSSModel.CSSModel)
    for (const sheet of css?.allStyleSheets() ?? []) {
      const text = await css.getStyleSheetText(sheet.id)
      if (!text?.includes('.pay')) continue
      return css.setStyleSheetText(sheet.id, text.replace('red', 'green').replace('top: 0', '/* top: 0 */').replace('1px', '2px'), true)
    }
    return 'no stylesheet'
  })()`
  await expect.poll(() => electronApp.evaluate(({ webContents }, [url, code]) =>
    webContents.getAllWebContents().find(candidate => candidate.getURL() === url)!.devToolsWebContents!.executeJavaScript(code), [fixtureUrl, edit] as const
  ).catch(String)).toBe(null)
  await page.evaluate(() => { document.styleSheets[document.styleSheets.length - 1]!.insertRule('.scripted { top: 5px }') })
  await appWindow.evaluate(id => (window as unknown as { hronaut: { toggleDevTools(id: string): Promise<boolean> } }).hronaut.toggleDevTools(id), tabId)
  await expect.poll(() => devTools(false)).toBe(true)

  await expect.poll(() => toastText(electronApp)).toContain('You changed styles in Developer Tools')
  // Nothing reaches the agent before the person sends it.
  expect(await comments()).toHaveLength(1)
  await electronApp.evaluate(({ webContents }) => webContents.getAllWebContents().find(contents => contents.getURL().endsWith('toast-overlay.html'))!
    .executeJavaScript("document.querySelector('.toast-overlay-action').click()"))
  await expect(panel.getByText('Style changes: 3')).toBeVisible()
  await expect(field).toHaveValue('Make these style changes in the code.')
  await appWindow.screenshot({ path: testInfo.outputPath('comment-on-styles.png') })
  await panel.getByRole('button', { name: 'Send to the agent' }).click()
  await expect.poll(async () => (await comments()).length).toBe(2)
  const { styles } = (await comments())[1]!
  expect(styles).toMatchObject([
    { selector: '.pay', property: 'color', before: 'red', after: 'green' },
    { selector: '.pay', property: 'top', before: '0' },
    { selector: '.pay', within: ['@media screen'], property: 'left', before: '1px', after: '2px' }
  ])
})
