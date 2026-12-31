import { defineTool } from '../tool-definition.js'

export const browserFileUpload = defineTool({
  name: 'browser_file_upload',
  title: 'Upload a file',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'external-request',
  destructive: true,
  description: 'Attach local files to a file input.'
})
