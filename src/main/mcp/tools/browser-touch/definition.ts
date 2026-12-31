import { defineTool } from '../tool-definition.js'

export const browserTouch = defineTool({
  name: 'browser_touch',
  title: 'Tap or swipe with one finger on a touch-emulated page',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'interact',
  destructive: true,
  description: 'Send one single-finger gesture through native touch input: tap at viewport CSS x/y, or swipe in a straight line from x/y to endX/endY '
    + 'over durationMs (integer 50..2000, default 300). Turn touch emulation on first with browser_emulate viewport.touch. Needs the active, '
    + 'visible, unlocked, awake page without child frames, outside split view, at default zoom; with Hronaut in the tray or minimized any awake '
    + 'tab works. Points must be inside the viewport. No refs, selectors, multi-touch or modifiers. A pause, lock, navigation, emulation change '
    + 'or cancellation stops the gesture and lifts the finger with a touch cancel. The result acknowledges dispatch only, not how the page '
    + 'responded. This is Chromium\'s touch emulation, not a real device or Safari.'
})
