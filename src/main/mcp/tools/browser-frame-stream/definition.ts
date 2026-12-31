import { defineTool } from '../tool-definition.js'

export const browserFrameStream = defineTool({
  name: 'browser_frame_stream',
  title: 'Stream low-resolution page frames',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { read: 'read' },
  description: 'Watch one page change live, for games and animations, without a screenshot per step. start begins a JPEG screencast of the page (maxWidth '
    + '64..1280, default 640; maxHeight 64..720, default 360; quality 1..100, default 60; everyNthFrame 1..10; bufferFrames 1..30, default 10) '
    + 'and returns cursor 0. read returns up to maxFrames (1..4, default 1) of the newest frames after the cursor given as after, waiting up to '
    + 'waitMs (0..2000) for one; each has a sequence and epochMs, on the clock of browser_key_sequence startEpochMs; skipped counts the newer '
    + 'frames left out. stop ends it. A still page sends no frames, and one the person does not see draws until 5 s after a call on it. The '
    + 'stream ends after 60 s without a read, on tab close and on a restart. Never wakes or selects a tab.'
})
