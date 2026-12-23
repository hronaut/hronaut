import { DelayedSave } from '../../file-saves.js'
import { perBrowser } from '../per-browser.js'
import { persistedState } from './persisted-state.js'

/** Saves the tabs once changes to them stop coming. */
export const tabsSaveOf = perBrowser((browser) => new DelayedSave({
  save: () => browser.store.save(() => persistedState(browser)),
  delayMs: 250,
  untilQuiet: true,
  onError: (error) => console.error('[browser] Failed to persist tabs:', error)
}))
