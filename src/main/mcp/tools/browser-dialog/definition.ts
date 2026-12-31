import { defineTool } from '../tool-definition.js'

export const browserDialog = defineTool({
  name: 'browser_dialog',
  title: 'Handle a page dialog',
  category: 'Interaction',
  toolSet: 'essentials',
  access: 'interact',
  destructive: true,
  description: 'Accept or dismiss an open JavaScript alert or confirmation. Pass the dialogId you read so a dialog the page shows after it is not '
    + 'answered.'
})
