import { defineTool } from '../tool-definition.js'

export const browserContinuity = defineTool({
  name: 'browser_continuity',
  title: 'Review workspace continuity',
  category: 'Session',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { status: 'read' },
  openWorld: false,
  description: 'Create a continuity checkpoint, inspect what changed after a pause or reconnect, or reconcile an exact fresh review. Review handles '
    + 'expire after 30 seconds; read status again before confirming. A checkpoint\'s optional markerSelector (at most 256 bytes) must match '
    + 'exactly one element with at most 512 bytes of text, which is compared privately and never returned; a checkpoint without it removes the '
    + 'marker check. Reconciling replays no tool and resolves no unknown side effect: an acknowledged unknown outcome stays WARN with '
    + 'priorOutcomeAcknowledged true, so recheck before deciding. A later interruption needs review again. After reconnecting, resume the '
    + 'workspace first.'
})
