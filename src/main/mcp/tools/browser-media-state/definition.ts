import { defineTool } from '../tool-definition.js'

export const browserMediaState = defineTool({
  name: 'browser_media_state',
  title: 'Inspect native media element state',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'read',
  description: 'Read the native state of one top-level light-DOM audio or video, hidden audio included, by a unique selector (no refs) in an already '
    + 'active tab: paused/ended/seeking/muted, volume, playbackRate, currentTime, finite/unknown/infinite duration, readyState, networkState and '
    + 'native error code or null. No source URLs, error messages or content. Does not play, seek, focus or wake anything. It does not prove that '
    + 'sound is heard and does not diagnose blocked autoplay.'
})
