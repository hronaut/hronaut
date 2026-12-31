import { defineTool } from '../tool-definition.js'

export const browserWheel = defineTool({
  name: 'browser_wheel',
  title: 'Send one wheel gesture to an unlocked page',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'interact',
  destructive: true,
  description: 'Send one native wheel event at viewport CSS x/y, for pages that read the wheel; use browser_scroll for ordinary scrolling. Both deltaX '
    + 'and deltaY are required, each within -1000..1000 and at least one nonzero. Needs the active, visible, explicitly unlocked page without '
    + 'child frames, outside split view, at default zoom, no emulation and display scale 1; with Hronaut in the tray or minimized any awake tab '
    + 'works. No modifiers, refs or selectors. The result acknowledges dispatch only, not that the page scrolled.'
})
