import { defineTool } from '../tool-definition.js'

export const browserRepro = defineTool({
  name: 'browser_repro',
  title: 'Record a reproduction',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'browser-state',
  actionAccess: { get: 'read' },
  destructive: true,
  description: 'Start, inspect, stop, clear or export a timeline of what the person does in one tab, to reproduce a bug. Typed form values are never '
    + 'recorded; Playwright exports need explicit safe test inputs. While active, get returns checkpointContext, and action=checkpoint adds an '
    + 'intended result: checkpoint {context, selector, condition: visible|hidden|text|checked|unchecked|count, reviewed:true}, with text only '
    + 'for text (max 240 characters) and count only for count (0–500). Targets are unique light-DOM elements; checked and unchecked take native '
    + 'checkboxes and radios. count takes tag selectors with optional :nth-of-type(N) and > combinators, such as ul > li, counts hidden elements '
    + 'too, and refuses matches that are form controls, frames or editable. Or checkpoint {context, condition:urlPath, path, reviewed:true} '
    + 'compares the address\'s path alone (max 2048 characters). Give only text and paths the person approved, never copied private ones. '
    + 'observedMatch is stored apart from the intended result and proves no business success. Read a fresh context after navigation or a control '
    + 'change.'
})
