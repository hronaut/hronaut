import { DETACHABLE_PANEL_IDS, type DetachablePanelId } from '../../shared/types.js'

/** The panel this window shows on its own, or null in the main window. */
export function resolveDetachedPanelId(search: string): DetachablePanelId | null {
  const value = new URLSearchParams(search).get('hronautPanel')
  return value !== null && (DETACHABLE_PANEL_IDS as readonly string[]).includes(value)
    ? value as DetachablePanelId
    : null
}
