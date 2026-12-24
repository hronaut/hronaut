import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from './fixtures.js'

// The panel that shows the result docks beside the page and resizes it while the page is being measured.
for (const { command, result } of [
  { command: 'Quality audit', result: '4 of 4 observed Web Vitals are good' },
  { command: 'Page performance', result: 'TTFB' }
]) {
  test(`${command} from the command palette gives its result the first time`, async ({ appWindow }) => {
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'text/html')
      response.end('<!doctype html><html lang="en"><title>Audit</title><main><h1>Audit</h1><button>Pay</button></main></html>')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
      await appWindow.evaluate(`window.hronaut.newTab({ url: ${JSON.stringify(url)}, active: true })`)
      await expect.poll(() => appWindow.evaluate('window.hronaut.getState().then(state => state.tabs.find(tab => tab.id === state.activeTabId)?.title)')).toBe('Audit')
      await appWindow.getByRole('button', { name: 'Open command palette', exact: true }).click()
      const palette = appWindow.getByRole('dialog', { name: 'Commands' })
      await palette.getByRole('combobox', { name: 'Search commands' }).fill(command)
      await palette.getByRole('option', { name: new RegExp(command, 'i') }).click()
      const panel = appWindow.getByRole('dialog', { name: command })
      await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 20_000 })
      await expect(panel).toContainText(result)
      await expect(panel).not.toContainText(/environment changed/i)
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })
}
