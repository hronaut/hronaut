import { defineTool } from '../tool-definition.js'

export const browserScreenshot = defineTool({
  name: 'browser_screenshot',
  title: 'Capture a screenshot',
  category: 'Inspection',
  toolSet: 'essentials',
  access: 'browser-state',
  idempotent: true,
  description: 'Return the viewport, full page, an element or a rectangle as an image: by default a compact JPEG (a very tall full page in parts), with '
    + 'detail full a PNG at the page\'s own resolution; browser_screenshot_save writes one to a file. annotateRefs labels up to 50 current '
    + 'snapshot refs in a viewport image. For a plain viewport capture, trackChanges returns an observationId; ifChangedSince with that id '
    + 'returns UNCHANGED and no image when the pixels, page, scroll, zoom and options are the same. JPEG and downscaling can hide small changes.'
})
