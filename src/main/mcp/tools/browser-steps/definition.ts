import { defineTool } from '../tool-definition.js'

export const browserSteps = defineTool({
  name: 'browser_steps',
  title: 'Run several page steps',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Run 1 to 20 steps in order on one tab in one call when you already know the sequence: click, type, select, press, fill_form, hover and '
    + 'wait work as browser_click (exact-element click), browser_type, browser_select (one value), browser_press, browser_fill_form, '
    + 'browser_hover and browser_wait do; a wait without a condition waits for the page to load. Stops at the first failing step with status '
    + 'STOPPED, failedStep, detail and the earlier results; steps done are not undone, so read the page and never replay the whole call. It goes '
    + 'on after its own steps open another page of the same site, not another site. Refs come from the snapshot before the call; after a page '
    + 'change use selectors.'
})
