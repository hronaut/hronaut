import { defineTool } from '../tool-definition.js'

export const browserScreenshotSave = defineTool({
  name: 'browser_screenshot_save',
  title: 'Save a screenshot to downloads',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'external-request',
  description: 'Save the viewport as a PNG in the download directory under a free name and return its filename, path, size and capture time, never the '
    + 'image. Takes an optional portable filename and maxWidth/maxHeight 64..7680; no full-page, element, clip, annotation or JPEG options. '
    + 'Captures larger than an 8K frame and PNGs over 64 MiB are refused; at most two saves at once. The file can hold anything the page shows.'
})
