import assert from 'node:assert/strict'
import type { ElectronApplication, Page } from '@playwright/test'

const PASSPHRASE = 'disposable native preflight passphrase'
const PHRASE = `${'abandon '.repeat(11)}about`

/**
 * Imports a synthetic, unfunded wallet of each chain family, so the wallet signer's process has to start from the
 * packaged app, load its native module and every chain's library, and keep the vault through a lock and an unlock.
 */
export async function checkWalletSigner(app: ElectronApplication, shell: Page): Promise<void> {
  const signers = (): Promise<number> => app.evaluate(({ app: electron }) => (
    electron.getAppMetrics().filter((metric) => metric.name === 'Hronaut Wallet Signer').length
  ))
  const status = async (): Promise<string> => (
    await shell.evaluate('window.hronautWallets.status()') as { managedWallets: string }
  ).managedWallets
  assert.equal(await signers(), 0)
  const initial = await status()
  assert.ok(['ready', 'passphrase-setup-required'].includes(initial), `Managed wallets are ${initial}`)
  if (initial !== 'ready') await shell.evaluate(`window.hronautWallets.setupPassphrase(${JSON.stringify(PASSPHRASE)})`)
  const networks = { evm: '31337', solana: 'localnet', tron: 'local' }
  for (const [family, id] of Object.entries(networks)) {
    const prepared = await shell.evaluate(
      `window.hronautWallets.prepareImport(${JSON.stringify(family)}, 'mnemonic', ${JSON.stringify(PHRASE)})`
    ) as { token: string }
    await shell.evaluate(`window.hronautWallets.confirmImport(${JSON.stringify(prepared.token)}, ${JSON.stringify({
      name: `Preflight ${family}`, network: { id, name: 'Local', environment: 'local', rpcUrl: 'http://127.0.0.1:8545' },
      workspaceIds: [], availableInAllWorkspaces: true, dedicatedAgent: false
    })})`)
  }
  assert.equal(await signers(), 1)
  await shell.evaluate('window.hronautWallets.lock()')
  assert.equal(await status(), 'locked')
  await shell.evaluate(`window.hronautWallets.unlock(${JSON.stringify(initial === 'ready' ? '' : PASSPHRASE)})`)
  assert.equal(await status(), 'ready')
  assert.equal((await shell.evaluate('window.hronautWallets.list()') as unknown[]).length, 3)
}
