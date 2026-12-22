// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ref } from 'vue'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import IconInfo from '~icons/material-symbols/info-rounded'
import IconWarning from '~icons/material-symbols/warning-rounded'
import WalletsSettingsPanel from '../../src/renderer/src/features/wallets/WalletsSettingsPanel.vue'
import type { WalletsController } from '../../src/renderer/src/features/wallets/useWalletsController.js'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import { localeMessages } from '../../src/shared/i18n.js'
import type { WalletAuditSummary } from '../../src/shared/types.js'
import { WalletKindSchema, type WalletDescriptor, type WalletPolicy } from '../../src/shared/wallet.js'

afterEach(() => vi.useRealTimers())

const global = { plugins: [createHronautI18n('en-US')] }

function controller(overrides: Partial<WalletsController> = {}): WalletsController {
  return {
    status: ref({ managedWallets: 'ready', backend: 'safe-storage', watchOnlyAvailable: true, reason: 'secure' }),
    wallets: ref([]),
    policies: ref([]),
    permissions: ref([]),
    requests: ref([]),
    audit: ref([]),
    awaitingApproval: ref([]),
    busy: ref(false),
    errorMessage: ref(''),
    initialize: vi.fn(async () => undefined),
    refreshDetails: vi.fn(async () => undefined),
    setupPassphrase: vi.fn(async () => undefined),
    unlock: vi.fn(async () => undefined),
    lock: vi.fn(async () => undefined),
    generate: vi.fn(async () => undefined),
    prepareImport: vi.fn(async () => ({ token: 'import-token', publicAddress: '0x1234' })),
    confirmImport: vi.fn(async () => undefined),
    cancelImport: vi.fn(async () => undefined),
    addWatchOnly: vi.fn(async () => undefined),
    update: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    setPolicy: vi.fn(async () => undefined),
    removePolicy: vi.fn(async () => undefined),
    revokePermission: vi.fn(async () => undefined),
    approve: vi.fn(async () => undefined),
    reject: vi.fn(async () => undefined),
    dispose: vi.fn(),
    ...overrides
  } as WalletsController
}

function wallet(id: string, name: string, workspaceIds: string[]): WalletDescriptor {
  return {
    id,
    name,
    kind: 'watch-only',
    chainFamily: 'evm',
    publicAddress: `0x${id.padEnd(40, '0').slice(0, 40)}`,
    network: { id: '11155111', name: 'Sepolia', environment: 'testnet', rpcUrl: 'https://11155111.rpc.thirdweb.com' },
    capabilities: ['read'],
    workspaceIds,
    policyIds: [],
    recoveryConfirmed: true,
    createdAt: '2026-08-31T00:00:00.000Z',
    updatedAt: '2026-08-31T00:00:00.000Z'
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((complete) => {
    resolve = complete
  })
  return { promise, resolve }
}

describe('WalletsSettingsPanel', () => {
  it('opens the wallet list first and provides keyboard navigation between focused tabs', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()

    expect(screen.getByRole('tablist', { name: 'Wallet settings' })).toBeVisible()
    expect(screen.getAllByRole('tab')).toHaveLength(3)
    expect(screen.getByRole('tabpanel', { name: 'Your wallets' })).toBeVisible()
    expect(screen.getByText('No wallets configured yet')).toBeVisible()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add wallet' }))
    expect(screen.getByRole('tabpanel', { name: 'Add wallet' })).toBeVisible()
    expect(screen.queryByText('No wallets configured yet')).not.toBeInTheDocument()

    screen.getByRole('tab', { name: 'Add wallet' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Activity' })).toHaveFocus()
    expect(screen.getByText('No wallet activity yet')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(wallets.refreshDetails).toHaveBeenCalledOnce()
    screen.getByRole('tab', { name: 'Activity' }).focus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'Your wallets' })).toHaveFocus()
  })

  it('marks the wallet status with the same info and warning icons as other settings notices', () => {
    // The notice used to show the letter "H" from the product name instead of an icon, even when wallets were off.
    const iconMarkup = (icon: typeof IconInfo) => render(icon).container.innerHTML
    const info = iconMarkup(IconInfo)
    const warning = iconMarkup(IconWarning)
    const ready = render(WalletsSettingsPanel, { props: { controller: controller(), workspaces: [] }, global })
    const readyDot = ready.container.querySelector('.settings-info .info-dot')!
    expect(readyDot.textContent?.trim()).toBe('')
    expect(readyDot.innerHTML.trim()).toBe(info)
    expect(ready.container.querySelector('.settings-info')).not.toHaveClass('security-warning')
    ready.unmount()

    const disabled = controller({ status: ref({ managedWallets: 'disabled', backend: 'unavailable', watchOnlyAvailable: false, reason: 'unavailable' }) })
    const off = render(WalletsSettingsPanel, { props: { controller: disabled, workspaces: [] }, global })
    expect(off.container.querySelector('.settings-info')).toHaveClass('security-warning')
    expect(off.container.querySelector('.settings-info .info-dot')!.innerHTML.trim()).toBe(warning)
  })

  it('shows access and automation for the wallet selected in the visible list', async () => {
    const wallets = controller({ wallets: ref([wallet('a', 'Wallet A', []), wallet('b', 'Wallet B', [])]) })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()

    expect(within(screen.getByRole('list', { name: 'Your wallets' })).getAllByRole('listitem')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: /Wallet B/ }))
    expect(screen.getByRole('heading', { name: 'Wallet B' })).toBeVisible()
    expect(screen.getByText('Bounded agent automation')).toBeVisible()
    expect(screen.getByText('No automation policies configured for this wallet.')).toBeVisible()
    expect(screen.getByText('No website permissions granted for this wallet.')).toBeVisible()
    expect(screen.queryByRole('combobox', { name: 'Wallet to manage' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Wallet A/ }))
    expect(screen.getByRole('button', { name: /Wallet A/ })).toHaveAttribute('aria-pressed', 'true')

    wallets.wallets.value = [wallet('b', 'Wallet B', [])]
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Wallet B' })).toBeVisible())
    wallets.wallets.value = []
    await waitFor(() => expect(screen.getByText('No wallets configured yet')).toBeVisible())
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })

  it('names every kind of wallet in the list, in every language', () => {
    // An imported wallet showed the message key "wallets.kinds.imported" as its kind, since no language named it.
    const kinds = WalletKindSchema.options
    for (const [locale, catalog] of Object.entries(localeMessages)) {
      const names = (catalog as { wallets: { kinds: Record<string, string> } }).wallets.kinds
      expect(Object.keys(names).sort(), locale).toEqual([...kinds].sort())
    }
    const wallets = controller({ wallets: ref(kinds.map((kind) => ({ ...wallet(kind, `Wallet ${kind}`, []), kind }))) })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const items = within(screen.getByRole('list', { name: 'Your wallets' })).getAllByRole('listitem')
    expect(items.map((item) => item.querySelector('small')?.textContent)).toEqual([
      'Sepolia · Signing wallet', 'Sepolia · Imported wallet', 'Sepolia · Watch only', 'Sepolia · Agent wallet'
    ])
    expect(screen.getByRole('button', { name: 'Wallet imported · Sepolia · Imported wallet' })).toBeVisible()
  })

  it('clears unsubmitted secrets when leaving Add wallet while retaining non-secret choices', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'My wallet')
    const recovery = screen.getByLabelText<HTMLTextAreaElement>('Mnemonic / recovery phrase')
    await user.type(recovery, 'unsubmitted recovery material')
    await user.click(screen.getByRole('tab', { name: 'Activity' }))
    expect(recovery.value).toBe('')
    expect(screen.queryByLabelText('Mnemonic / recovery phrase')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    expect(screen.getByLabelText('Name')).toHaveValue('My wallet')
    expect(screen.getByLabelText('Mnemonic / recovery phrase')).toHaveValue('')
    expect(wallets.prepareImport).not.toHaveBeenCalled()
  })

  it('discards late import preparation after the user leaves and returns to Add wallet', async () => {
    const preparation = deferred<Awaited<ReturnType<WalletsController['prepareImport']>>>()
    const wallets = controller({ prepareImport: vi.fn(() => preparation.promise) })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Pending import')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test recovery material')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    await user.click(screen.getByRole('tab', { name: 'Your wallets' }))
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    preparation.resolve({ token: 'late-token', chainFamily: 'evm', publicAddress: '0x1234', expiresAt: '2026-09-13T12:00:00Z' })

    await waitFor(() => expect(wallets.cancelImport).toHaveBeenCalledWith('late-token'))
    expect(screen.queryByText('Wallet validated')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeEnabled()
  })

  it('preserves validated import review across tabs without retaining recovery input', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Reviewed import')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test recovery material')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    await user.click(screen.getByRole('tab', { name: 'Activity' }))
    expect(screen.queryByText('Wallet validated')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    expect(screen.getByText('Wallet validated')).toBeVisible()
    expect(screen.queryByLabelText('Mnemonic / recovery phrase')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add encrypted wallet' }))
    expect(wallets.confirmImport).toHaveBeenCalledWith('import-token', expect.objectContaining({ name: 'Reviewed import' }))
  })

  it('does not switch tabs or overwrite a newer draft when wallet creation finishes late', async () => {
    const creation = deferred<WalletDescriptor>()
    const wallets = controller({ generate: vi.fn(() => creation.promise) })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.type(screen.getByLabelText('Name'), 'First wallet')
    await user.click(screen.getByRole('button', { name: 'Generate wallet' }))
    await user.click(screen.getByRole('tab', { name: 'Activity' }))
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Next wallet')
    creation.resolve(wallet('created', 'First wallet', []))
    await waitFor(() => expect(wallets.generate).toHaveResolved())
    expect(screen.getByRole('tab', { name: 'Add wallet' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Name')).toHaveValue('Next wallet')
  })

  it('makes wallet onboarding choices and the empty managed-wallet state explicit', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    expect(screen.getByText('Create a new signing account and recovery phrase.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Generate wallet' })).toBeVisible()
    expect(screen.queryByText('No wallets configured yet')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lock signing keys' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(screen.getByText('Bring an existing recovery phrase or private key into encrypted local storage.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Validate and review' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Watch only' }))
    expect(screen.getByText('Track an address without storing a signing key.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Add watch-only wallet' })).toBeVisible()
  })

  it('starts with a coherent EVM preset and keeps custom RPC editing available', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    expect(screen.getByLabelText('Network preset')).toHaveValue('evm-11155111')
    expect(screen.getByLabelText('EVM chain ID')).toHaveValue('11155111')
    expect(screen.getByLabelText('JSON-RPC URL')).not.toHaveValue('http://127.0.0.1:8545')

    await user.selectOptions(screen.getByLabelText('Network preset'), 'custom')
    await user.clear(screen.getByLabelText('Network name'))
    await user.type(screen.getByLabelText('Network name'), 'My private chain')
    await user.clear(screen.getByLabelText('EVM chain ID'))
    await user.type(screen.getByLabelText('EVM chain ID'), '31337')
    await user.clear(screen.getByLabelText('JSON-RPC URL'))
    await user.type(screen.getByLabelText('JSON-RPC URL'), 'http://127.0.0.1:8545')

    expect(screen.getByLabelText('Network preset')).toHaveValue('custom')
  })

  it('shows public RPC guidance only for presets that use a public endpoint', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    expect(screen.getByText(/built-in public RPCs are convenient defaults/i)).toBeVisible()
    await user.selectOptions(screen.getByLabelText('Network preset'), 'evm-31337')
    expect(screen.queryByText(/built-in public RPCs are convenient defaults/i)).not.toBeInTheDocument()
  })

  it('explains malformed custom EVM chain IDs and blocks wallet creation', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.type(screen.getByLabelText('Name'), 'Invalid EVM wallet')
    await user.selectOptions(screen.getByLabelText('Network preset'), 'custom')
    await user.clear(screen.getByLabelText('EVM chain ID'))
    await user.type(screen.getByLabelText('EVM chain ID'), 'devnet')

    expect(screen.getByLabelText('EVM chain ID')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(/positive whole number within the safe integer range/i)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Generate wallet' })).toBeDisabled()
    expect(wallets.generate).not.toHaveBeenCalled()
  })

  it('rejects whitespace-only custom network fields before trusted submission', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.type(screen.getByLabelText('Name'), 'Whitespace network')
    await user.selectOptions(screen.getByLabelText('Chain'), 'solana')
    await user.selectOptions(screen.getByLabelText('Network preset'), 'custom')
    await user.clear(screen.getByLabelText('Solana cluster'))
    await user.type(screen.getByLabelText('Solana cluster'), '   ')
    await user.clear(screen.getByLabelText('Network name'))
    await user.type(screen.getByLabelText('Network name'), '   ')

    expect(screen.getByRole('button', { name: 'Generate wallet' })).toBeDisabled()
  })

  it('normalizes surrounding whitespace before validating an EVM chain ID', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.type(screen.getByLabelText('Name'), 'Whitespace EVM')
    await user.selectOptions(screen.getByLabelText('Network preset'), 'custom')
    await user.clear(screen.getByLabelText('EVM chain ID'))
    await user.type(screen.getByLabelText('EVM chain ID'), ' 31337 ')

    expect(screen.getByLabelText('EVM chain ID')).not.toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Generate wallet' })).toBeEnabled()
  })

  it('adapts network fields and presets to Solana and Tron', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.selectOptions(screen.getByLabelText('Chain'), 'solana')
    expect(screen.getByLabelText('Network preset')).toHaveValue('solana-devnet')
    expect(screen.getByLabelText('Solana cluster')).toHaveValue('devnet')
    expect(screen.getByLabelText('Solana RPC endpoint')).toHaveValue('https://api.devnet.solana.com')
    expect(screen.queryByLabelText('EVM chain ID')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Chain'), 'tron')
    expect(screen.getByLabelText('Network preset')).toHaveValue('tron-shasta')
    expect(screen.getByLabelText('TRON network')).toHaveValue('shasta')
    expect(screen.getByLabelText('Full node HTTP URL')).toHaveValue('https://api.shasta.trongrid.io')
    expect(screen.queryByLabelText('Solana cluster')).not.toBeInTheDocument()
  })

  it('submits the exact selected preset network', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.type(screen.getByLabelText('Name'), 'Base wallet')
    await user.selectOptions(screen.getByLabelText('Network preset'), 'evm-8453')
    await user.click(screen.getByRole('button', { name: 'Generate wallet' }))

    expect(wallets.generate).toHaveBeenCalledWith(expect.objectContaining({
      chainFamily: 'evm',
      network: {
        id: '8453',
        name: 'Base',
        environment: 'mainnet',
        rpcUrl: 'https://mainnet.base.org'
      }
    }))
    expect(screen.getByRole('alert')).toHaveTextContent(/real funds/i)
  })

  it('clears successful onboarding and selects the wallet that was just added', async () => {
    const existing = wallet('existing', 'Existing wallet', [])
    const created = wallet('created', 'New wallet', ['workspace-1'])
    created.kind = 'managed'
    created.capabilities = ['read', 'sign', 'send']
    const walletState = ref([existing])
    const generate = vi.fn(async () => {
      walletState.value = [existing, created]
      return created
    })
    const wallets = controller({ wallets: walletState, generate })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-1', name: 'Agent workspace' }] },
      global
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.type(screen.getByLabelText('Name'), 'New wallet')
    await user.click(screen.getByLabelText('Dedicated agent wallet'))
    await user.click(screen.getAllByLabelText('Agent workspace')[0])
    await user.click(screen.getByRole('button', { name: 'Generate wallet' }))

    expect(generate).toHaveBeenCalledOnce()
    expect(screen.getByRole('tab', { name: 'Your wallets' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'New wallet' })).toHaveFocus()
    expect(screen.getByRole('button', { name: /New wallet/ })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    expect(screen.getByLabelText('Name')).toHaveValue('')
    expect(screen.getByLabelText('Dedicated agent wallet')).not.toBeChecked()
    expect(screen.getAllByLabelText('Agent workspace')[0]).not.toBeChecked()
  })

  it('freezes the validated chain and network until an import is confirmed or cancelled', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Prepared EVM wallet')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test secret phrase never retained in Vue state')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))

    expect(screen.queryByLabelText('Chain')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Network preset')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('EVM chain ID')).not.toBeInTheDocument()
    expect(screen.getByText('Step 2 of 2 · Add wallet')).toBeInTheDocument()
    expect(screen.getByText('Wallet validated')).toBeInTheDocument()
    expect(screen.getByText('No workspace access')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add encrypted wallet' })).toHaveFocus()
    // The focus comes here from Validate and review, so the repeats of a held Enter added the wallet before its review
    // could be read.
    const repeat = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
    screen.getByRole('button', { name: 'Add encrypted wallet' }).dispatchEvent(repeat)
    expect(repeat.defaultPrevented).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Add encrypted wallet' }))
    expect(wallets.confirmImport).toHaveBeenCalledOnce()
    const [token, details] = vi.mocked(wallets.confirmImport).mock.calls[0]
    expect(token).toBe('import-token')
    expect(details.network.id).toBe('11155111')
    expect(() => structuredClone(details)).not.toThrow()
  })

  it('cancels a validated import when the trusted Wallets panel unmounts', async () => {
    const wallets = controller()
    const view = render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Abandoned import')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test secret phrase cleared when leaving settings')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    expect(screen.getByText('Wallet validated')).toBeInTheDocument()

    view.unmount()

    expect(wallets.cancelImport).toHaveBeenCalledOnce()
    expect(wallets.cancelImport).toHaveBeenCalledWith('import-token')
  })

  it('cancels an import that finishes preparation after the Wallets panel unmounts', async () => {
    const preparation = deferred<{
      token: string
      chainFamily: 'evm'
      publicAddress: string
      expiresAt: string
    }>()
    const prepareImport = vi.fn(() => preparation.promise)
    const cancelImport = vi.fn(async () => true)
    const wallets = controller({ prepareImport, cancelImport })
    const view = render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Late prepared import')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test secret cleared while validation is pending')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    await waitFor(() => expect(prepareImport).toHaveBeenCalledOnce())
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Watch only' })).toBeDisabled()
    expect(screen.getByLabelText('Name')).toBeDisabled()
    expect(screen.getByLabelText('Chain')).toBeDisabled()

    view.unmount()
    preparation.resolve({
      token: 'late-import-token',
      chainFamily: 'evm',
      publicAddress: '0x5678',
      expiresAt: '2026-09-02T20:00:00.000Z'
    })

    await waitFor(() => expect(cancelImport).toHaveBeenCalledWith('late-import-token'))
  })

  it('keeps a validated import frozen until trusted cancellation succeeds', async () => {
    const cancellation = deferred<boolean | undefined>()
    const cancelImport = vi.fn(() => cancellation.promise)
    const wallets = controller({ cancelImport })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Import being cancelled')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test secret never restored to the form')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(cancelImport).toHaveBeenCalledWith('import-token')
    expect(screen.getByText('Wallet validated')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Add encrypted wallet' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()

    cancellation.resolve(true)
    await waitFor(() => expect(screen.getByLabelText('Name')).toBeVisible())
    expect(screen.queryByText('Wallet validated')).not.toBeInTheDocument()
  })

  it('finishes cancellation when the trusted signer reports the import is already absent', async () => {
    const wallets = controller({ cancelImport: vi.fn(async () => false) })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Expired import')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test secret already expired in trusted memory')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByText('Wallet validated')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toBeVisible()
  })

  it('retries trusted cleanup when the panel unmounts during an in-flight cancellation', async () => {
    const cancellation = deferred<boolean | undefined>()
    const cancelImport = vi.fn()
      .mockImplementationOnce(() => cancellation.promise)
      .mockResolvedValueOnce(true)
    const wallets = controller({ cancelImport })
    const view = render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Closing import')
    await user.type(screen.getByLabelText('Mnemonic / recovery phrase'), 'test secret cleared again during teardown')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(cancelImport).toHaveBeenCalledOnce()

    view.unmount()

    expect(cancelImport).toHaveBeenCalledTimes(2)
    expect(cancelImport).toHaveBeenLastCalledWith('import-token')
    cancellation.resolve(undefined)
  })

  it('keeps new-wallet workspace choices independent from configured-wallet editing', async () => {
    const wallets = controller({
      wallets: ref([
        wallet('a', 'Wallet A', ['workspace-a']),
        wallet('b', 'Wallet B', ['workspace-b'])
      ])
    })
    render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [
          { id: 'workspace-a', name: 'Workspace A' },
          { id: 'workspace-b', name: 'Workspace B' },
          { id: 'workspace-new', name: 'New wallet workspace' }
        ]
      },
      global
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.type(screen.getByLabelText('Name'), 'Independent wallet')
    await user.click(screen.getAllByLabelText('New wallet workspace')[0])
    await user.click(screen.getByRole('tab', { name: 'Your wallets' }))
    await user.click(screen.getByRole('button', { name: /Wallet B/ }))
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Generate wallet' }))

    expect(wallets.generate).toHaveBeenCalledWith(expect.objectContaining({
      workspaceIds: ['workspace-new']
    }))
  })

  it('lets the user choose which attached workspace receives a bounded policy', async () => {
    const signingWallet = wallet('a', 'Policy wallet', ['workspace-a', 'workspace-b'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const wallets = controller({
      wallets: ref([signingWallet])
    })
    render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [
          { id: 'workspace-a', name: 'Workspace A' },
          { id: 'workspace-b', name: 'Workspace B' }
        ]
      },
      global
    })
    const user = userEvent.setup()
    await user.selectOptions(screen.getByLabelText('Policy workspace'), 'workspace-b')
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Method / instruction'), 'transfer')
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))

    expect(wallets.setPolicy).toHaveBeenCalledWith(expect.objectContaining({
      walletId: 'a',
      workspaceId: 'workspace-b'
    }))
  })

  it('does not offer new signing automation for a watch-only wallet', async () => {
    const wallets = controller({
      wallets: ref([wallet('watch', 'Read-only treasury', ['workspace-a'])])
    })
    render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [{ id: 'workspace-a', name: 'Workspace A' }]
      },
      global
    })

    expect(screen.getByText(/watch-only wallets cannot sign/i)).toBeVisible()
    expect(screen.getByText('Bounded agent automation')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add bounded policy' })).not.toBeInTheDocument()
  })

  it('clears transaction-policy drafts when the managed wallet changes', async () => {
    const first = wallet('a', 'Signing wallet A', ['workspace-a'])
    first.kind = 'managed'
    first.capabilities = ['read', 'sign', 'send']
    const second = wallet('b', 'Signing wallet B', ['workspace-a'])
    second.kind = 'managed'
    second.capabilities = ['read', 'sign', 'send']
    const wallets = controller({ wallets: ref([first, second]) })
    render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [{ id: 'workspace-a', name: 'Workspace A' }]
      },
      global
    })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://wallet-a.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Method / instruction'), 'transfer')
    await user.type(screen.getByLabelText('Max native amount'), '1')
    await user.clear(screen.getByLabelText('Operation count'))
    await user.type(screen.getByLabelText('Operation count'), '7')
    await user.click(screen.getByRole('button', { name: /Signing wallet B/ }))

    expect(screen.getByLabelText('Allowed origin')).toHaveValue('')
    expect(screen.getByLabelText('Recipient, spender or operator')).toHaveValue('')
    expect(screen.getByLabelText('Method / instruction')).toHaveValue('')
    expect(screen.getByLabelText('Max native amount')).toHaveValue('')
    expect(screen.getByLabelText('Operation count')).toHaveValue(1)
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
  })

  it('clears a transaction-policy draft after the policy is created', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([signingWallet]), setPolicy })
    render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [{ id: 'workspace-a', name: 'Workspace A' }]
      },
      global
    })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Method / instruction'), 'transfer')
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))

    expect(setPolicy).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('Allowed origin')).toHaveValue('')
    expect(screen.getByLabelText('Recipient, spender or operator')).toHaveValue('')
    expect(screen.getByLabelText('Method / instruction')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
  })

  it('keeps a policy draft edited while the previous save was still pending', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    let finishSave = (): void => undefined
    const setPolicy = vi.fn((policy: WalletPolicy) => new Promise<WalletPolicy>((resolve) => { finishSave = () => resolve(policy) }))
    const wallets = controller({ wallets: ref([signingWallet]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Method / instruction'), 'transfer')
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))
    expect(setPolicy).toHaveBeenCalledOnce()

    await user.clear(screen.getByLabelText('Allowed origin'))
    await user.type(screen.getByLabelText('Allowed origin'), 'https://next.example')
    finishSave()
    await new Promise(resolve => setTimeout(resolve, 0))

    // The late completion must not erase the newer draft.
    expect(screen.getByLabelText('Allowed origin')).toHaveValue('https://next.example')
    expect(screen.getByLabelText('Method / instruction')).toHaveValue('transfer')
  })

  it('saves the token contract a token-call policy names, and clears it with the draft', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([signingWallet]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()
    expect(screen.getByLabelText('Token contract')).toHaveAccessibleDescription(
      'A token call, such as erc20.transfer, erc20.approve or nft.setApprovalForAll, runs without approval only on the token contract named here, so one is required for those methods unless you allow any token contract. Leave it empty for native transfers.'
    )
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Method / instruction'), 'erc20.transfer')
    // A token method needs its token contract.
    expect(screen.getByLabelText('Token contract')).toBeRequired()
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
    await user.type(screen.getByLabelText('Token contract'), ' 0x00000000000000000000000000000000000000aa ')
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))

    expect(setPolicy).toHaveBeenCalledWith(expect.objectContaining({
      destinations: ['0x0000000000000000000000000000000000000001'],
      contracts: ['0x00000000000000000000000000000000000000aa'],
      methods: ['erc20.transfer']
    }))
    expect(screen.getByLabelText('Token contract')).toHaveValue('')

    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Method / instruction'), 'native-transfer')
    expect(screen.getByLabelText('Token contract')).not.toBeRequired()
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))
    expect(setPolicy.mock.calls[1][0]).not.toHaveProperty('contracts')
  })

  it('lets a token-call policy allow any token contract behind a warning', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([signingWallet]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    await user.type(screen.getByLabelText('Token contract'), '0x00000000000000000000000000000000000000aa')
    await user.type(screen.getByLabelText('Method / instruction'), 'erc20.transfer')
    const anyToken = screen.getByRole('checkbox', { name: 'Allow any token contract' })
    expect(anyToken).not.toBeChecked()
    expect(anyToken).toHaveAccessibleDescription(/signed on any token contract/)
    await user.click(anyToken)
    expect(screen.getByLabelText('Token contract')).toBeDisabled()
    expect(screen.getByLabelText('Token contract')).not.toBeRequired()
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))

    expect(setPolicy).toHaveBeenCalledWith(expect.objectContaining({ methods: ['erc20.transfer'], allowAnyTokenContract: true }))
    expect(setPolicy.mock.calls[0][0]).not.toHaveProperty('contracts')
    expect(screen.getByRole('checkbox', { name: 'Allow any token contract' })).not.toBeChecked()
  })

  it('does not drop a token contract typed on a sign-in only policy', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const wallets = controller({ wallets: ref([signingWallet]) })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.click(screen.getByLabelText('Let this site connect and sign in without asking'))
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeEnabled()
    await user.type(screen.getByLabelText('Token contract'), '0x00000000000000000000000000000000000000aa')
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
  })

  it('lists the token contract a saved policy names', () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.policyIds = ['policy-token']
    const tokenPolicy: WalletPolicy = {
      id: 'policy-token', name: 'Token policy', mode: 'bounded-auto', walletId: signingWallet.id, workspaceId: 'workspace-a',
      networkIds: [signingWallet.network.id], origins: ['https://dapp.example'],
      destinations: ['0x0000000000000000000000000000000000000001'], contracts: ['0x00000000000000000000000000000000000000aa'],
      methods: ['erc20.transfer'], expiresAt: '2099-01-01T00:00:00.000Z', maximumOperationCount: 1,
      requireSuccessfulSimulation: true, allowMessageSigning: false
    }
    render(WalletsSettingsPanel, {
      props: { controller: controller({ wallets: ref([signingWallet]), policies: ref([tokenPolicy]) }), workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    expect(screen.getByText('Token contract: 0x00000000000000000000000000000000000000aa')).toBeInTheDocument()
  })

  it('lists a policy that allows any token contract', () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.policyIds = ['policy-any-token']
    const tokenPolicy: WalletPolicy = {
      id: 'policy-any-token', name: 'Any token policy', mode: 'bounded-auto', walletId: signingWallet.id, workspaceId: 'workspace-a',
      networkIds: [signingWallet.network.id], origins: ['https://dapp.example'],
      destinations: ['0x0000000000000000000000000000000000000001'], allowAnyTokenContract: true,
      methods: ['erc20.transfer'], expiresAt: '2099-01-01T00:00:00.000Z', maximumOperationCount: 1,
      requireSuccessfulSimulation: true, allowMessageSigning: false
    }
    render(WalletsSettingsPanel, {
      props: { controller: controller({ wallets: ref([signingWallet]), policies: ref([tokenPolicy]) }), workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    expect(screen.getByText('Any token contract')).toBeInTheDocument()
  })

  it('adds a testnet sign-in policy without a transaction target', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', ['workspace-a'])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([signingWallet]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()
    expect(screen.queryByLabelText('Also allow on mainnet')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
    await user.click(screen.getByLabelText('Let this site connect and sign in without asking'))
    expect(screen.getByText(/Sign-In with Ethereum messages that name that site/i)).toBeVisible()
    expect(screen.queryByLabelText('Also allow on mainnet')).not.toBeInTheDocument()
    // Typed data can authorize token permits, so only a dedicated agent wallet offers it.
    expect(screen.queryByLabelText('Also sign typed data without asking')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000001')
    expect(screen.getByRole('button', { name: 'Add bounded policy' })).toBeDisabled()
    await user.clear(screen.getByLabelText('Recipient, spender or operator'))
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))

    expect(setPolicy).toHaveBeenCalledOnce()
    const saved = setPolicy.mock.calls[0]?.[0]
    expect(saved).toMatchObject({
      walletId: 'signing', mode: 'bounded-auto', origins: ['https://dapp.example'],
      destinations: [], methods: [], allowWebsiteSignIn: true, allowMessageSigning: false
    })
    expect(saved).not.toHaveProperty('allowMainnetWebsiteSignIn')
    expect(saved).not.toHaveProperty('allowMainnetAgentAutomation')
    expect(screen.getByLabelText('Let this site connect and sign in without asking')).not.toBeChecked()
  })

  it('needs the separate warned mainnet switch before saving a mainnet sign-in policy', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-09-04T12:00:00.000Z'))
    const mainnetAgent: WalletDescriptor = {
      ...wallet('mainnet-agent', 'Mainnet agent', ['workspace-1']),
      kind: 'agent',
      capabilities: ['read', 'sign', 'send'],
      network: { id: '1', name: 'Ethereum', environment: 'mainnet', rpcUrl: 'https://ethereum-rpc.publicnode.com' }
    }
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([mainnetAgent]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-1', name: 'Agent workspace' }] },
      global
    })
    const user = userEvent.setup()
    expect(screen.queryByLabelText('Also allow on mainnet')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('Let this site connect and sign in without asking'))
    const mainnetSwitch = screen.getByLabelText('Also allow on mainnet')
    expect(mainnetSwitch).not.toBeChecked()
    expect(mainnetSwitch).toHaveAccessibleDescription(/Warning: this is a real mainnet account/)
    expect(screen.getByLabelText('Recipient, spender or operator')).toBeDisabled()
    expect(screen.getByLabelText('Max native amount')).toBeDisabled()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await fireEvent.update(screen.getByLabelText('Expires'), '2026-09-05T12:00')
    const add = screen.getByRole('button', { name: 'Add bounded policy' })
    expect(add).toBeDisabled()
    await user.click(mainnetSwitch)
    await fireEvent.update(screen.getByLabelText('Expires'), '2026-09-12T12:00')
    expect(add).toBeDisabled()
    await fireEvent.update(screen.getByLabelText('Expires'), '2026-09-05T12:00')
    expect(add).toBeEnabled()
    await user.click(add)

    const saved = setPolicy.mock.calls[0]?.[0]
    expect(saved).toMatchObject({
      walletId: mainnetAgent.id, mode: 'bounded-auto', networkIds: ['1'], origins: ['https://dapp.example'],
      destinations: [], methods: [], allowWebsiteSignIn: true, allowMainnetWebsiteSignIn: true
    })
    expect(saved).not.toHaveProperty('allowMainnetAgentAutomation')
    expect(saved).not.toHaveProperty('maxNativeAmount')
  })

  it('offers typed-data signing without a click only to a dedicated agent wallet with sign-in on', async () => {
    const agentWallet: WalletDescriptor = {
      ...wallet('testnet-agent', 'Testnet agent', ['workspace-a']),
      kind: 'agent',
      capabilities: ['read', 'sign', 'send']
    }
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([agentWallet]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()
    expect(screen.queryByLabelText('Also sign typed data without asking')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('Let this site connect and sign in without asking'))
    const typedData = screen.getByLabelText('Also sign typed data without asking')
    expect(typedData).not.toBeChecked()
    expect(screen.getByText(/Typed data can authorize token permits, transfers and orders/)).toBeVisible()
    await user.click(typedData)
    expect(screen.queryByLabelText('Also sign typed data on mainnet')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.click(screen.getByRole('button', { name: 'Add bounded policy' }))

    const saved = setPolicy.mock.calls[0]?.[0]
    expect(saved).toMatchObject({ walletId: agentWallet.id, allowWebsiteSignIn: true, allowWebsiteTypedData: true })
    expect(saved).not.toHaveProperty('allowMainnetWebsiteTypedData')
    expect(screen.queryByLabelText('Also sign typed data without asking')).not.toBeInTheDocument()
  })

  it('needs the separate warned mainnet typed-data switch before saving mainnet typed-data signing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-09-04T12:00:00.000Z'))
    const mainnetAgent: WalletDescriptor = {
      ...wallet('mainnet-agent', 'Mainnet agent', ['workspace-1']),
      kind: 'agent',
      capabilities: ['read', 'sign', 'send'],
      network: { id: '1', name: 'Ethereum', environment: 'mainnet', rpcUrl: 'https://ethereum-rpc.publicnode.com' },
      policyIds: ['existing']
    }
    const existing: WalletPolicy = {
      id: 'existing', name: 'Existing', mode: 'bounded-auto', walletId: mainnetAgent.id, workspaceId: 'workspace-1',
      networkIds: ['1'], origins: ['https://dapp.example'], destinations: [], methods: [],
      expiresAt: '2026-09-05T12:00:00.000Z', maximumOperationCount: 10, requireSuccessfulSimulation: true, allowMessageSigning: false,
      allowWebsiteSignIn: true, allowMainnetWebsiteSignIn: true, allowWebsiteTypedData: true, allowMainnetWebsiteTypedData: true
    }
    const setPolicy = vi.fn(async (policy: WalletPolicy) => policy)
    const wallets = controller({ wallets: ref([mainnetAgent]), policies: ref([existing]), setPolicy })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-1', name: 'Agent workspace' }] },
      global
    })
    const user = userEvent.setup()
    expect(screen.getByText('Typed data without asking, including mainnet')).toBeVisible()
    await user.click(screen.getByLabelText('Let this site connect and sign in without asking'))
    await user.click(screen.getByLabelText('Also allow on mainnet'))
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await fireEvent.update(screen.getByLabelText('Expires'), '2026-09-05T12:00')
    const add = screen.getByRole('button', { name: 'Add bounded policy' })
    expect(add).toBeEnabled()
    expect(screen.queryByLabelText('Also sign typed data on mainnet')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('Also sign typed data without asking'))
    const mainnetTypedData = screen.getByLabelText('Also sign typed data on mainnet')
    expect(mainnetTypedData).not.toBeChecked()
    expect(mainnetTypedData).toHaveAccessibleDescription(/Warning: on mainnet, typed data can authorize real token permits/)
    expect(add).toBeDisabled()
    await user.click(mainnetTypedData)
    expect(add).toBeEnabled()
    await user.click(add)

    const saved = setPolicy.mock.calls[0]?.[0]
    expect(saved).toMatchObject({
      walletId: mainnetAgent.id, networkIds: ['1'], allowWebsiteSignIn: true, allowMainnetWebsiteSignIn: true,
      allowWebsiteTypedData: true, allowMainnetWebsiteTypedData: true
    })
  })

  it('renames a configured wallet inline without relying on unsupported prompt dialogs', async () => {
    const configured = wallet('a', 'Old wallet name', [])
    const update = vi.fn(async () => configured)
    const wallets = controller({ wallets: ref([configured]), update })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Rename' }))
    const input = screen.getByLabelText('Wallet name')
    expect(input).toHaveValue('Old wallet name')
    await user.clear(input)
    await user.type(input, 'Treasury testnet')
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    expect(update).toHaveBeenCalledWith('a', { name: 'Treasury testnet' })
    expect(screen.queryByLabelText('Wallet name')).not.toBeInTheDocument()
  })

  it.each([
    ['Rename', 'Wallet name', 'Composed wallet name'],
    ['Change RPC endpoint', 'JSON-RPC URL', 'https://rpc.example/']
  ])('preserves the %s draft when IME composition owns Escape', async (button, label, draft) => {
    const update = vi.fn()
    const wallets = controller({ wallets: ref([wallet('a', 'Editable wallet', [])]), update })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: button }))
    const input = screen.getAllByLabelText(label).at(-1)!
    await fireEvent.update(input, draft)

    await fireEvent.keyDown(input, { key: 'Escape', isComposing: true })
    expect(input).toBeVisible()
    expect(input).toHaveValue(draft)
    await fireEvent.keyDown(input, { key: 'Escape', keyCode: 229 })
    expect(input).toBeVisible()
    expect(input).toHaveValue(draft)
    expect(update).not.toHaveBeenCalled()

    await fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).not.toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()
  })

  it('keeps a wallet-name draft open when persistence fails', async () => {
    const wallets = controller({
      wallets: ref([wallet('a', 'Old wallet name', [])]),
      update: vi.fn(async () => undefined)
    })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Rename' }))
    const input = screen.getByLabelText('Wallet name')
    await user.clear(input)
    await user.type(input, 'Retry this name')
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    expect(input).toBeVisible()
    expect(input).toHaveValue('Retry this name')
    expect(screen.getByRole('button', { name: 'Save name' })).toBeEnabled()
  })

  it('keeps only one wallet editor open and locks its draft while an update is pending', async () => {
    const busy = ref(false)
    const wallets = controller({ wallets: ref([wallet('a', 'Editable wallet', [])]), busy })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Rename' }))
    expect(screen.getByLabelText('Wallet name')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Change RPC endpoint' }))
    expect(screen.queryByLabelText('Wallet name')).not.toBeInTheDocument()
    const endpoint = screen.getAllByLabelText('JSON-RPC URL').at(-1)!

    busy.value = true
    await Promise.resolve()

    expect(endpoint).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  })

  it('lets a configured wallet replace a failed RPC endpoint without recreating its identity', async () => {
    const configured = wallet('a', 'RPC wallet', ['workspace-a'])
    const update = vi.fn(async () => configured)
    const wallets = controller({ wallets: ref([configured]), update })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Change RPC endpoint' }))
    const endpoint = screen.getAllByLabelText('JSON-RPC URL').at(-1)!
    expect(endpoint).toHaveValue('https://11155111.rpc.thirdweb.com')
    expect(screen.getByText(/cancels pending wallet requests and removes bounded automatic policies/i)).toBeVisible()
    await user.clear(endpoint)
    await user.type(endpoint, 'http://127.0.0.1:9545')
    await user.click(screen.getByRole('button', { name: 'Save RPC endpoint' }))

    expect(update).toHaveBeenCalledWith('a', { rpcUrl: 'http://127.0.0.1:9545' })
    expect(screen.queryByLabelText('JSON-RPC URL')).not.toBeInTheDocument()
  })

  it('keeps an RPC draft open when persistence fails', async () => {
    const wallets = controller({
      wallets: ref([wallet('a', 'RPC wallet', ['workspace-a'])]),
      update: vi.fn(async () => undefined)
    })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-a', name: 'Workspace A' }] },
      global
    })
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Change RPC endpoint' }))
    const endpoint = screen.getAllByLabelText('JSON-RPC URL').at(-1)!
    await user.clear(endpoint)
    await user.type(endpoint, 'http://127.0.0.1:9545')
    await user.click(screen.getByRole('button', { name: 'Save RPC endpoint' }))

    expect(endpoint).toBeVisible()
    expect(endpoint).toHaveValue('http://127.0.0.1:9545')
    expect(screen.getByRole('button', { name: 'Save RPC endpoint' })).toBeEnabled()
  })

  it.each([
    ['passphrase-setup-required', 'Create vault passphrase'],
    ['locked', 'Vault passphrase']
  ] as const)('labels the %s vault secret field', (managedWallets, label) => {
    const wallets = controller({
      status: ref({ managedWallets, backend: 'passphrase', watchOnlyAvailable: true })
    })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })

    expect(screen.getByLabelText(label)).toHaveAttribute('type', 'password')
  })

  it('presents secure-storage state in human language instead of internal enum values', () => {
    const wallets = controller({
      status: ref({
        managedWallets: 'passphrase-setup-required',
        backend: 'basic_text',
        watchOnlyAvailable: true
      })
    })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })

    const status = screen.getByText(/managed wallets need a vault passphrase/i)
    expect(status).toHaveTextContent(/your vault passphrase protects them/i)
    expect(status).not.toHaveTextContent(/passphrase-setup-required|basic_text|argon2id/i)
  })

  it('disables watch-only onboarding when wallet persistence fails integrity checks', async () => {
    const wallets = controller({
      status: ref({
        managedWallets: 'disabled',
        backend: 'integrity-failure',
        watchOnlyAvailable: false,
        reason: 'Wallet data failed integrity checks. Wallet operations are disabled.'
      })
    })
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })

    await userEvent.setup().click(screen.getByRole('tab', { name: 'Add wallet' }))

    await userEvent.setup().click(screen.getByRole('button', { name: 'Watch only' }))

    expect(screen.getByRole('button', { name: 'Add watch-only wallet' })).toBeDisabled()
  })

  it('clears imported secret material from the uncontrolled trusted input immediately', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.type(screen.getByLabelText('Name'), 'Imported wallet')
    const recovery = screen.getByLabelText<HTMLTextAreaElement>('Mnemonic / recovery phrase')
    await user.type(recovery, 'test secret phrase never retained in Vue state')
    await user.click(screen.getByRole('button', { name: 'Validate and review' }))

    expect(recovery.value).toBe('')
    expect(wallets.prepareImport).toHaveBeenCalledWith('evm', 'mnemonic', 'test secret phrase never retained in Vue state')
    expect(await screen.findByText('0x1234')).toBeVisible()
  })

  it('uses the secret-format-specific input and clears material when the format changes', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, { props: { controller: wallets, workspaces: [] }, global })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))

    const mnemonic = screen.getByLabelText('Mnemonic / recovery phrase')
    expect(mnemonic.tagName).toBe('TEXTAREA')
    await user.type(mnemonic, 'phrase that must not become a private key')
    await user.selectOptions(screen.getByLabelText('Secret format'), 'private-key')

    expect(screen.queryByLabelText('Mnemonic / recovery phrase')).not.toBeInTheDocument()
    const privateKey = screen.getByLabelText('Private key')
    expect(privateKey.tagName).toBe('INPUT')
    expect(privateKey).toHaveAttribute('type', 'password')
    expect(privateKey).toHaveValue('')
  })

  it('creates an explicitly designated agent wallet without weakening approval controls', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-1', name: 'Agent workspace' }] },
      global
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))
    await user.type(screen.getByLabelText('Name'), 'QA agent wallet')
    await user.click(screen.getByLabelText('Dedicated agent wallet'))
    await user.click(screen.getByLabelText('Agent workspace'))
    await user.click(screen.getByRole('button', { name: 'Generate wallet' }))

    expect(wallets.generate).toHaveBeenCalledWith(expect.objectContaining({
      name: 'QA agent wallet',
      dedicatedAgent: true,
      workspaceIds: ['workspace-1']
    }))
    expect(screen.getByText(/unless you later create an exact Bypass Approve policy/i)).toBeVisible()
  })

  it('explains wallet purpose and can make one available to current and future workspaces', async () => {
    const wallets = controller()
    render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [{ id: 'workspace-1', name: 'Existing workspace' }]
      },
      global
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Add wallet' }))

    expect(screen.getByText(/marks this account as dedicated to agent-requested work/i)).toBeVisible()
    expect(screen.getByText(/does not let an agent approve its own request/i)).toBeVisible()
    expect(screen.getByText(/websites and agents in those workspaces can discover and request this wallet/i)).toBeVisible()
    await user.type(screen.getByLabelText('Name'), 'Everywhere wallet')
    await user.click(screen.getByLabelText('Any workspace'))

    expect(screen.getByLabelText('Existing workspace')).toBeDisabled()
    expect(screen.getByText(/includes workspaces created later/i)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Generate wallet' }))
    expect(wallets.generate).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Everywhere wallet',
      availableInAllWorkspaces: true,
      workspaceIds: []
    }))
  })

  it('can broaden a configured wallet to future workspaces without implying signing approval', async () => {
    const configured = wallet('configured-wallet', 'Configured wallet', ['workspace-1'])
    const wallets = controller({ wallets: ref([configured]) })
    const { container } = render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [{ id: 'workspace-1', name: 'Existing workspace' }]
      },
      global
    })
    const user = userEvent.setup()
    const accessPanel = within(container.querySelector('.wallet-configured-access') as HTMLElement)


    await user.click(accessPanel.getByLabelText('Any workspace'))
    expect(accessPanel.getByLabelText('Existing workspace')).toBeDisabled()
    expect(accessPanel.getByText(/never grants signing approval automatically/i)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save workspace access' }))

    expect(wallets.update).toHaveBeenCalledWith(configured.id, {
      workspaceIds: [],
      availableInAllWorkspaces: true
    })
  })

  it('blocks workspace access saves while another wallet operation is still refreshing', async () => {
    const configured = wallet('configured-wallet', 'Configured wallet', ['workspace-1'])
    const wallets = controller({
      wallets: ref([configured]),
      busy: ref(true)
    })
    const { container } = render(WalletsSettingsPanel, {
      props: {
        controller: wallets,
        workspaces: [{ id: 'workspace-1', name: 'Existing workspace' }]
      },
      global
    })
    const accessPanel = within(container.querySelector('.wallet-configured-access') as HTMLElement)

    expect(screen.getByRole('button', { name: 'Save workspace access' })).toBeDisabled()
    expect(accessPanel.getByLabelText('Selected workspaces')).toBeDisabled()
    expect(accessPanel.getByLabelText('Any workspace')).toBeDisabled()
    expect(accessPanel.getByLabelText('Existing workspace')).toBeDisabled()
    expect(screen.queryByRole('combobox', { name: 'Wallet to manage' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Change RPC endpoint' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled()
  })

  it('configures Bypass Approve mode only with explicit mainnet agent-wallet limits', async () => {
    // Freeze Date only: user-event and Vue retain their real asynchronous timers.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-09-04T12:00:00.000Z'))
    const mainnetAgent: WalletDescriptor = {
      ...wallet('mainnet-agent', 'Mainnet agent', ['workspace-1']),
      kind: 'agent',
      capabilities: ['read', 'sign', 'send'],
      network: {
        id: '1', name: 'Ethereum', environment: 'mainnet', rpcUrl: 'https://ethereum-rpc.publicnode.com'
      }
    }
    const wallets = controller({ wallets: ref([mainnetAgent]) })
    render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [{ id: 'workspace-1', name: 'Agent workspace' }] },
      global
    })
    const user = userEvent.setup()
    expect(screen.getByText(/matching agent transactions run without a per-request approval dialog/i)).toBeVisible()
    await user.click(screen.getByLabelText('Bypass Approve mode'))
    await user.type(screen.getByLabelText('Allowed origin'), 'https://dapp.example')
    await user.type(screen.getByLabelText('Recipient, spender or operator'), '0x0000000000000000000000000000000000000002')
    await user.type(screen.getByLabelText('Method / instruction'), 'native-transfer')
    await user.type(screen.getByLabelText('Max native amount'), '0.01')
    await user.type(screen.getByLabelText('Max token amount (in tokens)'), '1')
    await user.type(screen.getByLabelText('Max fee'), '0.001')
    await user.type(screen.getByLabelText('Session native spend'), '0.02')
    await user.type(screen.getByLabelText('Daily native spend'), '0.05')
    await fireEvent.update(screen.getByLabelText('Expires'), '2026-09-05T12:00')
    expect(screen.getByLabelText('Bypass Approve mode')).toBeChecked()
    expect(screen.getByLabelText('Policy workspace')).toHaveValue('workspace-1')
    expect(screen.getByLabelText('Allowed origin')).toHaveValue('https://dapp.example')
    expect(screen.getByLabelText('Recipient, spender or operator')).toHaveValue('0x0000000000000000000000000000000000000002')
    expect(screen.getByLabelText('Method / instruction')).toHaveValue('native-transfer')
    expect(screen.getByLabelText('Max native amount')).toHaveValue('0.01')
    expect(screen.getByLabelText('Max token amount (in tokens)')).toHaveValue('1')
    expect(screen.getByLabelText('Max fee')).toHaveValue('0.001')
    expect(screen.getByLabelText('Session native spend')).toHaveValue('0.02')
    expect(screen.getByLabelText('Daily native spend')).toHaveValue('0.05')
    expect(screen.getByLabelText('Expires')).toHaveValue('2026-09-05T12:00')
    expect(screen.getByLabelText('Operation count')).toHaveValue(1)
    const enableBypass = screen.getByRole('button', { name: 'Enable Bypass Approve' })
    expect(enableBypass).toBeEnabled()
    await user.click(enableBypass)

    expect(wallets.setPolicy).toHaveBeenCalledWith(expect.objectContaining({
      walletId: mainnetAgent.id,
      workspaceId: 'workspace-1',
      mode: 'bounded-auto',
      allowMainnetAgentAutomation: true,
      maxNativeAmount: '0.01',
      maxTokenAmount: '1',
      maxFee: '0.001',
      sessionSpendLimit: '0.02',
      dailySpendLimit: '0.05',
      allowMessageSigning: false
    }))
  })

  it('explains locking and unlocks an OS-protected vault without asking for a fake passphrase', async () => {
    const signingWallet = wallet('signing', 'Signing wallet', [])
    signingWallet.kind = 'managed'
    signingWallet.capabilities = ['read', 'sign', 'send']
    const wallets = controller({ wallets: ref([signingWallet]) })
    const rendered = render(WalletsSettingsPanel, {
      props: { controller: wallets, workspaces: [] },
      global
    })
    const user = userEvent.setup()

    expect(screen.getByText(/removes decrypted signing keys.*from memory/i)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Lock signing keys' }))
    expect(wallets.lock).toHaveBeenCalledOnce()

    wallets.status.value = {
      managedWallets: 'locked', backend: 'safe-storage', watchOnlyAvailable: true
    }
    await rendered.rerender({ controller: wallets, workspaces: [] })
    expect(screen.queryByLabelText('Vault passphrase')).not.toBeInTheDocument()
    expect(screen.getByText(/ordinary browsing and watch-only wallets remain available/i)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Unlock with system secure storage' }))
    expect(wallets.unlock).toHaveBeenCalledWith('')
  })
})

describe('wallet activity', () => {
  function auditEntry(sequence: number, type: string, payload: Record<string, unknown>): WalletAuditSummary {
    return { sequence, timestamp: '2026-12-22T14:16:00.000Z', type, payload, previousHash: '', hash: '' }
  }

  it('says in words what happened, to which wallet and for which website', async () => {
    const audit = ref([
      auditEntry(1, 'request-created', { requestId: 'r1', walletId: 'w1', origin: 'https://shop.example' }),
      auditEntry(2, 'request-failed', { requestId: 'r1', error: 'x' }),
      auditEntry(3, 'something-newer', {})
    ])
    render(WalletsSettingsPanel, {
      props: { controller: controller({ audit, wallets: ref([wallet('w1', 'Test wallet', [])]) }), workspaces: [] },
      global
    })
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }))
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent)
    expect(rows[0]).toContain('something-newer')
    expect(rows[1]).toContain('Request failed')
    expect(rows[1]).toContain('Test wallet · https://shop.example')
    expect(rows[2]).toContain('Request received')
  })

  it('has words for every event main records', () => {
    const recorded = listSourceFiles('src/main/wallet')
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/audit\.append\('([a-z-]+)'/g)].map((match) => match[1]))
    const words = localeMessages['en-US'].wallets.auditEvents as Record<string, string>
    const missing = recorded.filter((type) => !words[type.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())])
    expect(recorded.length).toBeGreaterThan(10)
    expect(missing).toEqual([])
  })

  function listSourceFiles(directory: string): string[] {
    return readdirSync(directory, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts')).map((file) => join(directory, file))
  }
})
