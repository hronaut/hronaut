import type { BrowserState, HronautApi } from '../../src/shared/types.js'
import { expect, test } from './fixtures.js'
import { answerEveryTrustedDialog, answeredTrustedDialogs } from './trusted-dialog-fixture.js'

test('asks before discarding workspace changes, and closes an unchanged editor at once', async ({ appWindow, electronApp }) => {
  const state = await appWindow.evaluate(() => (
    (window as unknown as { hronaut: HronautApi }).hronaut.createWorkspace({ name: 'Draft keeper', storage: 'scratch' })
  )) as BrowserState
  const id = state.mcpTabGroups.find(group => group.name === 'Draft keeper')!.id
  const show = (): Promise<void> => electronApp.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.getAllWindows()[0]!.webContents.send('browser:edit-tab-group', id)
  }, id)
  const editor = appWindow.getByRole('dialog', { name: 'Edit workspace', exact: true })
  const name = editor.getByLabel('Workspace name', { exact: true })

  await show()
  await expect(editor.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled()
  await answerEveryTrustedDialog(appWindow, 'Cancel')
  await appWindow.keyboard.press('Escape')
  await expect(editor).toBeHidden()
  expect(await answeredTrustedDialogs(appWindow)).toEqual([])

  await show()
  await name.fill('Unsaved name')
  // The change stays while you look at another tab.
  await editor.getByRole('tab', { name: 'Access', exact: true }).click()
  await expect(name).toBeHidden()
  await expect(editor.getByText('Unsaved changes', { exact: true })).toBeVisible()
  await appWindow.keyboard.press('Escape')
  await expect.poll(async () => (await answeredTrustedDialogs(appWindow)).length).toBe(1)
  await expect(editor).toBeVisible()
  await editor.getByRole('tab', { name: 'General', exact: true }).click()
  await expect(name).toHaveValue('Unsaved name')

  await answerEveryTrustedDialog(appWindow, 'OK')
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(editor).toBeHidden()
  await show()
  await expect(name).toHaveValue('Draft keeper')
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
