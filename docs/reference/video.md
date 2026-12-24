# Video recorder

Record, edit, and export a walkthrough of a page. Part of the [Hronaut reference](../../REFERENCE.md).

## Record product walkthroughs

Open **Page tools → Video recorder**, or use `browser_video` in any MCP tool set.
Recording is explicitly started for a specific HTTP(S) tab, including a background tab. It captures page
pixels (including any personal data on screen), without browser chrome or audio.
Use a demo account and review the result before sharing. Nothing is uploaded.

A recording samples the page 30 times a second at its own size, scaled down only to fit inside
1920 × 1080. While Hronaut shows the tab, a hidden page of Hronaut's own receives the tab's frames from
Chromium as they are drawn and encodes them as they come (H.264, or VP9 where the computer encodes no
H.264), so recording costs the main process no capture or encoding, and a recording stays small in
memory. That page is sandboxed, has no Node, preload or network, may capture only the recorded tab, and
goes away when the recording pauses or stops. A sample with nothing newly drawn repeats the last frame
and shares its bytes; a picture that stays is first encoded a few more times, which sharpens it. The
first frame is a copy of the page, and so are those of a tab Chromium does not draw or whose frames
have not started or have ended, when they are asked for again each second; copies are made at most
12 times a second, and the samples between them repeat the last one. Samples keep a fixed 30-a-second
cadence; one more than a sample late starts the cadence again instead of catching up in a burst. A
changed viewport pauses the recording, also on resume, which checks the page against the sizes the
recording started with. A frame drawn while the page loads or for a document it replaced, and a sample
while the page loads, add none, and the last frame never repeats for another document: a new document
that drew nothing since it loaded is copied. So a load that takes over three seconds pauses capture as
a gap, and a renderer that crashed pauses it at once.
Each recording is limited to two minutes and 256 MiB of encoded frames; at most three recordings
are retained and may capture concurrently. Exports encode VP9 at 10 Mbit/s and 30 frames a second. Each recording keeps its original tab and workspace. A stopped recording stays
open to edit, render, inspect and export after its tab moves to another site; a
paused one resumes only at its origin. Video control calls do not
trigger Follow agent; other tools retain their normal follow behavior without
retargeting the recording. Separate authorized agents can record separate
workspaces while the human uses another tab. Raw frames and rendered previews stay in memory and disappear
on discard, tab closure, workspace closure/archive, or application exit. Explicit
exports are saved in the configured download directory with collision-safe filenames; one exported from
Hronaut's own controls into a download directory Hronaut cannot write to asks where to save it instead,
and `browser_video` then reports its filename without the folder the person chose. An export may take
five minutes, or 300 ms a frame for a longer video, and ends at once if its encoder's renderer stops.

Keep each recording viewport at a fixed size. The source tab need not be selected
and Hronaut need not be visible: a tab behind another one, or recorded while Hronaut
is in the tray or minimized, is drawn out of sight for as long as it is recorded.
This remains bounded sampled video, not a guaranteed frame rate.
Same-origin navigation is supported; a frame spanning a navigation is discarded.
Resizing, loss of access, trusted UI covering a tab the window shows,
a frozen or sleeping page, or an unavailable renderer pauses capture. Active recordings
are protected from Memory Saver. System suspend pauses them without automatic
resume; recording during OS sleep is unsupported. A gap of more than three seconds
without usable frames pauses and trims the unsampled tail, rather than claiming
a healthy frozen video. Return
to the original origin and restore the viewport before resuming. Pause time is
excluded from the timeline. When agent control or its write lease changes, resume
requires a fresh authorized call. Explicit MCP session termination revokes its
recording authority. Merely closing an HTTP client locally or losing network
connectivity is not an observable session termination; a previously authorized
recording can continue within its two-minute limit until stopped or revoked.
Reading or exporting retained content requires
the original tab, workspace and origin. Website content has no access to the
recorder or encoder bridge.

`browser_video` accepts `workspaceId`, `tabId`, and one of:

- `start`, `pause`, `resume`, `stop`, `get`, `clear`: recording controls. Starting
  again requires clearing the old recording first. `get` returns bounded metadata.
  An action asked for while the recording takes its first frame, imports audio, renders
  or exports waits for that work and then applies to the recording as it is by then,
  rather than being refused; `get` and `clear` act at once, a cancelled call stops waiting,
  and an action whose recording is cleared or replaced meanwhile is cancelled.
- `edit`: after stopping, replace `annotations` and/or `clips`. Omitted arrays are
  preserved; `annotations: []` removes overlays. Annotation kinds are `text`,
  `callout`, `arrow`, `highlight`, `spotlight`, and `click`. Each uses source
  `startMs`/`endMs` and an optional hex accent `color`. Text and callouts require
  `text` (240 characters maximum). Arrows, highlights, spotlights and click markers
  require normalized viewport `x`/`y` (0–1). Arrows, regions and callouts also
  require `endX`/`endY`: the pointer target for a callout, or the opposite corner
  for a highlight/spotlight. Regions must have non-zero width and height.
- `inspect`: read a stopped, nonempty recording without capturing again. Supply its
  `recordingId`, `expectedRevision` from `timing.revision`, an inclusive source-time
  `startMs`/`endMs` interval within its duration, and `maxFrames` (1–12). The response
  contains one numbered PNG and metadata with actual source frame sequences/times,
  retained/selected/omitted counts. An empty interval returns metadata only. For N
  eligible frames and K selected frames, selection uses `floor(i*(N-1)/(K-1))`;
  K=1 selects `floor((N-1)/2)`. Narrow the interval to inspect a retained state omitted
  from a broad sample. This is not evenly spaced time sampling or proof that a flash
  was absent. Pause time, capture gaps and unknown exact pixel time remain unchanged.
  The sheet uses original source pixels, without clips, annotations, camera effects
  or audio; existing recording, preview and exports are unchanged. It is transient,
  not a new saved pixel store. Every call requires current capability/control and
  access to the recording's stored tab and workspace and a capability that covers
  the recording's origin, checked again after final MCP settlement. Capture permission does not grant permanent read access.
  Clear/new/edit/close, workspace changes, cancellation and authority loss
  invalidate an in-flight result.

  Operational limits: at most 12 selected frames and **48 MiB of encoded frames
  that they decode from**, frames at most 1920×1080, output at most 2048×2048,
  and returned PNG at most 4 MiB (checked before arrayBuffer/base64/IPC). Frames are
  decoded in order, a few at a time, and their decoded dimensions checked before drawing. One
  inspection runs at a time with no queue. A ten-second deadline initiates rejection
  and teardown; the slot and selected-frame references remain held until renderer
  exit is confirmed, unless the job ended before its renderer took any frame.
  Uncertain cleanup quarantines inspection until Hronaut restarts.
  These are operational bounds, **not a hard RSS/64 MiB memory limit, an encoder
  allocation cap, or a guarantee of exact native interruption latency**. Oversized
  selections/images fail explicitly; request fewer frames or a narrower interval.
- `render`: prepare a local preview without writing a file.
- `export`: render if necessary and save a `.webm` file with optional composed Opus audio. Returns its path
  (left out for a file the person saved outside the download directory), filename, bytes, codec, MIME type and edited duration. This action requires the
  capability's `external-request` operation class as well as workspace write access.

### Video timing observations

Recording responses include optional `timing` metadata. Older consumers can
continue using `durationMs`; idle/cleared states have no timing observation.
Pair every observation with the response's `recordingId`:

- `clock: "recording-monotonic"` means milliseconds since this recording was
  created, measured in the main process. `observedAtMs` includes explicit pause
  time; it is neither Unix time nor the caller's clock. `sourceTimeMs` is the
  response's `durationMs`, sampled at that same instant, with paused time excluded.
- `revision` changes on pause, resume, stop, interruption recovery and successful
  timeline edits. Recheck identity/revision before using a prior observation or
  derived output mapping. Clear/start creates a new recording identity and clock.
- Optional `lastFrame` describes only the latest retained frame: its one-based
  `sequence`, source timestamp, capture-attempt `captureStartedAtMs` and
  `captureCompletedAtMs`, and the revision under which it was captured. Its
  revision can be older than the current observation after pause/resume or edits.
  Bounds use the same recording clock and include asynchronous capture work.
  They do not prove when Chromium presented or sampled the pixels;
  `pixelTime: "unknown"` states that limitation explicitly. No last frame is
  reported until one is retained, and dropped/late frames do not advance it.

Source zero remains the first retained frame's timestamp. Later frames retain
capture-attempt source timestamps. This metadata does not change frame placement,
recover missing frames or promise precise event-to-pixel alignment. A response is
already historical when received: bracket calls with a caller-local monotonic
clock to bound round-trip transport uncertainty, but do not subtract timestamps
from unrelated clocks or extrapolate through a revision change. Even within one
revision, sparse capture can leave a substantial gap between source time and the
last retained frame. Re-observe after pause/resume or interruption: stale-tail
recovery can shorten source duration and invalidate a previously observed moment.

Observations stay on the source timeline after edits; they are not output-time
anchors. For a moment inside a retained clip, output time is the sum of preceding
clip lengths plus its offset within that clip. A trimmed-out moment has no output
time. Existing origin/workspace access checks and memory-only retention apply;
no pixel bytes, captured text, persistent markers or wall-clock history are added.

Up to 100 annotations and 30 kept ranges are supported. Clip ranges are ordered,
non-overlapping source `startMs`/`endMs` pairs. With no clip edits, the whole
recording is kept. Overlay times refer to original footage, so trimming preserves
alignment. Coordinates refer to the captured viewport; arrows do not automatically
track moving elements. Agents can use snapshots/screenshots to choose positions.
Edit layers remain separate from the captured pixels until rendering, allowing
wording and timing changes without repeating the demonstration.

Text cards use readable neutral text, rounded surfaces, padding and a separate
accent, with word wrapping and safe margins. Agents can control their placement:

- `placement`: `top-left`, `top-center`, `top-right`, `center-left`, `center-right`,
  `bottom-left`, `bottom-center`, or `bottom-right`. No coordinates are needed.
- `placement: "custom"` with `x`/`y` puts the card's top-left corner at that
  normalized position. The whole card is clamped inside the safe margins.
  Existing text annotations with `x`/`y` and no placement keep custom positioning.
- `placement: "auto"` (or omitted coordinates) puts text at bottom-center and
  callouts on the opposite side from their target. This is geometric placement;
  inspect the page to avoid covering important controls.
- `width` limits the card to 0.15–0.9 of the viewport width. Defaults are 0.56 for
  captions, 0.7 for titles, 0.34 for labels and 0.3 for callouts. Short text cards
  shrink to their content. Long copy wraps, with ellipsis if the frame cannot fit
  it; keep each instruction brief.
- `preset`: `caption`, `title`, or `label`; `size`: `small`, `medium`, or `large`;
  `theme`: `dark` or `light`; `align`: `left`, `center`, or `right` within the card,
  independently of its position. `textColor` optionally
  overrides the contrasting default; `color` styles accents and pointers.
- Callouts support an optional `title` (80 characters) and `step` (1–99).
  A spotlight dims the page outside a rounded rectangle; annotations remain above
  the dimmed layer, regardless of array order.
- `animation`: `fade` (default), `none`, or `draw`. Entrances/exits are short;
  `draw` additionally reveals arrows and pulses click markers. `curvature` from
  -1 to 1 controls arrow bending; zero is straight. Animations use source time,
  so trimming does not shift their relationship to the recording.

Use one main instruction per step. Put captions in empty space using anchors or
custom coordinates, and use a callout or spotlight to show the target. Point to
the edge of a control to keep its label readable. The Page tools editor includes
style and positioning controls.

Example `edit` arguments after recording at least three seconds:

```json
{
  "workspaceId": "<your workspace ID>",
  "tabId": "<your tab ID>",
  "action": "edit",
  "clips": [{ "startMs": 0, "endMs": 3000 }],
  "annotations": [
    { "kind": "text", "preset": "caption", "text": "Your project is ready for the next step.", "placement": "bottom-center", "width": 0.55, "startMs": 0, "endMs": 3000 },
    { "kind": "callout", "title": "Invite your team", "step": 2, "text": "Choose Send invite to add a teammate.", "placement": "center-left", "width": 0.3, "endX": 0.75, "endY": 0.6, "startMs": 500, "endMs": 3000 },
    { "kind": "spotlight", "x": 0.65, "y": 0.5, "endX": 0.9, "endY": 0.7, "startMs": 500, "endMs": 3000 }
  ]
}
```

Exports use WebM with VP9 and an opaque background. This targets current Chrome,
Edge, Firefox and Safari, including Safari 17.4+ on iOS/iPadOS and Safari 14.1+ on
macOS ([WebKit compatibility notes](https://webkit.org/blog/15063/webkit-features-in-safari-17-4/)).
WebM is not a universal native-player/editor format; MP4/H.264 conversion is not
included. The bundled WebCodecs encoder is checked at export time. Unsupported
encoding reports an error while preserving the raw recording for review/retry.

### Video sound and motion

`browser_video` also supports original music/SFX, authorized local WAV imports, output-time audio mixing, source-time camera zoom/pan and restrained clip transitions. See [complete composition examples and limits](../VIDEO_COMPOSITION.md) and [audio provenance](../VIDEO_AUDIO_PROVENANCE.md). Existing silent exports remain supported.
