import type { HronautApi } from '../../src/shared/types.js'
import { expect, test } from './fixtures.js'
import { answerEveryTrustedDialog, answeredTrustedDialogs } from './trusted-dialog-fixture.js'

test('saves each change of an open workspace as it is made, without asking', async ({ appWindow, electronApp }) => {
  const id = await appWindow.evaluate(async () => {
    const api = (window as unknown as { hronaut: HronautApi }).hronaut
    const state = await api.createWorkspace({ name: 'Draft keeper', storage: 'scratch' })
    return state.mcpTabGroups.find(group => group.name === 'Draft keeper')!.id
  })
  const kept = () => appWindow.evaluate(async id => {
    const state = await (window as unknown as { hronaut: HronautApi }).hronaut.getState()
    const { name, color, agentAccess, deletionProtected, navigationPolicy } = state.mcpTabGroups.find(group => group.id === id)!
    return { name, color, agentAccess, deletionProtected, navigationPolicy }
  }, id)
  await electronApp.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.getAllWindows()[0]!.webContents.send('browser:edit-tab-group', id)
  }, id)
  const editor = appWindow.getByRole('dialog', { name: 'Edit workspace', exact: true })
  await answerEveryTrustedDialog(appWindow, 'Cancel')

  await editor.locator('[data-value="copy"]').click()
  await editor.locator('.ui-switch', { hasText: 'Protect from deletion' }).click()
  await editor.getByRole('button', { name: 'Change color', exact: true }).click()
  await editor.getByRole('radio', { name: 'Orange', exact: true }).click()
  await appWindow.keyboard.press('Escape')
  await expect.poll(kept).toMatchObject({ color: 'orange', agentAccess: false, deletionProtected: true })
  await expect(editor.getByRole('button', { name: 'Delete workspace', exact: true })).toBeDisabled()

  // A list without a website is not in force yet; the first one turns it on.
  await editor.locator('[data-value="restricted"]').click()
  const add = editor.locator('#workspace-add-website')
  await add.fill('shop.example/cart')
  expect((await kept()).navigationPolicy.mode).toBe('unrestricted')
  await add.press('Enter')
  await expect(editor.locator('.workspace-website')).toHaveText(['shop.example'])
  await expect.poll(kept).toMatchObject({ navigationPolicy: { mode: 'restricted', rules: ['https://shop.example'] } })

  // Closing saves the name still being typed.
  await editor.getByLabel('Workspace name', { exact: true }).fill('Renamed keeper')
  await appWindow.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  await expect.poll(kept).toMatchObject({ name: 'Renamed keeper' })
  expect(await answeredTrustedDialogs(appWindow)).toEqual([])
})

test('deletes a workspace from its own menu with Undo, and never a protected one', async ({ appWindow, electronApp }) => {
  await electronApp.evaluate(({ Menu }) => {
    Menu.prototype.popup = function (): void { (globalThis as typeof globalThis & { __workspaceMenu?: Electron.Menu }).__workspaceMenu = this }
  })
  const id = await appWindow.evaluate(async () => {
    const api = (window as unknown as { hronaut: HronautApi }).hronaut
    const state = await api.createWorkspace({ name: 'Menu delete', storage: 'scratch' })
    return state.mcpTabGroups.find(group => group.name === 'Menu delete')!.id
  })
  const label = appWindow.locator('.tab-group-label', { hasText: 'Menu delete' })
  const deleteItem = () => electronApp.evaluate(() => {
    const items = (globalThis as typeof globalThis & { __workspaceMenu?: Electron.Menu }).__workspaceMenu?.items ?? []
    return { last: items.at(-1)?.id, before: items.at(-2)?.type, enabled: items.at(-1)?.enabled }
  })
  const protect = (deletionProtected: boolean) => appWindow.evaluate(([id, deletionProtected]) => (
    (window as unknown as { hronaut: HronautApi }).hronaut.updateTabGroup(id, { deletionProtected })
  ), [id, deletionProtected] as const)

  await protect(true)
  await label.click({ button: 'right' })
  await expect.poll(deleteItem).toEqual({ last: 'delete-workspace', before: 'separator', enabled: false })
  await protect(false)
  await label.click({ button: 'right' })
  await expect.poll(deleteItem).toEqual({ last: 'delete-workspace', before: 'separator', enabled: true })
  await electronApp.evaluate(() => {
    const menu = (globalThis as typeof globalThis & { __workspaceMenu?: Electron.Menu }).__workspaceMenu
    ;(menu!.getMenuItemById('delete-workspace')!.click as unknown as () => void)()
  })
  await expect(label).toBeHidden()
  await appWindow.getByRole('button', { name: 'Undo: Workspace deleted' }).focus()
  await appWindow.keyboard.press('Enter')
  await expect(label).toBeVisible()
})
