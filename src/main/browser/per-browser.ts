import type { Browser } from './browser.js'

/**
 * State one feature keeps for a browser. The feature's module declares it and is the only one to change it, so a new
 * feature adds no field to Browser, which holds only what several features share. It is made as the feature first asks
 * for it, and goes with the browser.
 */
export function perBrowser<State extends object>(create: (browser: Browser) => State): (browser: Browser) => State {
  const states = new WeakMap<Browser, State>()
  return (browser) => {
    let state = states.get(browser)
    if (!state) {
      state = create(browser)
      states.set(browser, state)
    }
    return state
  }
}
