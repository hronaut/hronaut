import { defineTool } from '../tool-definition.js'

export const browserNetworkReplay = defineTool({
  name: 'browser_network_replay',
  title: 'Replay a network request',
  category: 'Interaction',
  toolSet: 'complete',
  access: 'network',
  destructive: true,
  description: 'Replay one retained XMLHttpRequest inside its original tab and session without exposing its original credentials, headers, or body. GET '
    + 'and HEAD replay directly; every other method requires confirmSideEffects: true because it can repeat writes or other side effects.'
})
