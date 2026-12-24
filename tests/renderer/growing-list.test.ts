import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useGrowingList } from '../../src/renderer/src/composables/useGrowingList.js'

afterEach(() => { vi.unstubAllGlobals() })

describe('a long list in a panel', () => {
  it('shows its start, grows as its end nears, and starts over as another list', async () => {
    let reachEnd = (): void => undefined
    const disconnect = vi.fn()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(report: (entries: Array<{ isIntersecting: boolean }>) => void) { reachEnd = () => report([{ isIntersecting: true }]) }
      observe = vi.fn()
      disconnect = disconnect
    })
    const rows = ref(Array.from({ length: 300 }, (_, row) => row))
    const query = ref('')
    const needed = ref(-1)
    const list = mount(defineComponent(() => {
      const { shown, more, end } = useGrowingList(rows, [query], () => needed.value)
      return () => h('div', [...shown.value.map(row => h('p', { key: row }, row)), more.value ? h('i', { ref: end }) : null])
    }))
    const count = (): number => list.findAll('p').length
    expect(count()).toBe(60)
    await nextTick()
    reachEnd()
    await nextTick()
    expect(count()).toBe(180)
    rows.value = rows.value.slice(1)
    await nextTick()
    expect(count()).toBe(180)
    reachEnd()
    await nextTick()
    expect(count()).toBe(299)
    expect(list.find('i').exists()).toBe(false)
    query.value = 'a'
    await nextTick()
    expect(count()).toBe(60)
    needed.value = 99
    await nextTick()
    expect(count()).toBe(100)
    list.unmount()
    expect(disconnect).toHaveBeenCalled()
  })
})
