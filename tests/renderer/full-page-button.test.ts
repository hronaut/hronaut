import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import FullPageButton from '../../src/renderer/src/components/FullPageButton.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const width = window.innerWidth
afterEach(() => { window.innerWidth = width })

function button(options: { window: number, active?: boolean, fullScreen?: boolean }) {
  window.innerWidth = options.window
  const view = {
    active: ref(options.active === true || options.fullScreen === true),
    fullScreen: ref(options.fullScreen === true),
    toggle: vi.fn(() => true),
    toggleFullScreen: vi.fn()
  }
  return { view, wrapper: mount(FullPageButton, { props: { view: view as never, railWidth: 280 } }) }
}

it('offers full screen where the toolbar has room, and always the way out', async () => {
  const wide = button({ window: 1320 })
  await wide.wrapper.get('button').trigger('click')
  expect(wide.view.toggleFullScreen).toHaveBeenCalledOnce()
  // A window that narrows gives the address the button's room.
  window.innerWidth = 1319
  window.dispatchEvent(new Event('resize'))
  await wide.wrapper.vm.$nextTick()
  expect(wide.wrapper.find('button').exists()).toBe(false)
  wide.wrapper.unmount()
  const narrow = button({ window: 800, fullScreen: true })
  expect(narrow.wrapper.get('button').attributes('aria-label')).toBe('shell.fullPage.exitFullScreen')
  narrow.wrapper.unmount()
})

it('leaves the full-page view in a window that is not in full screen', async () => {
  const { view, wrapper } = button({ window: 800, active: true })
  await wrapper.get('button').trigger('click')
  expect(view.toggle).toHaveBeenCalledOnce()
  expect(view.toggleFullScreen).not.toHaveBeenCalled()
  wrapper.unmount()
})
