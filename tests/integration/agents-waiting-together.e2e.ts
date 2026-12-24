import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { connectMcpWorkspace } from '../../scripts/mcp-workspace.js'
import { expect, test } from './fixtures.js'

function parsed(result: CallToolResult): Record<string, unknown> {
  const text = result.content[0]?.type === 'text' ? result.content[0].text : ''
  expect(result.isError, text).not.toBe(true)
  return JSON.parse(text) as Record<string, unknown>
}

test('several agents wait for you at once without moving you, and Needs you walks through them', async ({ appWindow, mcpPort, mcpToken }) => {
  await expect.poll(async () => {
    try { return (await fetch(`http://127.0.0.1:${mcpPort}/healthz`, { headers: { authorization: `Bearer ${mcpToken}` } })).ok } catch { return false }
  }).toBe(true)
  const clients: Client[] = []
  const activeTitle = () => appWindow.evaluate('window.hronaut.getState().then(state => state.tabs.find(tab => tab.id === state.activeTabId)?.title)')
  const waiting = () => appWindow.evaluate('window.hronaut.getUserAttentions().then(requests => requests.map(request => request.reason))')
  try {
    const agents: { client: Client; tabId: string }[] = []
    for (const [name, workspace] of [['claude-code', 'Shop'], ['codex-mcp-client', 'Docs'], ['cursor-vscode', 'Admin']] as const) {
      const client = new Client({ name, version: '1.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcpPort}/mcp`), { requestInit: { headers: { authorization: `Bearer ${mcpToken}` } } }))
      clients.push(client)
      await connectMcpWorkspace(client, workspace, false)
      const opened = parsed(await client.callTool({ name: 'browser_new_tab', arguments: { url: `data:text/html,<title>${workspace} page</title>`, active: true } }) as CallToolResult)
      agents.push({ client, tabId: (opened.tabs as Array<{ id: string }>)[0]!.id })
    }
    await appWindow.evaluate(`window.hronaut.selectTab(${JSON.stringify(agents[0]!.tabId)})`)
    await expect.poll(activeTitle).toBe('Shop page')

    // You are typing an address while all three ask: the tab, the focus and the text stay.
    const address = appWindow.locator('.address-form input').first()
    await address.click()
    await address.fill('my dra')
    for (const [index, reason] of ['Log in.', 'Approve the text.', 'Enter the code.'].entries()) {
      const { client, tabId } = agents[index]!
      parsed(await client.callTool({ name: 'browser_request_user_attention', arguments: { tabId, reason } }) as CallToolResult)
    }
    await appWindow.keyboard.type('ft')
    await expect(address).toBeFocused()
    await expect(address).toHaveValue('my draft')
    expect(await activeTitle()).toBe('Shop page')
    expect(await waiting()).toEqual(['Log in.', 'Approve the text.', 'Enter the code.'])
    await appWindow.keyboard.press('Escape')

    const needsYou = appWindow.getByRole('button', { name: 'Needs you', exact: true })
    for (const title of ['Docs page', 'Admin page', 'Shop page']) {
      await needsYou.click()
      await expect.poll(activeTitle).toBe(title)
    }

    // Answering one leaves the others waiting, each with its own reason.
    const strip = appWindow.getByTestId('agent-live-strip')
    await expect(strip).toContainText('Log in.')
    await strip.getByRole('button', { name: 'Hand back', exact: true }).click()
    await expect.poll(waiting).toEqual(['Approve the text.', 'Enter the code.'])
    await needsYou.click()
    await expect.poll(activeTitle).toBe('Docs page')
    await expect(strip).toContainText('Approve the text.')
    await expect(strip.locator('.agent-live-strip-avatar')).toHaveText('Cx')
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()))
  }
})
