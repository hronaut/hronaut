import { defineTool } from '../tool-definition.js'

export const browserInsertText = defineTool({
  name: 'browser_insert_text',
  title: 'Insert text at the caret',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'interact',
  destructive: true,
  description: 'Insert 1 to 4096 characters (UTF-16 code units) at the caret of a focused editor, or in place of its selection, keeping the rest: for '
    + 'continuing a draft, replacing a selected word, rich-text editors, emoji and non-Latin scripts. Target it by ref or a selector matching '
    + 'only it: a text, search, URL, telephone, email or password input, a textarea or a contenteditable host in the top-level page (no frame or '
    + 'shadow root), visible, writable and focused with the caret inside; click it with browser_click first. \\n makes a line break and tabs are '
    + 'allowed, but not in single-line inputs; no other control characters. Text a maxlength would cut is refused. The page gets trusted '
    + 'beforeinput, textInput and input events, no key events. Returns INSERTED, NOT_ACCEPTED (the editor cancelled or ignored it), BLOCKED '
    + '(focus moved elsewhere) or UNCONFIRMED (read the editor before retrying), never the text. Use browser_type to replace a field value, '
    + 'browser_press for keys.'
})
