import type { Locator } from '@playwright/test'
import type { HronautApi } from '../../src/shared/types.js'
import { expect, settleShellMotion, test } from './fixtures.js'

interface ControlStyle {
  appearance: string
  width: number
  height: number
  background: string
  border: string
  mark: string
  chevron: boolean
  paddingRight: number
  accent: string
  surface: string
}

/** How a control is drawn, with the theme's accent and raised surface resolved the same way. */
function readControl(control: Locator): Promise<ControlStyle> {
  return control.evaluate((element) => {
    const resolve = (value: string): string => {
      const probe = document.createElement('span')
      probe.style.backgroundColor = value
      document.body.append(probe)
      const color = getComputedStyle(probe).backgroundColor
      probe.remove()
      return color
    }
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return {
      appearance: style.appearance,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      background: style.backgroundColor,
      border: style.borderTopColor,
      mark: getComputedStyle(element, '::before').transform,
      chevron: style.backgroundImage.includes('linear-gradient'),
      paddingRight: Number.parseFloat(style.paddingRight),
      accent: resolve('var(--accent)'),
      surface: resolve('var(--surface-raised)')
    }
  })
}

async function expectThemedChoice(control: Locator, checked: boolean): Promise<void> {
  const style = await readControl(control)
  expect(style).toMatchObject({ appearance: 'none', width: 16, height: 16 })
  if (checked) {
    expect(style.background).toBe(style.accent)
    expect(style.border).toBe(style.accent)
    expect(style.mark).toBe('matrix(1, 0, 0, 1, 0, 0)')
  } else {
    expect(style.background).toBe(style.surface)
    expect(style.mark).toBe('matrix(0, 0, 0, 0, 0, 0)')
  }
}

async function expectThemedSelect(control: Locator): Promise<void> {
  const style = await readControl(control)
  expect(style.appearance).toBe('none')
  expect(style.chevron).toBe(true)
  expect(style.paddingRight).toBeGreaterThanOrEqual(28)
}

for (const theme of ['light', 'dark']) {
  test(`draws radio buttons, checkboxes and selects with the ${theme} theme`, async ({ appWindow }) => {
    await appWindow.evaluate(`window.hronautSettings.setTheme('${theme}')`)
    await expect(appWindow.locator('html')).toHaveAttribute('data-theme', theme)

    // Only a wallet's setup shows native radio buttons, so a pair of them stands in for it.
    await appWindow.evaluate(() => {
      for (const label of ['Chosen', 'Other']) {
        const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'themed-fixture', checked: label === 'Chosen' })
        radio.setAttribute('aria-label', label)
        document.body.append(radio)
      }
    })
    await settleShellMotion(appWindow)
    await expectThemedChoice(appWindow.getByRole('radio', { name: 'Chosen', exact: true }), true)
    await expectThemedChoice(appWindow.getByRole('radio', { name: 'Other', exact: true }), false)
    await appWindow.evaluate(() => { document.querySelectorAll('[name=themed-fixture]').forEach(radio => { radio.remove() }) })

    // Page tools belong to a website tab.
    await appWindow.evaluate(async () => {
      const api = (window as unknown as { hronaut: HronautApi }).hronaut
      await api.newTab({ url: 'data:text/html,<title>Controls fixture</title>', active: true })
    })
    await appWindow.getByRole('button', { name: 'Page tools' }).click()
    const dockPicker = appWindow.getByRole('combobox', { name: 'Dock page tools' })
    await expectThemedSelect(dockPicker)
    await dockPicker.selectOption('left')
    await expect(dockPicker).toHaveValue('left')

    await appWindow.getByRole('dialog', { name: 'Page tools' }).getByRole('button', { name: 'Open network monitor' }).click()
    const failures = appWindow.getByRole('dialog', { name: 'Network' }).getByRole('checkbox', { name: 'Failures only' })
    await settleShellMotion(appWindow)
    await expectThemedChoice(failures, false)
    // The native control still owns the state, keyboard and label.
    await failures.focus()
    await appWindow.keyboard.press('Space')
    await expect(failures).toBeChecked()
    await settleShellMotion(appWindow)
    await expectThemedChoice(failures, true)
  })
}
