import { defineTool } from '../tool-definition.js'

export const browserHoldKey = defineTool({
  name: 'browser_hold_key',
  title: 'Hold one keyboard key briefly',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'interact',
  destructive: true,
  description: 'Hold one supported nonmodifier key for durationMs, an integer 1..5000: one raw key-down and one key-up, without text or auto-repeat. '
    + 'Needs the active, visible, awake page outside split view, without child frames, selections or Developer Tools; with Hronaut in the tray '
    + 'or minimized any awake tab works. Keeps human input locks and never selects, wakes or focuses. An uncertain down or release must not be '
    + 'replayed; an unconfirmed release blocks further holds on that page until it is closed. Use browser_press for ordinary keys and text.'
})
