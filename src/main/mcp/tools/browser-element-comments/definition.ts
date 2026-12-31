import { defineTool } from '../tool-definition.js'

export const browserElementComments = defineTool({
  name: 'browser_element_comments',
  title: 'Read and answer comments on page elements',
  category: 'Session',
  toolSet: 'essentials',
  access: 'browser-state',
  actionAccess: { list: 'read', wait: 'read' },
  openWorld: false,
  description: 'Read, wait for, answer and resolve the comments a person leaves on page elements for you: each has the element\'s selector and its '
    + 'page\'s address. Do what an open comment asks, then resolve it with a short answer; reply when you need to ask or explain. The person may '
    + 'write again, which opens it.'
})
