import { defineTool } from '../tool-definition.js'

export const browserPdfSave = defineTool({
  name: 'browser_pdf_save',
  title: 'Save the page as PDF',
  category: 'Inspection',
  toolSet: 'complete',
  access: 'external-request',
  description: 'Save the rendered page as a collision-safe PDF in the download directory, optionally with heading bookmarks or the paper size from the '
    + 'page\'s CSS.'
})
