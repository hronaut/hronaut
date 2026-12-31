import { defineTool } from '../tool-definition.js'

export const browserAudio = defineTool({
  name: 'browser_audio',
  title: 'Control tab audio',
  category: 'Interaction',
  toolSet: 'complete',
  access: 'browser-state',
  idempotent: true,
  description: 'Mute or unmute one browser tab without changing site-wide sound permissions.'
})
