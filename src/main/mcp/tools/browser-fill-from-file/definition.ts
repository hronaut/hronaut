import { defineTool } from '../tool-definition.js'

export const browserFillFromFile = defineTool({
  name: 'browser_fill_from_file',
  title: 'Fill a field from a text file',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'external-request',
  destructive: true,
  description: 'Replace the value of one plain text input or textarea with the whole text of a local UTF-8 file of at most 64 KiB, so long or exact text '
    + 'need not be repeated in the call. Takes an absolute path, the expectedOrigin the page must be at, optionally the file\'s sha256, and a '
    + 'ref or a selector matching only the field: input type=text or a textarea in the top-level page, enabled, writable and visible. Refused '
    + 'before anything is written: a missing, empty, larger, changing, non-UTF-8 or mismatched file, carriage returns, line breaks for a text '
    + 'input, text longer than maxlength, a loading page and any other origin. The text is never trimmed; a byte order mark is dropped. Fires '
    + 'input and change as browser_type does, then compares the field: MATCHED, MISMATCH (the page changed it; with fieldCharacters) or '
    + 'UNCONFIRMED (read the field before retrying), never the text or the path. Never submits. Requires the external-request capability.'
})
