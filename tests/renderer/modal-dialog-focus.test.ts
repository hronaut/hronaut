import { defineComponent, nextTick, ref, toRef } from 'vue'
import { render, screen } from '@testing-library/vue'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dialogGivesFocusBack, useModalDialogFocus } from '../../src/renderer/src/composables/useModalDialogFocus.js'

function deferred<Value>() {
  let resolve!: (value: Value) => void
  const promise = new Promise<Value>((next) => { resolve = next })
  return { promise, resolve }
}

const ModalHandoffHarness = defineComponent({
  setup() {
    const firstOpen = ref(false)
    const secondOpen = ref(false)
    const firstPanel = ref<HTMLElement | null>(null)
    const secondPanel = ref<HTMLElement | null>(null)
    useModalDialogFocus({ open: firstOpen, panel: firstPanel })
    useModalDialogFocus({ open: secondOpen, panel: secondPanel })

    function openFirst(): void {
      firstOpen.value = true
    }

    function handoff(): void {
      firstOpen.value = false
      secondOpen.value = true
    }

    function closeSecond(): void {
      secondOpen.value = false
    }

    return { firstOpen, secondOpen, firstPanel, secondPanel, openFirst, handoff, closeSecond }
  },
  template: `
    <button type="button" @click="openFirst">Open first</button>
    <section v-if="firstOpen" ref="firstPanel" role="dialog" aria-modal="true" aria-label="First" tabindex="-1">
      <button type="button" @click="handoff">Open second</button>
    </section>
    <section v-if="secondOpen" ref="secondPanel" role="dialog" aria-modal="true" aria-label="Second" tabindex="-1">
      <button type="button" @click="closeSecond">Close second</button>
    </section>
  `
})

const ModalTrapHarness = defineComponent({
  setup() {
    const open = ref(false)
    const panel = ref<HTMLElement | null>(null)
    useModalDialogFocus({ open, panel })
    return { open, panel }
  },
  template: `
    <button type="button" @click="open = true">Open dialog</button>
    <button type="button">Background action</button>
    <section v-if="open" ref="panel" role="dialog" aria-modal="true" aria-label="Focus trap" tabindex="-1">
      <button type="button">First action</button>
      <button type="button" disabled>Disabled action</button>
      <button type="button">Last action</button>
    </section>
  `
})

const BackgroundModalHarness = defineComponent({
  setup() {
    const open = ref(true)
    const panel = ref<HTMLElement | null>(null)
    useModalDialogFocus({ open, panel })
    return { open, panel }
  },
  template: `
    <section v-if="open" ref="panel" role="dialog" aria-modal="true" aria-label="Background modal" tabindex="-1">
      <button type="button">Review</button>
      <button type="button" @click="open = false">Close background modal</button>
    </section>
  `
})

const ModalFromFieldHarness = defineComponent({
  props: { open: { type: Boolean, required: true } },
  setup(props) {
    const panel = ref<HTMLElement | null>(null)
    useModalDialogFocus({ open: toRef(props, 'open'), panel })
    return { panel }
  },
  template: `
    <section v-if="open" ref="panel" role="dialog" aria-modal="true" aria-label="From the field" tabindex="-1"></section>
  `
})

describe('modal dialog focus lifecycle', () => {
  afterEach(() => vi.restoreAllMocks())

  it('says it is giving the focus back only while the control that had it takes it from a closed dialog', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const field = document.createElement('input')
    document.body.append(field)
    const givenBack: boolean[] = []
    try {
      field.addEventListener('focus', () => givenBack.push(dialogGivesFocusBack()))
      field.focus()
      expect(givenBack).toEqual([false])
      const trap = render(ModalFromFieldHarness, { props: { open: false } })
      await trap.rerender({ open: true })
      await vi.waitFor(() => expect(screen.getByRole('dialog', { name: 'From the field' })).toHaveFocus())
      await trap.rerender({ open: false })
      await vi.waitFor(() => expect(field).toHaveFocus())
      expect(givenBack).toEqual([false, true])
      expect(dialogGivesFocusBack()).toBe(false)
      trap.unmount()
    } finally {
      field.remove()
    }
  })

  it('returns focus to a visible fallback when the opener was removed', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const user = userEvent.setup()
    const view = render(defineComponent({
      setup() {
        const open = ref(false)
        const panel = ref<HTMLElement | null>(null)
        const fallback = ref<HTMLElement | null>(null)
        const openerPresent = ref(true)
        useModalDialogFocus({ open, panel, returnFocusFallback: () => fallback.value })
        return { open, panel, fallback, openerPresent }
      },
      template: `
        <button ref="fallback">Settings</button>
        <button v-if="openerPresent" @click="open = true; openerPresent = false">Read updates</button>
        <section v-if="open" ref="panel" role="dialog" tabindex="-1">
          <button @click="open = false">Close reader</button>
        </section>
      `
    }))
    await user.click(screen.getByRole('button', { name: 'Read updates' }))
    await user.click(screen.getByRole('button', { name: 'Close reader' }))
    await nextTick()
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus()
    view.unmount()
  })

  it('returns focus to the folded tab rail Home button when the opener folded away with the rail', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const user = userEvent.setup()
    const view = render(defineComponent({
      setup() {
        const open = ref(false)
        const folded = ref(false)
        const panel = ref<HTMLElement | null>(null)
        useModalDialogFocus({ open, panel })
        return { open, folded, panel }
      },
      // Opening a dialog moves focus out of an unpinned rail, which then folds and hides its search button.
      template: `
        <div class="topbar" :class="{ 'rail-collapsed': folded }">
          <button class="app-home-button">Open Hronaut Home</button>
          <button :style="folded ? 'display: none' : undefined" @click="open = true; folded = true">Search tabs</button>
          <button>Workspace</button>
        </div>
        <section v-if="open" ref="panel" role="dialog" tabindex="-1">
          <button @click="open = false">Close search</button>
        </section>
      `
    }))
    await user.click(screen.getByRole('button', { name: 'Search tabs' }))
    await user.click(screen.getByRole('button', { name: 'Close search' }))
    await nextTick()
    expect(screen.getByRole('button', { name: 'Open Hronaut Home' })).toHaveFocus()
    view.unmount()
  })

  it('keeps returning focus to a visible opener in the tab rail', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const user = userEvent.setup()
    const view = render(defineComponent({
      setup() {
        const open = ref(false)
        const panel = ref<HTMLElement | null>(null)
        useModalDialogFocus({ open, panel })
        return { open, panel }
      },
      template: `
        <div class="topbar rail-collapsed">
          <button class="app-home-button">Open Hronaut Home</button>
          <button @click="open = true">Create workspace</button>
        </div>
        <section v-if="open" ref="panel" role="dialog" tabindex="-1">
          <button @click="open = false">Close editor</button>
        </section>
      `
    }))
    await user.click(screen.getByRole('button', { name: 'Create workspace' }))
    await user.click(screen.getByRole('button', { name: 'Close editor' }))
    await nextTick()
    expect(screen.getByRole('button', { name: 'Create workspace' })).toHaveFocus()
    view.unmount()
  })

  it('does not claim input focus when an automatic modal opens while Hronaut is inactive', async () => {
    const background = document.createElement('button')
    background.textContent = 'External focus owner'
    document.body.append(background)
    background.focus()
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)

    const view = render(BackgroundModalHarness)
    const dialog = await screen.findByRole('dialog', { name: 'Background modal' })
    await nextTick()

    expect(dialog).not.toHaveFocus()
    expect(background).toHaveFocus()
    view.unmount()
    background.remove()
  })

  it('moves focus into an automatic modal when the inactive Hronaut window is reactivated', async () => {
    const background = document.createElement('input')
    background.setAttribute('aria-label', 'Hidden settings field')
    document.body.append(background)
    background.focus()
    let windowFocused = false
    const isWindowFocused = vi.fn(async () => windowFocused)
    Object.defineProperty(window, 'hronautShell', {
      configurable: true,
      value: { isWindowFocused }
    })

    const view = render(BackgroundModalHarness)
    try {
      const dialog = await screen.findByRole('dialog', { name: 'Background modal' })
      await vi.waitFor(() => expect(isWindowFocused).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(background).toHaveFocus()
      windowFocused = true
      window.dispatchEvent(new FocusEvent('focus'))

      await vi.waitFor(() => expect(dialog).toHaveFocus())
      await userEvent.setup().keyboard('not hidden')
      expect(background).toHaveValue('')
    } finally {
      view.unmount()
      Reflect.deleteProperty(window, 'hronautShell')
      background.remove()
    }
  })

  it('does not claim input focus when Hronaut becomes inactive while a modal is opening', async () => {
    const initialFocus = deferred<boolean>()
    const isWindowFocused = vi.fn()
      .mockImplementationOnce(() => initialFocus.promise)
      .mockResolvedValueOnce(false)
    Object.defineProperty(window, 'hronautShell', {
      configurable: true,
      value: { isWindowFocused }
    })

    const view = render(BackgroundModalHarness)
    try {
      const dialog = await screen.findByRole('dialog', { name: 'Background modal' })
      const focus = vi.spyOn(dialog, 'focus')

      await vi.waitFor(() => expect(isWindowFocused).toHaveBeenCalledOnce())
      initialFocus.resolve(true)
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(focus).not.toHaveBeenCalled()
      expect(isWindowFocused).toHaveBeenCalledTimes(2)
    } finally {
      view.unmount()
      Reflect.deleteProperty(window, 'hronautShell')
    }
  })

  it('does not restore stale Hronaut focus when an automatic modal closes in the background', async () => {
    const background = document.createElement('button')
    background.textContent = 'Previous Hronaut focus owner'
    document.body.append(background)
    background.focus()
    const restoreFocus = vi.spyOn(background, 'focus')
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)

    render(BackgroundModalHarness)
    const close = await screen.findByRole('button', { name: 'Close background modal' })
    close.click()
    await nextTick()
    await nextTick()

    expect(screen.queryByRole('dialog', { name: 'Background modal' })).not.toBeInTheDocument()
    expect(restoreFocus).not.toHaveBeenCalled()
    background.remove()
  })

  it('preserves a newer focus choice while modal-close focus restoration awaits IPC', async () => {
    const original = document.createElement('button')
    const newer = document.createElement('button')
    original.textContent = 'Original focus'
    newer.textContent = 'New focus'
    document.body.append(original, newer)
    original.focus()
    const isWindowFocused = vi.fn().mockResolvedValue(true)
    Object.defineProperty(window, 'hronautShell', { configurable: true, value: { isWindowFocused } })
    const view = render(BackgroundModalHarness)
    try {
      await vi.waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
      const pending = deferred<boolean>()
      isWindowFocused.mockImplementationOnce(() => pending.promise)
      screen.getByRole('button', { name: 'Close background modal' }).click()
      await nextTick()
      await nextTick()
      newer.focus()
      pending.resolve(true)
      await pending.promise
      await nextTick()
      await nextTick()
      expect(newer).toHaveFocus()
    } finally {
      view.unmount()
      Reflect.deleteProperty(window, 'hronautShell')
      original.remove()
      newer.remove()
    }
  })

  it('fails closed when the native window-focus query is unavailable during modal cleanup', async () => {
    const background = document.createElement('button')
    background.textContent = 'Previous Hronaut focus owner'
    document.body.append(background)
    background.focus()
    const restoreFocus = vi.spyOn(background, 'focus')
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const isWindowFocused = vi.fn().mockRejectedValue(new Error('focus IPC unavailable'))
    Object.defineProperty(window, 'hronautShell', {
      configurable: true,
      value: { isWindowFocused }
    })

    try {
      render(BackgroundModalHarness)
      const close = await screen.findByRole('button', { name: 'Close background modal' })
      close.click()
      await nextTick()
      await vi.waitFor(() => expect(isWindowFocused).toHaveBeenCalledTimes(2))
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(screen.queryByRole('dialog', { name: 'Background modal' })).not.toBeInTheDocument()
      expect(restoreFocus).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(window, 'hronautShell')
      background.remove()
    }
  })

  it('includes native disclosure summaries in the modal keyboard loop', async () => {
    const user = userEvent.setup()
    const view = render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = screen.getByRole('dialog', { name: 'Focus trap' })
    const disclosure = document.createElement('details')
    disclosure.innerHTML = '<summary>Raw request details</summary><pre>Synthetic request</pre>'
    dialog.prepend(disclosure)
    const summary = disclosure.querySelector('summary')!
    const first = screen.getByRole('button', { name: 'First action' })
    const last = screen.getByRole('button', { name: 'Last action' })

    dialog.focus()
    await user.tab()
    expect(summary).toHaveFocus()
    first.focus()
    await user.tab({ shift: true })
    expect(summary).toHaveFocus()
    await user.tab({ shift: true })
    expect(last).toHaveFocus()
    await user.tab()
    expect(summary).toHaveFocus()
    view.unmount()
  })

  it('wraps keyboard focus inside the active modal and redirects escaped focus', async () => {
    const user = userEvent.setup()
    render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = await screen.findByRole('dialog', { name: 'Focus trap' })
    const first = screen.getByRole('button', { name: 'First action' })
    const last = screen.getByRole('button', { name: 'Last action' })
    const background = screen.getByRole('button', { name: 'Background action' })

    await nextTick()
    expect(dialog).toHaveFocus()
    await user.tab({ shift: true })
    expect(last).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()
    background.focus()
    expect(dialog.contains(document.activeElement)).toBe(true)
  })

  it('includes explicitly visible descendants while excluding inherited hidden and collapsed controls', async () => {
    const user = userEvent.setup()
    render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = screen.getByRole('dialog', { name: 'Focus trap' })
    dialog.insertAdjacentHTML('beforeend', `
      <div style="visibility:hidden">
        <button data-testid="visible-override" style="visibility:visible">Visible override</button>
        <button>Inherited hidden</button>
      </div>
      <button style="visibility:collapse">Collapsed action</button>
      <div style="display:none"><button style="visibility:visible">Display hidden</button></div>
    `)
    const first = screen.getByRole('button', { name: 'First action' })
    first.focus()
    await user.tab({ shift: true })
    expect(screen.getByTestId('visible-override')).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()
  })

  it('wraps to a collapsed disclosure summary instead of its hidden controls', async () => {
    const user = userEvent.setup()
    render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = screen.getByRole('dialog', { name: 'Focus trap' })
    dialog.insertAdjacentHTML('beforeend', `
      <details>
        <summary>Advanced actions</summary>
        <button type="button">Hidden action</button>
        <details open><summary>Nested actions</summary><button>Nested action</button></details>
      </details>
    `)
    const disclosure = dialog.querySelector('details')!
    const summary = disclosure.querySelector('summary')!
    const first = screen.getByRole('button', { name: 'First action' })

    first.focus()
    await user.tab({ shift: true })
    expect(summary).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()

    disclosure.open = true
    first.focus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Nested action' })).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()
  })

  it('keeps controls in the first summary available but excludes a second summary', async () => {
    const user = userEvent.setup()
    render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = screen.getByRole('dialog', { name: 'Focus trap' })
    dialog.insertAdjacentHTML('beforeend', `
      <details>
        <summary>Advanced actions <button type="button">Summary action</button></summary>
        <summary tabindex="0">Hidden second summary</summary>
        <button type="button">Hidden action</button>
      </details>
    `)
    const first = screen.getByRole('button', { name: 'First action' })
    first.focus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Summary action' })).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()
  })

  it.each([
    '<fieldset disabled><button type="button">Unavailable</button></fieldset>',
    '<button type="button" disabled tabindex="0">Unavailable</button>'
  ])('skips disabled controls when wrapping modal focus: %s', async (markup) => {
    const user = userEvent.setup()
    render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = await screen.findByRole('dialog', { name: 'Focus trap' })
    dialog.insertAdjacentHTML('afterbegin', markup)
    dialog.insertAdjacentHTML('beforeend', markup)
    const first = screen.getByRole('button', { name: 'First action' })
    const last = screen.getByRole('button', { name: 'Last action' })

    dialog.focus()
    await user.tab()
    expect(first).toHaveFocus()
    await user.tab({ shift: true })
    expect(last).toHaveFocus()
    await user.tab()
    expect(first).toHaveFocus()
  })

  it('keeps the first legend control available in a disabled fieldset', async () => {
    const user = userEvent.setup()
    render(ModalTrapHarness)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const dialog = await screen.findByRole('dialog', { name: 'Focus trap' })
    dialog.insertAdjacentHTML('afterbegin', `
      <fieldset disabled>
        <legend><button type="button">Enable group</button></legend>
        <button type="button">Unavailable</button>
      </fieldset>
    `)
    dialog.focus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Enable group' })).toHaveFocus()
  })

  it('preserves the original focus target across a modal handoff', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const user = userEvent.setup()
    render(ModalHandoffHarness)
    const trigger = screen.getByRole('button', { name: 'Open first' })

    await user.click(trigger)
    const first = await screen.findByRole('dialog', { name: 'First' })
    await nextTick()
    expect(first).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Open second' }))
    const second = await screen.findByRole('dialog', { name: 'Second' })
    await nextTick()
    expect(second).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Close second' }))
    await nextTick()
    expect(trigger).toHaveFocus()
  })

  it('returns focus to the opener while the closed dialog is still playing its exit', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    const user = userEvent.setup()
    render(defineComponent({
      setup() {
        const open = ref(false)
        const panel = ref<HTMLElement | null>(null)
        useModalDialogFocus({ open, panel })
        // The exit never ends here, so the closed dialog stays in the document after its ref is cleared.
        const keepLeaving = (_element: Element, _done: () => void): void => undefined
        return { open, panel, keepLeaving }
      },
      template: `
        <button type="button" @click="open = true">Open leaving dialog</button>
        <Transition :css="false" @leave="keepLeaving">
          <section v-if="open" ref="panel" role="dialog" aria-modal="true" aria-label="Leaving" tabindex="-1">
            <button type="button" @keydown.escape="open = false">Inside</button>
          </section>
        </Transition>
      `
    }), { global: { stubs: { transition: false } } })
    const trigger = screen.getByRole('button', { name: 'Open leaving dialog' })

    await user.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Leaving' })
    screen.getByRole('button', { name: 'Inside' }).focus()
    await user.keyboard('{Escape}')
    await nextTick()
    await nextTick()
    expect(dialog).toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
