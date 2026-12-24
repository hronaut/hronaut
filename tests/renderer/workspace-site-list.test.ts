import { h, ref } from 'vue'
import { render, screen, within } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import WorkspaceSiteList from '../../src/renderer/src/features/workspaces/WorkspaceSiteList.vue'
import { createHronautI18n } from '../../src/renderer/src/i18n.js'
import type { BrowserWorkspaceSite } from '../../src/shared/types.js'

function open(sites: BrowserWorkspaceSite[]) {
  const selected = ref(sites.map(({ site }) => site))
  render(() => h(WorkspaceSiteList, {
    sites, loading: false, disabled: false, modelValue: selected.value, 'onUpdate:modelValue': (next: string[]) => { selected.value = next }
  }), { global: { plugins: [createHronautI18n('en-US')] } })
  return selected
}

it('finds a website by any of its hosts, and select all covers only the ones shown', async () => {
  const user = userEvent.setup()
  const names = ['bank', 'docs', 'mail', 'news', 'shop', 'social', 'video', 'wiki']
  const selected = open(names.map((name) => ({ site: `${name}.example`, origins: [`https://${name === 'shop' ? 'auth.' : ''}${name}.example`] })))
  await user.type(screen.getByRole('searchbox', { name: 'Filter sites' }), 'auth')
  expect(within(screen.getByRole('list')).getAllByRole('checkbox')).toHaveLength(1)
  await user.click(screen.getByRole('checkbox', { name: 'Select all matching sites' }))
  expect(selected.value).toEqual(names.filter((name) => name !== 'shop').map((name) => `${name}.example`))
  await user.clear(screen.getByRole('searchbox'))
  await user.type(screen.getByRole('searchbox'), 'nowhere')
  expect(screen.getByText('No sites match your filter.')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Select all matching sites' })).toBeDisabled()
})

it('shows the other hosts one choice covers, and no filter for a few websites', async () => {
  const user = userEvent.setup()
  const selected = open([
    { site: 'shop.example', origins: ['https://shop.example', 'https://www.shop.example', 'https://a.shop.example', 'https://b.shop.example', 'https://c.shop.example'] },
    { site: 'http://localhost:3000', origins: ['http://localhost:3000'] }
  ])
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(screen.getByText('a.shop.example, b.shop.example +1')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: 'http://localhost:3000' }))
  expect(selected.value).toEqual(['shop.example'])
  await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
  expect(selected.value).toEqual(['shop.example', 'http://localhost:3000'])
})
