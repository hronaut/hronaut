# Linux agent capture focus regression

A native Wayland test reproduced transient foreground focus loss while an agent
captured an inactive tab. The screenshot succeeded and the previous window could
regain focus before the tool returned. Checking only the final focused window
therefore missed the interruption.

The temporary capture host used `showInactive()` with `focusable: false`.
Electron documents `showInactive()` as unsupported on Wayland. No capture maps
a native window any more:

- While Hronaut's window is on screen, a background tab no agent works in is
  attached outside the viewport of that window for its capture. This uses its
  compositor without changing tab selection. Local child-view bounds keep the
  capture clear of the toolbar and visible pages; window-manager positioning is
  not needed.
- A page an agent works in out of sight, and any page captured while Hronaut is
  in the tray or minimized, is drawn in a `BaseWindow` that is never shown
  (`src/main/browser/page-drawing/page-drawing.ts`). PDF export uses it too.

## Drawing a page in a window that is never shown

Chromium draws no page outside a window on screen, and merely attaching one to
a hidden window gives no surface to capture. Measured with Electron 45.8.2 on a
page that animates all the time, two things together change that:

| Page in a never-shown window | Animation frames a second |
| --- | --- |
| As it is | 0 |
| `setBackgroundThrottling(false)`, changed after the page was attached | 1 |
| The same, while something takes the page's frames | 60 |

Only a change of the throttling setting makes Chromium look again at whether
the page shows, so it is turned on and off again after each move, and after each
navigation: another site has a renderer of its own, which would draw nothing. On
macOS that renderer draws one frame a second once the page was captured, whatever
the setting, so there the page moves to a new window instead. Each page has
a window of its own: on macOS only the first page of a shared one kept its frame
rate. The window is as large as the main one, because a page that lies wholly
outside its window never learns that its view was resized. Selecting a tab moves its page to the main window, so the page is moved
back while that window is not on screen.

The frames are taken by a reader of the page's DevTools screencast, 16 pixels
wide, which it shares with `browser_frame_stream`. Electron's own
`beginFrameSubscription` works too, but copies every frame whole to the main
process and, in the Electron version above, often ended Hronaut when the page's
renderer crashed meanwhile (`renderer-exit-guard.e2e.ts`). While the page's
Developer Tools are open there is no screencast, and the page draws once a
second.

A page that draws all the time takes the same work it would on screen, and a
still page costs nothing. Pages are therefore drawn only during an agent's call or a capture and
for 5 seconds after a call. Playwright turns on focus emulation, which makes hidden pages
report themselves visible: measure without it.

## Regression coverage

`tests/integration/agent-window-focus.e2e.ts` counts foreground blur events,
checks that visible-host capture creates no extra browser window, checks real
image pixels, and verifies retained unsaved form state and scroll position.
It also covers delayed page focus, delayed navigation, and `browser_show`.
`tests/integration/screenshot-tray.e2e.ts` covers hidden captures and tab lifecycle
races, and `tests/integration/hidden-page-drawing.e2e.ts` pages drawn for their
agent in the tray and behind another tab. `tests/integration/tab-overview-page-preview.e2e.ts` additionally checks
that the capture view is outside the visible viewport and detaches at its response
deadline. Run these with the standard focused Docker runner.

For native Wayland coverage, run the same cases inside the Docker test
container with Weston, Xvfb and xdotool available. Start Xvfb with a 1920x1080
screen, then Weston using its X11 backend, a private `XDG_RUNTIME_DIR`, and a
private Wayland socket. Set `DISPLAY` to that Xvfb display and
`WAYLAND_DISPLAY` to that socket. Do not connect the test to the user's desktop.

```bash
# Inside the prepared isolated compositor environment:
HRONAUT_TEST_WAYLAND=1 XDG_SESSION_TYPE=wayland \
  npx playwright test tests/integration/agent-window-focus.e2e.ts \
  tests/integration/screenshot-tray.e2e.ts --retries=0
```

The opt-in fixture selects Electron's native Wayland backend. The test briefly
uses a fullscreen fixture window and a native center click to establish actual
keyboard focus, then restores a normal window before performing agent actions.
A renderer-only focus simulation cannot establish this precondition.

Sources: [Electron BrowserWindow API](https://www.electronjs.org/docs/latest/api/browser-window)
and [Electron WebContentsView API](https://www.electronjs.org/docs/latest/api/web-contents-view).
