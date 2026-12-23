import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { verifyMessage, type Hex } from 'viem'
import type { ElectronApplication } from '@playwright/test'
import type { BrowserState } from '../../src/shared/types.js'
import { closeFixtureServer, expect, test } from './fixtures.js'

const PASSPHRASE = 'disposable signer process passphrase'

/** The process IDs of the wallet signer, which the operating system and Electron both list as its own process. */
const signerPids = (app: ElectronApplication): Promise<number[]> => app.evaluate(({ app: electron }) => (
  electron.getAppMetrics().filter((metric) => metric.name === 'Hronaut Wallet Signer').map((metric) => metric.pid)
))

test('signs in the wallet signer’s own process, and locks the wallets when that process dies', async ({ appWindow, electronApp }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end('<!doctype html><title>Wallet signer fixture</title>')
  })
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve) })
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
  try {
    const state = await appWindow.evaluate(`window.hronaut.newTab({ url: ${JSON.stringify(url)}, active: true })`) as BrowserState
    const workspaceId = state.tabs.find((tab) => tab.url === url)?.mcpGroupId
    expect(workspaceId).toBeTruthy()
    expect(await signerPids(electronApp)).toEqual([])

    const status = () => appWindow.evaluate('window.hronautWallets.status()') as Promise<{ managedWallets: string }>
    const protectedByPassphrase = (await status()).managedWallets === 'passphrase-setup-required'
    if (protectedByPassphrase) await appWindow.evaluate(`window.hronautWallets.setupPassphrase(${JSON.stringify(PASSPHRASE)})`)
    // Synthetic, unfunded key.
    const prepared = await appWindow.evaluate("window.hronautWallets.prepareImport('evm', 'private-key', '0x' + '1'.repeat(64))") as {
      token: string
      publicAddress: Hex
    }
    await appWindow.evaluate(`window.hronautWallets.confirmImport(${JSON.stringify(prepared.token)}, {
      name: 'Signer process wallet',
      network: { id: '31337', name: 'Local', environment: 'local', rpcUrl: 'http://127.0.0.1:8545' },
      workspaceIds: [${JSON.stringify(workspaceId)}], dedicatedAgent: false
    })`)
    const [pid, ...others] = await signerPids(electronApp)
    expect(pid).toBeGreaterThan(0)
    expect(others).toEqual([])
    expect(pid).not.toBe(electronApp.process().pid)

    const request = (method: string, params: unknown[] = []) => electronApp.evaluate(({ webContents }, { url, call }) => {
      const page = webContents.getAllWebContents().find((contents) => contents.getURL() === url)
      if (!page) throw new Error('The wallet page is unavailable')
      return page.executeJavaScript(`window.hronautEthereum.request(${JSON.stringify(call)})`) as Promise<unknown>
    }, { url, call: { method, params } })
    const approve = async (dialogName: RegExp) => {
      const approval = appWindow.getByRole('alertdialog', { name: dialogName })
      await expect(approval).toBeVisible()
      await approval.getByRole('button', { name: /^Approve/ }).click()
      await expect(approval).toBeHidden()
    }
    const connecting = request('eth_requestAccounts')
    await approve(/Connect account/i)
    expect(await connecting).toEqual([prepared.publicAddress])
    const signMessage = async () => {
      const signing = request('personal_sign', ['0x68656c6c6f', prepared.publicAddress])
      await approve(/Sign message/i)
      return verifyMessage({ address: prepared.publicAddress, message: 'hello', signature: await signing as Hex })
    }
    expect(await signMessage()).toBe(true)

    process.kill(pid!, 'SIGKILL')
    await expect.poll(async () => (await status()).managedWallets).toBe('locked')
    expect(await signerPids(electronApp)).toEqual([])
    await appWindow.evaluate(`window.hronautWallets.unlock(${JSON.stringify(protectedByPassphrase ? PASSPHRASE : '')})`)
    const [restarted] = await signerPids(electronApp)
    expect(restarted).toBeGreaterThan(0)
    expect(restarted).not.toBe(pid)
    expect(await signMessage()).toBe(true)
  } finally {
    await closeFixtureServer(server)
  }
})
