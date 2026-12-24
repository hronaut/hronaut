import { computed, onBeforeUnmount, ref, shallowRef, watch, type ComputedRef, type Ref, type WatchSource } from 'vue'

/** The rows a list shows first, more than any panel holds at once, and how many more come as its end nears. */
const FIRST_ROWS = 60
const MORE_ROWS = 120
/** How far below the visible rows the end of the list may come before more rows are added. */
const GROW_AHEAD_PX = 1_500

/**
 * Shows a long list from its start and adds rows as its end nears the view, by scrolling or with the keyboard, so that
 * thousands of rows neither hold up its panel as it opens nor each key typed in its search. `restart` names what makes
 * it another list, which starts over; a row added to or gone from the same list keeps what is shown. `needed` is a row
 * that has to be shown wherever it is, by its place in the list. The list ends with the element given to `end`.
 */
export function useGrowingList<Row>(rows: Ref<Row[]> | ComputedRef<Row[]>, restart: WatchSource[],
  needed: () => number = () => -1): { shown: ComputedRef<Row[]>; more: ComputedRef<boolean>; end: Ref<HTMLElement | null> } {
  const limit = ref(FIRST_ROWS)
  const end = shallowRef<HTMLElement | null>(null)
  const count = computed(() => Math.max(limit.value, needed() + 1))
  const shown = computed(() => rows.value.length > count.value ? rows.value.slice(0, count.value) : rows.value)
  const more = computed(() => rows.value.length > count.value)
  let observer: IntersectionObserver | undefined
  const stopRestart = watch(restart, () => { limit.value = FIRST_ROWS }, { flush: 'sync' })
  // Watched anew after each growth, as an end that stays near the view is reported once.
  const stopEnd = watch([end, count], () => {
    observer?.disconnect()
    observer = undefined
    if (!end.value) return
    observer = new IntersectionObserver((reports) => {
      if (reports.some(report => report.isIntersecting)) limit.value = count.value + MORE_ROWS
    }, { root: end.value.parentElement, rootMargin: `0px 0px ${GROW_AHEAD_PX}px 0px` })
    observer.observe(end.value)
  }, { flush: 'post' })
  onBeforeUnmount(() => {
    stopRestart()
    stopEnd()
    observer?.disconnect()
  })
  return { shown, more, end }
}
