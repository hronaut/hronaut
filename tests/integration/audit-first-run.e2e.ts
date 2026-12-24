import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from './fixtures.js'

// The panel that shows the result docks beside the page and resizes it while the page is being measured.
// Opened from the address field, the palette gives the keyboard back to it, which must leave that panel open.
for (const { command, result, from } of [
  { command: 'Quality audit', result: '4 of 4 observed Web Vitals are good', from: 'button' },
  { command: 'Page performance', result: 'TTFB', from: 'button' },
  { command: 'Quality audit', result: '4 of 4 observed Web Vitals are good', from: 'address field' }
]) {
  test(`${command} from the command palette opened from the ${from} gives its result the first time`, async ({ appWindow }) => {
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'text/html')
      response.end('<!doctype html><html lang="en"><title>Audit</title><main><h1>Audit</h1><button>Pay</button></main></html>')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
      await appWindow.evaluate(`window.hronaut.newTab({ url: ${JSON.stringify(url)}, active: true })`)
      await expect.poll(() => appWindow.evaluate('window.hronaut.getState().then(state => state.tabs.find(tab => tab.id === state.activeTabId)?.title)')).toBe('Audit')
      const address = appWindow.locator('.address-form input')
      if (from === 'button') await appWindow.getByRole('button', { name: 'Open command palette', exact: true }).click()
      else {
        await address.click()
        await appWindow.keyboard.press('Control+Shift+P')
      }
      const palette = appWindow.getByRole('dialog', { name: 'Commands' })
      await palette.getByRole('combobox', { name: 'Search commands' }).fill(command)
      await palette.getByRole('option', { name: new RegExp(command, 'i') }).click()
      const panel = appWindow.getByRole('dialog', { name: command })
      await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 20_000 })
      await expect(panel).toContainText(result)
      await expect(panel).not.toContainText(/environment changed/i)
      if (from === 'address field') await expect(address).toBeFocused()
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })
}
