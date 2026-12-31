import { defineTool } from '../tool-definition.js'

export const browserFixedDate = defineTool({
  name: 'browser_fixed_date',
  title: 'Stage a fixed Date for one tab',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { status: 'read' },
  description: 'Stage, check or reset a fixed current Date for one tab\'s top-level documents of its current HTTP(S) origin, for date-boundary checks '
    + 'such as today in a date picker or an expiry banner. stage takes at (ISO 8601 with Z or a UTC offset) or epochMs and never reloads: it '
    + 'applies from the next load within the origin, before the first script, so reload next, then check status. Date.now(), new Date() and '
    + 'Date() return the instant; explicit dates, timers, performance.now, Intl without a date, Temporal.Now, workers, frames, other tabs, the '
    + 'native date picker and the server keep real time. The clock never advances, so debounces and elapsed-time labels can stall: reset when '
    + 'done. A document that has the fixed Date keeps it until it reloads (reloadRequired). One instant per tab, in memory. Another origin, an '
    + 'expired write lease, a change of control or capability, or human input on the page disarms it (status disarmed with a reason). '
    + 'currentDocument says fixed, native or unknown.'
})
