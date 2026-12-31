import { defineTool } from '../tool-definition.js'

export const browserUserAttention = defineTool({
  name: 'browser_user_attention',
  title: 'Wait for human attention resolution',
  category: 'Session',
  toolSet: 'essentials',
  access: 'read',
  description: 'Check, or wait up to 60000 ms for, an attention request in your workspace. Only the person resolves it; acknowledging or dismissing does '
    + 'not. Skipped means the person chose Skip: go on without them, and do not ask again for the same step. Timeout, supersession, expiry (24 '
    + 'hours or a restart) and a closed target are reported separately. A resolution never approves another action. A resolved request with a '
    + 'tab also returns its page: address, title, hand-back note and a snapshot.'
})
