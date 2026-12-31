import { defineTool } from '../tool-definition.js'

export const browserVideo = defineTool({
  name: 'browser_video',
  title: 'Record and edit a tab video',
  category: 'Inspection',
  toolSet: 'essentials',
  access: 'browser-state',
  actionAccess: { get: 'read', inspect: 'read', export: 'external-request', 'import-audio': 'external-request' },
  description: 'Record one tab, also in the background, edit the recording and export a local WebM. start only on purpose: it captures the page\'s '
    + 'pixels, including sensitive data; there is no page or microphone audio. Limits: two minutes, 1920x1080, 30 fps, 256 MiB, three recordings '
    + 'kept in memory until cleared or their tab closes. Same-origin navigation continues; keep the viewport size. Sleep, an overlay over a '
    + 'shown tab, lost authority or a long frame gap pauses capture until you resume. Stop before edit, render, export or inspect. edit replaces '
    + 'each array you pass. Annotations, clips and cameras use source milliseconds and 0..1 viewport coordinates; use short copy and one callout '
    + 'per step. audio uses output milliseconds and asset ids from get (built-in, or a WAV added with import-audio). get returns metadata; its '
    + 'timing pairs observedAtMs with sourceTimeMs for one recordingId and revision, which pauses, edits and stop revise. inspect needs '
    + 'recordingId, expectedRevision, startMs, endMs and maxFrames, and returns one numbered PNG sheet of the unedited frames with their '
    + 'timestamps; one runs at a time. export returns a local path and never overwrites a file.'
})
