import { defineTool } from '../tool-definition.js'

export const browserFileDrop = defineTool({
  name: 'browser_file_drop',
  title: 'Drop local files onto the page',
  category: 'Interaction',
  toolSet: 'qa',
  access: 'external-request',
  destructive: true,
  description: 'Drop 1 to 20 local files onto one page element, as if dragged from the file manager, for drop zones without a file input; use '
    + 'browser_file_upload for file inputs. Target it by a selector matching only it (drop zones rarely get a ref) or a ref: in the top-level '
    + 'page, not a frame or shadow root, visible and uncovered at its center. Paths are absolute, to readable regular files, each named once. '
    + 'Pages at a visual viewport scale other than 1 are refused. The page gets trusted dragenter and dragover events, and the drop only when a '
    + 'dragover handler accepted them. Returns DROPPED (with whether the drop handler called preventDefault()), NOT_ACCEPTED or '
    + 'DROP_UNCONFIRMED, never paths or contents. A page may upload the files at once, and a drop is no proof that it read them, so check it '
    + 'afterwards.'
})
