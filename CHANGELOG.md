# Changelog

All notable changes to Hronaut are documented in this file.

## [Unreleased]

### Added

- **Comments for the agent** can be about a network request, from its details in the Network panel, and about CSS rules you changed in Developer Tools: when you close them, Hronaut offers to send the changes to the agent, which gets each declaration before and after.
- `browser_element_inspect` with `cssProperties` says which declaration wins and why each of the others loses, such as a later layer, higher specificity or `!important`. It also takes 26 more properties, such as `flex-grow`, `gap` and `transform`.
- `browser_click` with `waitForRequestsMs` waits for the requests that start after the click and returns them.
- `browser_click` with `reportChanges` returns what changed on the page after the click, with refs for new controls, so the agent needs no new snapshot.
- Snapshots list elements that respond to clicks only through JavaScript, without a pointer cursor or an `onclick` attribute, as `clickable`.
- `browser_site_data` with `load-state` signs a workspace in from a file saved by Playwright's `storageState`: it loads one website's cookies and local storage.
- `browser_console` entries have a `sequence`; `since` returns only what was logged after it, and `limit` the newest entries.
- The performance report says when the largest image loads late because its preload lacks `fetchpriority="high"`, or because it has `loading="lazy"`.

### Changed

- `browser_network_request` leaves out headers nearly every request has, such as `sec-ch-ua` and `user-agent`, and names them. `includeAllHeaders` returns them.

### Fixed

- An agent's call that only reads, such as listing the console, requests or stored values, is no longer recorded as a change when its tool can also change things. If the workspace changes while it runs, the agent is told that its reading is out of date, not that it may have had side effects.

## [3.14.56] - 2026-12-31

### Security

- Updated Electron to 45.8.3, which backports further upstream Chromium fixes; Chromium stays at 156.0.8078.159.
- The wallet's Ethereum library now uses ws 8.23.4, which fixes high-severity denial-of-service advisories (GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w and GHSA-25qv-j4h4-x525) in the older copy it brought in.

### Changed

- Updated the interface translation, wallet and build libraries to their latest versions.

## [3.14.55] - 2026-12-25

### Added

- **Block requests to other websites** in a workspace limited to **Only these** websites: its pages can no longer load from or send to any other website in the background. You can allow more websites for requests alone, and see and allow what was blocked.
- **Protect from Deletion** in a workspace's right-click menu, which shows why **Delete Workspace** is off and turns it on.
- **Put Tabs to Sleep** and **Wake Tabs** in the right-click menu of several selected tabs.
- Console, `browser_console` and debug reports show what a page logs in objects, such as `{status: 500, body: Object}`, where they said `[object Object]`. Values under names such as `token` or `password` are left out.
- `browser_snapshot`, `browser_find` and `browser_wait` read the headings and text of web components with an open shadow root, not only their controls.
- Snapshots mark controls that the page made `inert`.

### Changed

- The workspace menus use the same words: **Manage** is now **Edit…** and **Clear…** is **Delete** on Home, as the workspace is deleted. **Sleep Eligible Tabs** is **Put Inactive Tabs to Sleep**. Editing, pinning and copying the key come first in the right-click menu.
- The installed app is about 100 MB smaller: source maps, TypeScript sources and libraries already built into the interface are no longer packed a second time.

### Fixed

- Locking website input no longer turns off archiving, deleting or putting tabs to sleep in a workspace's menus, nor deleting an archived workspace on Home.
- The icons of a workspace card on Home, such as its deletion lock, no longer show over the card's open menu.
- **Print** and **Save Page As** work on a tab whose input is locked, where they silently did nothing.
- The browser's keys, such as F5, Ctrl+T and Ctrl+J, work after a click on a locked page or its reload, which took the keyboard and left them dead.
- The split view divider can be dragged while the input of all tabs is locked.
- Dragging the split view divider twice in quick succession no longer puts the panes back to equal size.
- Opening Developer Tools on a locked tab says to unlock its input first, instead of doing nothing.
- A card's menu on Home that opened past the bottom of the window scrolls into view, so its last actions show.
- An ampersand in a workspace's name, a tab's title or an agent's request shows in native menus.
- Snapshots of a page with many closed `<details>` sections take a fraction of the time, where 3,000 of them took 5 seconds and 12,000 timed out, and no longer list what is closed as buttons without a name.
- `browser_find` and `browser_generate_locator` no longer take seconds on a page with thousands of fields and buttons.
- `browser_type` with `submit` presses Enter as a keyboard does: search fields that listen for it work, a page that handles Enter itself is not submitted a second time, and the form's submit button gets its click. When the form was not submitted, the result says why.
- `browser_select` and `browser_fill_form` choose the right option when several share a value or one's text is another's value, and refuse an option the page disabled.
- `browser_wait` no longer takes the content of a closed `<details>` for visible.
- An action whose page closed its own tab, as a sign-in window does, says so instead of only that the workspace changed.

## [3.14.54] - 2026-12-24

### Added

- Full screen for the current tab: the **Full screen** button in the toolbar, **F11** on Windows and Linux, or **Toggle full screen** in the command palette. The page takes the whole screen, and resting the pointer on the top edge brings the tabs and the toolbar back.
- **Settings → Workspaces & data → Cookies and cache** clears the cookies and site data, or the cached files, of all websites in every workspace.
- `browser_steps` waits for text, an element or an address, fills a form and hovers, and goes on after its own steps open another page of the same website.
- `browser_visual_compare` keeps a named baseline on disk, for any tab of the workspace and after a restart, and compares whole pages.
- Copy from Workspace… in a workspace's right-click menu brings sign-ins from another workspace.
- Copying, moving and forking a workspace bring its IndexedDB databases, where many websites keep their sign-in. A website with a database that cannot be copied is named.
- After a copy, the workspace editor offers to reload the open tabs that show a copied website, which looked signed out until then.
- Delete workspace, last in a workspace's right-click menu in the sidebar. Undo brings it back.
- **Import from browser…** reads Brave, Microsoft Edge, Vivaldi, Opera, Zen and LibreWolf on Linux, and Chrome installed from Flatpak.

### Changed

- On Windows and Linux **F11** hides the tabs and the toolbar too, as in Chrome, instead of only enlarging the window. **Ctrl+Shift+F** brings them back to stay.
- `browser_snapshot` and `browser_find` read the frames in a page, those of other sites too, such as payment and sign-in forms. Click, type, select, form fill, hover, scroll and wait take the refs in them, such as `e7.e3`.
- Snapshots list elements a page lets a person press without marking them as controls, such as a table row or an icon, as `clickable`.
- The text of a snapshot keeps its lines: a table row is one line with its cells apart, and headings are marked. A delta compares it line by line.
- A button without text takes its name from the icon or image inside it, or shows a hint from its markup.
- The address bar suggests the pages you visit most and lately first, instead of the last visited ones.
- History keeps 10,000 pages instead of 2,000, and bookmarks 5,000 instead of 500.
- `browser_react` reads the components of React 16.8 to 19, in production and development builds, instead of 19.2.4 in production alone.
- `browser_performance` and the performance report wait only until the page is quiet, about a quarter of a second on a page that has loaded, instead of always 0.8 seconds.
- The tool definitions an agent reads before its first call are about 14% shorter.
- Copying from a workspace lists whole websites, so `shop.example` brings its sign-in on `auth.shop.example` too, with a filter for a long list. The result counts websites, not cookies and storage items.
- Copying many known websites takes about half the time, and shows how much is done.
- The workspace editor is redone as one screen. Its name, color and note are edited in the header, allowed websites are a list you add to, and an agent's waiting decision shows at the top.
- Changes to a workspace are saved as you make them, without Save. Creating one asks only for a name, and dropping a new one you started to fill in asks first.
- Copying sign-ins and importing them from a browser open in the workspace editor with a way back.
- **Import from browser…** has a new dialog on one screen: pick a browser on the left, and its sites show on the right, with the result in the same place. A site stands for all its hosts, the ones you used last come first, ad networks are listed apart, and the result names each site and offers to reload its open tabs.
- **Import from browser…** is in the workspace menu on Linux only, where it works.
- An agent opening, reloading or waking a page goes on once its document is ready and had a second to finish, instead of waiting for every image and frame, up to 30 seconds. The result says `loading: true` while the rest loads.
- `browser_wait` looks at the page as soon as it changes instead of every 200 ms.
- The accessibility and quality audits work in short turns, so a page with thousands of rows goes on answering during the audit. An audit that cannot finish in 45 seconds says to audit one part of the page.
- History and Bookmarks open at once with thousands of entries, and their search keeps up with typing.
- `browser_find` searches the whole page instead of the part a snapshot holds, and returns refs for matching controls beyond the first 500.
- A full-page `browser_screenshot` taller than 8000 pixels comes in parts, which `part` picks, as models refuse a larger image.
- A tab behind another one, or recorded while Hronaut is in the tray or minimized, is recorded at up to 30 frames a second like the tab in front. Hiding Hronaut no longer pauses a recording.
- Video recordings keep the page's own size up to 1920 × 1080, instead of 1280 × 720, with sharper text. Recording takes about a third of the main process time it took and a fifth of the memory.
- A page an agent works in runs at full speed when nobody sees it: behind another tab, and while Hronaut is in the tray, minimized or started hidden. Its animations, transitions, timers and lazy loading go on during the agent's calls and for 5 seconds after them, where they used to stop or slow to once a second. A page no agent uses still rests.
- Agents can hold keys, play key sequences, turn the wheel, use touch and watch a page's frames while Hronaut is in the tray or minimized.
- Several agents can wait for you at the same time. A new request no longer replaces another agent's: each keeps its mark and is answered on its own.
- An agent's request no longer changes the tab you are on or takes the keyboard from what you are typing. The Needs you button, the notification and the tray take you there when you choose.
- The Needs you button goes to the agent that waits, and pressed again to the next one, instead of opening the connection details.
- After Take over, the strip below the toolbar says You have control with a Hand back button, also in a narrow window.
- Agents show two letters and a color of their own, such as CC for Claude Code, Cx for Codex and Cu for Cursor.
- Thumbnails in Home's Tabs view are sharp on high-density displays.

### Removed

- Portable workspace templates are gone from Home, the workspace dialog and the docs. To set up a new workspace from one you have, create it with a copy of that workspace's data.

### Fixed

- The bar above an emulated page names its size as Chrome DevTools does: **Mobile S**, **Mobile M**, **Mobile L**, **Tablet**, **Laptop**, **Laptop L** or **4K**, and **Desktop** from 1920 pixels. A phone-sized page an agent made with `browser_resize` said **Desktop**. Rest the pointer on the name for the rendering and input the page gets.
- `browser_resize` tells the page it is in landscape when it is wider than tall, as Chrome does, instead of always portrait.
- **Back to tab** on a picture-in-picture video shows the tab the video plays in. It closed the video's window and did nothing else.
- Copying, moving or forking a workspace keeps partitioned cookies, which a website sets inside another one's page, apart. They were copied as ordinary cookies and could replace the sign-in of the website that set them.
- Copying with no website selected is off, instead of reporting that 0 cookies were copied.
- **Import from browser…** can bring a sign-in to a site you already opened or imported in the workspace. It skipped every such site, so you stayed signed out; now choosing a site that has data here replaces its cookies, and its row says so before you import.
- A key that does not open the other browser's cookies is reported, instead of an empty list of sites.
- An agent's click no longer goes through a cookie notice or dialog that covers its target: nothing is clicked and the agent is told what covers it. What covers it for a moment, as a closing dialog does, is waited for.
- An agent's click opens menus that open on pointer or mouse down.
- An agent typing into a rich text editor keeps the editor's paragraphs, and editors that keep their own copy of the text take the new one.
- A full-page screenshot of a page over 65,535 pixels no longer returns an empty image.
- Reading a same-origin iframe works in a tab just opened, after navigations and beside iframes of other sites.
- The first screenshot of a page nobody sees no longer takes a second, hovering in it no longer 5 seconds, and waiting for its next frame no longer times out.
- Capturing a page while Hronaut is in the tray opens no window off screen, which on Wayland could take the keyboard from the app in front.
- Quality audit and Page performance give their result the first time you run them, instead of saying that the page's environment changed when their panel opens beside the page.
- A page panel chosen in the command palette stays open when you opened the palette from the address field. The field takes the keyboard back without its suggestions.
- The offer to take over no longer comes back after you took over with the shortcut in the page and handed the tab back.
- Home's Tabs view shows a thumbnail for tabs an agent opened in the background, and brings old ones up to date while it is open.
- A tab keeps its thumbnail when an agent opens another page in it while you work in another application.

## [3.14.51] - 2026-12-23

### Changed

- An agent tool answers with an error that names a field it does not have, such as a misspelled one, instead of running without it.
- Updated the libraries Hronaut ships to their latest versions: viem 2.58.15 and TronWeb 6.5.3.

### Fixed

- When adding or changing a request condition fails, the Network panel keeps saying why, instead of sometimes replacing it with a general message.

## [3.14.50] - 2026-12-23

### Changed

- Connecting an agent takes about a third of the time and a sixth of the memory it did: the tool definitions are built once and shared by every agent session.
- Wallet keys are opened and used for signing in a separate process that does nothing else, so the process that runs the browser no longer holds them. A recovery phrase, private key or passphrase you type goes straight to that process, and a new recovery phrase comes straight back to the window that shows it. If the signing process ends, the wallets lock until you unlock them.
- A new wallet is not kept when Hronaut's window cannot show its recovery phrase, such as while it is minimized. The phrase no longer appears in a system dialog.

### Fixed

- Quitting saves the open tabs, their history and the windows' places first, before it waits for agents, downloads and wallets to stop, so they are kept when the system ends Hronaut early.
- A tab whose page crashes while it is still loading keeps its page's title instead of being called Site unavailable.

## [3.14.49] - 2026-12-22

### Changed

- Hronaut does less work while agents browse, most of all with many tabs open: an agent's call reads its own tab's state instead of building the state of every tab in the window, waking or navigating a tab no longer builds a state nothing reads, and a long command reports its progress at most ten times a second.
- The ring around the avatar of a working agent now animates on the compositor, so it no longer keeps the window painting for as long as the agent works.
- `browser_snapshot` gives refs to the parts of custom menus, lists and switches (menu items, options, switches, comboboxes, sliders, tree items), so an agent can click them, and says what kind of input a field is and whether a control is pressed, selected, expanded or collapsed.
- `browser_navigate` opens a tab when the workspace has none, instead of failing, and `browser_new_tab` says at once when its address could not be loaded, such as a development server that is not running.
- Comments for the agent come back with their tabs after a restart. While the comments panel is open, each comment's number stands at its element on the page, and `browser_element_comments` gives the same number.
- A panel docked at the side opens narrower, at 30% of the window up to 460 pixels, so the website keeps most of the room. A width you set yourself stays.
- A message shows when an agent answers or resolves your comment while the comments panel is closed.
- The Downloads button has the color of its neighbors until something downloads, and the element picker says what a click does.
- Settings search finds the password import under "import".
- The video recorder keeps Preview and Export at the top, next to the saved file's path, and folds the annotation form until you need it.

### Fixed

- When an agent used a stale ref or its script threw, the error went to the website as the page's own uncaught error, where its error reporting picked it up, and the agent read only "Script failed to execute". The agent now gets the reason, and the page hears nothing of it.
- A comment you are writing for the agent stays when you look at another tab, and when its page reloads, as it does after the agent edits the site.
- An agent's ordinary error, such as a snapshot of a workspace without tabs, no longer shows its working connection as failed.
- The agent's card shows its Take over button without scrolling in languages with longer text.
- In Russian, a workspace has one name everywhere.
- A person-needed webhook message that is tried again now uses the message format and signing secret set by then, rather than those from its first attempt.
- Wallet activity says in words what happened, to which wallet and for which website, and website permissions name their workspace instead of showing its id.
- The CPU profile, code coverage and memory panels no longer keep saying they record when Developer Tools opened right after the recording began and ended it.
- The split view, area capture and element picker buttons stay readable while they are on and the pointer is over them.
- The keyboard focus ring uses Hronaut's accent color everywhere, instead of the system's orange in some places.
- Opening a panel in its own window no longer logs refused requests.
- A tab with ordinary agent use no longer logs a false `MaxListenersExceededWarning`.

## [3.14.48] - 2026-12-22

### Added

- While an agent waits for you, a strip under the toolbar shows what it asked for, with Hand back, on every page of its workspace. It leaves once you answer. Before, the reason was only in the agent's card behind its avatar.
- The top bar counts down the days left in your trial and opens License settings.
- **Comments for the agent** in the page tools: pick an element on the page, write what to change, and the agent working in that workspace gets the comment with the element's selector and the page's address. The new `browser_element_comments` tool (in every tool set) lists comments, waits for one, answers and resolves it, and the agent's answers show in the same panel. An agent hears of a new comment with its next browser call. Comments stay in memory with their tab, and are gone when it closes or Hronaut quits.
- `browser_developer_tools` lists and calls the debugging tools a page provides for itself through Chrome DevTools' `devtoolstooldiscovery` event, such as React's component tree, props, hooks and render profiles, or Angular's signal graph.
- `browser_webmcp`: cancelling a call cancels the page's tool too. A tool a website marks as consequential runs only after the person approved that exact call (tools on this computer's own pages need no approval). A listing passes on `outputSchema` once Hronaut's Chromium provides it (version 159 and later).
- `browser_network_routes`: `response.allowOrigin` lets a page of another origin read a mock, and answers the preflight request for it.
- `browser_element_inspect`: a CSS declaration that uses `var()` lists the custom properties it uses with their values, and marks the undefined ones.
- `browser_screenshot`: `omitBackground` captures an element, a clip or the full page as a PNG without the default white background.
- `browser_performance` adds up the custom DevTools tracks a page or its framework records with `performance.measure`.

### Changed

- On first launch, when Claude Code is on the computer, "Set up Claude Code" is the main button, and the guide shows it before the manual command. The empty workspace list waits until you connect an agent or create a workspace.
- The tool definitions an agent reads before its first call are about half as long. No tool or argument was removed.

### Fixed

- `browser_snapshot` names a form field by its `<label>`. Before, such a field showed an empty name in a normal page.

## [3.14.47] - 2026-12-21

### Security

- Updated Electron to 45.8.2 with Chromium 156.0.8078.159, which includes the fixes for five critical vulnerabilities: CVE-2026-155242, CVE-2026-121035, CVE-2026-141683, CVE-2026-141692 and CVE-2026-147989.

### Changed

- Updated the libraries Hronaut ships to their latest versions: Vue 3.5.48, vue-i18n 11.5.3, Pinia 4.1.1, viem 2.58.14, Solana Kit 8.7, Mediabunny 1.66.8 and micro-key-producer 0.11.

## [3.14.46] - 2026-12-14

### Added

- Hronaut Home now has a setup guide for Google Antigravity: the remote MCP entry for `~/.gemini/config/mcp_config.json`, shared by the Antigravity editor and the `agy` CLI, with the documented `serverUrl` field and authentication-aware headers. Antigravity also shows up among the agents Hronaut Home finds on the computer.

## [3.14.45] - 2026-12-14

### Added

- An agent's action now tells it when the page broke: the result of a click, key press, navigation, evaluation or any other action names the uncaught exceptions and `console.error` messages the page raised while it ran (up to five, with their script position; the rest are counted), so a broken click shows up without reading the console. Observations add nothing.
- `browser_webmcp` now uses Chromium's WebMCP protocol domain beside the page's own API: a failed call gives the error the tool threw and its stack (script origin, path, line and column) instead of a bare `UnknownError`, a call past its deadline asks Chromium to cancel it (`cancellationRequested`), and a listing marks the tools that are HTML forms (`declarative`, with `autosubmit` when the form submits itself) and where a script registered each other tool (`registeredAt`). With Developer Tools open, the page's own answers stand alone, as before.

## [3.14.44] - 2026-12-14

### Security

- Updated Electron to 45.7.0 with Chromium 156.0.8078.129, which includes the fix for the critical CVE-2026-134401.
- The wallet's TRON support now uses ws 8.23.2, fixing a high-severity memory exhaustion advisory (GHSA-37g9-w4hg-h9qr) in the older copy it brought in.

### Changed

- Updated the libraries Hronaut ships to their latest versions: Vue 3.5.47, vue-i18n 11.5, viem 2.58.13, Mediabunny 1.66.7, @noble/ciphers 2.5 and @scure/bip39 2.5.

## [3.14.43] - 2026-11-27

### Added

- After the 10-day trial, the license card has a link, **Not buying? Tell us why, in one question**, that opens a short page on hronaut.dev in your browser. The app sends nothing with it; the page keeps only the answer you choose to send.

## [3.14.42] - 2026-11-26

### Fixed

- A page stuck in a script, or one that stopped answering Hronaut's debugger for another reason, held every later agent action on its tab that uses the debugger: the call never returned, and neither did the ones after it. Each such action now waits a minute at most (an evaluation, worker evaluation or heap snapshot also gets the time it asked for), then Hronaut resets its debugger connection to the page and the call fails with `PAGE_NOT_ANSWERING`. While the page stays stuck, the next actions fail within 10 seconds; the page is checked as a person's input checks it and shows that it is not responding, and **Reload** (or `browser_history` `action=reload`) replaces it. The reset ends the tab's emulation and request conditions, and the page's console notes it. **Lock input** comes back on such a page at once.

## [3.14.41] - 2026-11-26

### Security

- Updated Electron to 45.5.0 with Chromium 156.0.8078.109.

### Fixed

- **Lock input** and **Unlock input**, for one tab or all tabs, sometimes did nothing and stayed disabled with a spinner. A change waited for every page to apply it, and a page that stopped answering, or one with Developer Tools open, held that change and every later one. Each change now settles within a few seconds and the page follows when it can; clicks made while one waits run next, in order.
- A workspace whose agent's call never finished, as one hung on a page after the agent disconnected, stayed busy until Hronaut restarted, so no agent could take it over or close it. It is free again a minute after the agent's claim ends, and a busy answer now says when (`availableAt`) and what to do then.

## [3.14.40] - 2026-11-25

### Fixed

- On Linux, switching the keyboard layout with Alt+Shift while typing in the address field no longer opens the application menu. On X11 that menu held the mouse for the whole desktop, so clicks in other windows did nothing until it closed. Alt alone still opens the menu when no text field of the window has the keyboard.

## [3.14.38] - 2026-11-24

### Added

- **Message me elsewhere** in Settings → General: when an agent needs you, Hronaut also posts a message to a Slack or Discord channel, an ntfy topic or your own endpoint, saying which agent needs you, in which workspace and what it asked, never the page, its address or what you typed. It is off until you turn it on with an address, signs each message with HMAC-SHA256 (`X-Hronaut-Signature`), tries again after 2, 10 and 30 seconds while the address cannot take it, and has **Send test**.
- What you type, paste or fill into a page while it is yours, after you took it over from an agent, paused agents on it or while an agent waits for you there, as to sign in, reaches no agent afterwards: every result of an agent's call in that workspace says `[redacted]` in its place, in the page, its address, request and response bodies, the console, storage and error messages, also URL-encoded or escaped in JSON. Saved passwords, suggested passwords and HTTP sign-ins you fill are hidden the same way. Hronaut keeps these texts in memory only, from four characters, and forgets them when it quits.

### Changed

- `browser_navigate` and `browser_history` return only the tab they loaded (address, title, load state, page problem) instead of the whole workspace's state, and a snapshot of the loaded page in the same call, so an agent reads the page without a second call. `read: "none"` returns the tab alone; `browser_tabs` and `browser_status` still list the workspace.
- The next result of an agent's call in a workspace tells it about the workspace's other tabs: a website dialog that holds a page, a page that crashed or stopped responding, and a tab the person handed back, once for each event, so an agent no longer finds out only when a later call there fails or hangs.
- `browser_screenshot` returns a compact JPEG by default, at quality 75 and fitting 1568×1568 pixels (a full page 1568 wide), about half the size of the PNG it returned before on real sites; `detail: "full"` returns the PNG at the page's own resolution.
- When the person resolves an attention request that names a tab, as with Done, hand back, `browser_user_attention` returns that tab's page with the answer: its address, title, the note of what changed while the person had it, and a snapshot, so the agent goes on without another call. A wait now also keeps going while the person has a tab of the workspace taken over.

### Fixed

- `browser_navigate` in a tab still loading its first page, as one just opened, returned before the new page loaded, so what read the tab next read the page it was leaving.

## [3.14.37] - 2026-11-24

### Added

- `browser_memory` takes heap snapshots and compares them. `take-heap-snapshot` keeps a summary of a V8 heap snapshot: object counts and self sizes per class, DOM nodes and documents that no document holds but the heap still does, and the number of JavaScript contexts. `compare-heap-snapshots` shows what grew between two of them, such as a removed frame whose window something still references. The snapshot is parsed off the main process and dropped; values, strings and the object graph never reach the agent.
- `browser_aria_notify` records the announcements a page makes through `ariaNotify()`, with text, priority, target and the line of code that made each call. They never reach the DOM, so snapshots and `browser_live_region` cannot see them.
- `browser_css_state_preview` also forces `:focus`, `:focus-visible`, `:focus-within` and `:target`. `:buffering` and `:stalled` on audio and video are accepted too and work once Electron's Chromium supports those media pseudo-classes; Chromium 156 does not, so Hronaut says so.
- `browser_quality_audit` has an agent readiness category, close to Lighthouse's agentic-browsing checks: failing accessibility rules agents read pages through, too many WebMCP tools or forms without WebMCP annotations on pages that use WebMCP, and the origin's `/llms.txt` and `/.well-known/ard.json`, fetched without cookies. It gives findings, not a score.
- `browser_logpoint` expressions can use original variable names when the probe is asked for by `source` and its source map has ECMA-426 scopes: Hronaut replaces them with the minified names or expressions the generated code uses there and lists them in `originalNames`.
- `browser_virtual_passkey` can attach a U2F security key (`kind: "security-key"`) instead of a passkey, to test second-factor flows.

### Fixed

- `browser_logpoint` reads source maps without the page's cookies, as it says. Chromium's `Network.loadNetworkResource` sent a site its own cookies even when asked not to, so a map on the page's own origin was requested signed in; maps now load through the tab's session with credentials omitted, redirects included.

## [3.14.36] - 2026-11-24

### Changed

- Updated Electron to 45.4.1 (Chromium 156.0.8078.100) and the other dependencies to their latest versions, among them viem 2.58, Vue 3.5.46, Playwright 1.65.1 and Storybook 10.6.8.
- **Copy Image** on a canvas with another website's picture in it is refused with a message, as Chrome gives no picture for it. Chromium in Electron 45.4.1 stopped copying such a canvas, which left the image copied before on the clipboard as if the copy had worked.
- A wallet approval for typed data without a declared `EIP712Domain` now shows every domain field the signature covers, such as a chain ID written as text, because viem 2.58 signs every field the domain has. A wallet policy accepts such a request when that chain ID is the wallet's network.

## [3.14.35] - 2026-11-22

### Changed

- When a site asks to switch to a network no workspace wallet is on, the error names it, such as `Requested EVM chain 0x1 (1) is not configured for this workspace wallet`. An agent reads it in `wallet_page_requests` and knows which network the site needs: Reown's AppKit demo, whose ethers adapter insists on Ethereum, otherwise only says "Connection declined".

### Fixed

- `browser_webmcp` lists WebMCP tools the way Chrome does: tools of same-origin frames are included, each with the `frame` to pass back to `call`, sorted by name like `getTools()`. A page that turns WebMCP off with `Permissions-Policy: tools=()` is reported as unsupported. Cross-origin frame tools stay out, since site policy is checked against the tab's origin.
- Agents' trusted (native) clicks reach buttons in web components whose label is text the component shows through a slot, such as the **Connect Wallet** and network buttons of Reown AppKit 2. Before, the click was refused as covered or unsupported and nothing was pressed.

## [3.14.34] - 2026-11-20

### Added

- Agents can use buttons, links and form fields inside web components (open shadow roots). A page snapshot gives each one a ref, named by the text it shows (a form field only by its label), and clicks reach it. An agent can now open a Reown AppKit (WalletConnect) wallet modal, choose Hronaut and pay.

### Changed

- Wallet approvals show amounts as people read them: a token payment reads `5 USDC` instead of `5000000`, with the smallest-unit amount below it, and native amounts and fees name the network's currency, such as `0.01 ETH`.

### Fixed

- A wallet policy's **Max token amount** is now in whole tokens, as the approval shows them. Before, it was compared with the token's smallest units, so a limit of 10 let an agent pay only 0.00001 USDC without asking. If you wrote a limit in smallest units, such as `5000000` for 5 USDC, change it to `5` after updating. A token call whose contract reports no decimals now asks a person when the policy has a token limit.
- Sites built on Reown AppKit (WalletConnect) or wagmi no longer say "Connection declined" when they start on a network the wallet is not on, such as Ethereum mainnet for a testnet wallet; they connect on the wallet's network. Asking to switch to or add a network no workspace wallet is on now fails with code 4901.
- Wallet errors on pages read as Hronaut's own message, without Electron's `Error invoking remote method ...` prefix, and an unreachable wallet RPC endpoint now says so.

## [3.14.33] - 2026-11-15

### Security

- Hronaut now encrypts its cookies on disk with the system's key store (the macOS Keychain, Windows DPAPI or the Linux Secret Service), as it already did for saved passwords and wallets. You stay signed in to websites: cookies saved by an earlier version are still read, and are encrypted the next time a website updates them.

## [3.14.32] - 2026-11-15

### Changed

- The macOS packages are now signed with Hronaut's Developer ID and notarized by Apple, so macOS opens them without the "unidentified developer" warning and no right-click Open is needed. If you use Hronaut 3.14.31 or earlier on a Mac, download this version once: an earlier install cannot update itself to a signed one. After that, macOS may ask once to let Hronaut use "Hronaut Safe Storage" in the Keychain, where it keeps the key to your saved passwords and wallets.

## [3.14.31] - 2026-11-14

### Added

- **Copy key for an agent** in a workspace's menu, in the sidebar and on Home, copies what an agent needs to continue in that workspace: its ID and private resume key, with the call that resumes it. Paste it into an agent's chat, and the agent picks up there instead of starting a new workspace. It is offered while the workspace allows agent access.

## [3.14.30] - 2026-11-13

### Added

- An agent's card has **Skip, go on without me** when the agent asks for you. The agent learns that you skipped the step and carries on without you, instead of waiting.
- `browser_steps` runs up to 20 clicks, typing, choices, key presses and short waits on one tab in one call, so an agent that knows the sequence spends one round trip on it. It stops at the first step that fails and says which one, and what the steps before it did.
- Each release carries `hronaut-sbom.cdx.json`, a CycloneDX software bill of materials with the packages the app ships and its Electron runtime, checksummed and attested like the packages.

### Changed

- While the attention sound is on, the system notification for an agent's request is silent, so the two no longer play together.

## [3.14.29] - 2026-11-12

### Changed

- Settings → Site permissions has two tabs, as Wallets does. The new Defaults tab sets what every website gets, as in Chrome: block a permission websites ask for, such as location or the camera, block one they get without asking, or mute Sound for every website. A decision you saved for a website still comes first. The saved decisions are on the Websites tab.

## [3.14.28] - 2026-11-12

### Changed

- Websites ask for fewer permissions, as in Chrome. Full screen, writing to the clipboard, protected content (DRM), keeping the screen on, persistent storage, an embedded website's own cookies and motion sensors are given without asking; a Block you saved for one of them still holds, except for full screen. The camera and the microphone are now remembered for the website, each on its own, instead of asking on every call, and a website you allowed one asks only for the other.

### Fixed

- A page whose full screen request was denied no longer stops answering every later full screen request until it reloads.

## [3.14.27] - 2026-11-11

### Security

- Hronaut now runs on Electron 45.3.0 with Chromium 156.0.8078.96, which fixes CVE-2026-125350, a use-after-free in XML that Google says is exploited in the wild, along with the other 10 security fixes Chrome 156.0.8078.96 shipped on November 9, such as CVE-2026-125345 (WebGL) and CVE-2026-125347 (FileSystem).

### Changed

- Updated the shipped libraries Vue 3.5.45, vue-i18n 11.4.18, viem 2.57.17, Mediabunny 1.65.2 and express-rate-limit 8.7.3.

### Fixed

- In the Repro recorder, a click on Clear or another button just after Stop is no longer lost: the panel no longer disables its buttons while it refreshes the recording shown.

## [3.14.26] - 2026-11-09

### Fixed

- An activated license no longer looks lost after Hronaut starts at sign-in on a computer whose clock starts ahead, such as one that keeps local time in its hardware clock. The license check that ran before the network set the clock back made Settings ask for the key again and stopped agents until the next hourly check.

## [3.14.25] - 2026-11-08

### Fixed

- `browser_video` resumes after you take control and hand it back, keeps recording when its tab goes to the background or its Developer Tools open, and pauses instead of freezing on the last frame when the page crashes or a load takes over three seconds. Starting a recording while an agent plays keys, or beside a smaller frame stream, no longer pauses it for a changed size.
- `browser_frame_stream` reads beside a recording return frames at the stream's own size and quality, `everyNthFrame` above 1 returns every nth frame instead of far fewer, and a read after the stream stopped says why it stopped.
- The video recorder names its real limits: recordings stop at 256 MiB, not 64 MiB, and capture up to 30 frames a second, not 12.
- A video export whose encoder stops ends at once with its own message, instead of after five minutes, and a long video gets more than five minutes to export.
- A video inspection cancelled while it was still loading no longer blocks further inspections until Hronaut restarts.
- `browser_video` leaves out the folder of a video the person saved through the Save dialog.
- Locking or unlocking a tab's input, or every tab's, while a page is busy, such as with an agent's held key or a long command, now waits for that page and then applies, instead of failing with "A page is busy. Input locks were not changed." The lock button shows the new state at once, with its spinner until the page has it; a change waiting for one page no longer refuses agents' native right-clicks, held keys, key sequences, wheel and touch on your other tabs.
- `browser_video` records 30 frames a second from Chromium's own screencast of the page while Hronaut shows the tab, instead of copying the page about 9 times a second, so games and animations play smoothly in the video and the app no longer copies and encodes each frame itself; a still page repeats its last frame without using memory, exports use 6 Mbit/s, and a recording may hold 256 MiB.
- A stopped `browser_video` recording can still be edited, rendered, inspected and exported after its tab moves to another site; only recording and resuming need the tab back at the site it started on.
- `browser_key_sequence` stops when the page shows an alert, a confirm or its print dialog, which drop the keys sent while they show, and releases the keys it left down once the dialog closes; before, it played on and reported keys as released that the page never got. A key that goes down after earlier keys were released now leaves the release unconfirmed when it fails, as for the first key.
- `browser_key_sequence` sends its first event at once, as documented, also when its `atMs` is above 0, and reports `startEpochMs` and `sentAtMs` from that first event; a late timer in Hronaut now moves the rest of the schedule as a slow page does, instead of sending the next events with no gap; and a page that delays a sequence by more than 10 seconds in all stops it, instead of keeping the tab busy for minutes.
- Switching a page between Live and Frozen while an agent's long command runs on it now waits for that command, instead of reporting the page's state as unknown after five seconds.
- Opening Developer Tools while an agent's request conditions are still being applied to the page now waits for them and opens, instead of refusing with "Request-condition application is pending".
- Renaming a workspace or changing its color, preferences, agent access or site restrictions while it is busy, such as copying browser data or clearing website data, now waits for that and applies, instead of failing with "Workspace is busy".
- `browser_video` pause, stop, edits and exports asked for while a recording takes its first frame, imports audio, renders or exports now wait for it, instead of failing with "Wait for the current video operation to finish".

## [3.14.24] - 2026-11-07

### Fixed

- `browser_key_sequence` accepts keys by their `KeyboardEvent.code` (`KeyD`, `Digit1`, `ShiftLeft`, `ShiftRight`), and when a page is slow to handle an event, such as a game starting its run on the first key, the rest of the sequence keeps its planned gaps instead of arriving at once; the result reports `scheduleShiftMs`.

## [3.14.23] - 2026-11-07

### Changed

- Agents can now play browser games and other pages that read held keys with `browser_key_sequence`: up to 200 timed key downs and ups over at most 10 seconds, with Shift chords such as a dash jump, sent as native input that reports when each key went. It keeps every rule of `browser_hold_key`, so a pause, your lock or any change on the page stops it and releases the keys it held.
- Agents can now watch a page change live with `browser_frame_stream`: a low-resolution JPEG stream of that page alone, read a few frames at a time after a cursor, with when each frame was drawn, so an agent can see a game react to its keys. Frames stay in memory, stop while the page is hidden, and the stream ends after a minute without a read.

## [3.14.22] - 2026-11-06

### Changed

- A tab's close button is now named **Close tab**, as in Chrome, without Ctrl/Cmd+W, which on a tab in the background closes the shown tab instead.
- A tab's menu now offers **New Tab to the Right** (**New Tab Below** with tabs on the left), which opens the new tab right after that tab, as Chrome does, rather than **New Tab** at the end of the workspace.
- Closing tabs with the mouse in the tab strip above the page keeps the other tabs as wide as they were until the pointer leaves the strip, as Chrome does, so you can close tab after tab without the close button sliding away.
- Site controls can clear a website's data: **Clear data for this website** asks first, then deletes its cookies, including sign-in cookies, its storage and its cache in the tab's workspace, and offers to reload its pages, as in Chrome.
- On Windows, a keyboard's Refresh, Stop, Home and Search keys now reload the page, stop it, open Home and go to the address bar, as in Chrome; they did nothing before.

### Fixed

- Closing a tab a page opened with `window.open()` and no window features now shows the next tab that page opened, or the tab beside it once you have moved on to other tabs, as Chrome does, rather than always going back to the page that opened it; popup windows and pages that close themselves still return to it.
- An agent's click on a website's file field no longer opens the system's file chooser over your window, which held Hronaut until you closed it, even for a page you could not see; the agent uploads files with its upload tool instead.
- A `mailto:`, `tel:` or other app link typed in the address bar now asks and opens in the app your system uses for it, as in Chrome, instead of an error saying workspaces cannot open the address.
- A link click, form submission or a page's own script that leaves a page with unsaved changes now asks **Leave this page?**, as Chrome does, rather than doing nothing at all. An agent's click still leaves the page as it is, without asking you.
- An agent whose click on a link meets a page with unsaved changes is now told that the page stayed open and how to go on, rather than seeing a click that worked and a page that did not change.

## [3.14.21] - 2026-11-06

### Fixed

- A tab whose page crashed now keeps its page's title, as in Chrome, rather than turning into Page unavailable, so pinned crashed tabs, Bookmark all tabs and the tab list agents read still name each page; its icon and the row under the address bar still say the page stopped working.
- When Hronaut's own window page crashes, Hronaut now loads it again with the same tabs, rather than leaving the window blank until you quit.
- Try again on a page that crashed now reloads it as Chrome does, with the page it was opened from as its referrer, rather than opening its address anew.
- **Copy Image** now keeps the image's markup beside the picture, as Chrome does, so a rich text editor pastes the image with its address.
- A misspelled word in Hronaut's own fields, such as the agent card's answer, now offers spelling suggestions and **Add to Dictionary** in its menu, as in a website's field, and those fields follow the **Spell check** setting and languages.
- A page stuck in a loop now says it is not responding, with **Reload** to recover it, once it leaves a key press or click unanswered for 15 seconds, as Chrome does; before, the row never appeared.
- Holding **Ctrl+Tab**, **Ctrl+Shift+Tab** or **Ctrl+Page Down/Up** (and **Cmd+Option+Arrow** on macOS) now keeps moving through the tabs, as in Chrome, rather than moving one tab.
- Ctrl+Tab, Ctrl+1 to 9 and the tab shown after one closes or sleeps no longer go to the tabs of a workspace hidden from the left rail or folded into its All N workspaces row; they follow the tabs on screen.

## [3.14.20] - 2026-11-06

### Changed

- Browsing history and Bookmarks now show each page with the icon a tab showed for it, as Chrome does, rather than a globe beside every page; a page no tab has shown since shows its website's icon. The icons are kept only while the history or the bookmarks hold the page, so clearing the history takes them too.
- The two tabs of a split view now stay paired when you select another tab, open Home or switch workspace, as in Chrome: selecting either of them shows both again, in the same layout, and the tab strip still marks both. The split view used to end for good, and had to be opened again.
- The main window can now be made narrower, down to 600 pixels at the Compact interface size, so it fits half of a 1280, 1366 or 1440-pixel screen beside another app, as Chrome's does; the Comfortable and Large sizes keep room for their larger toolbar. The Issues panel, docked beside the page in a narrow window, now keeps its counts and its Copy button in view.

### Fixed

- A website tab's icon is now sharp when the website offers a large icon beside a small one: as in Chrome, the tab prefers an icon it does not have to scale up, rather than whichever arrived first, often the small one, scaled up and blurred. A small icon that arrives first shows until the larger one does.
- Changing a website's permission in Site controls or Settings now makes Site controls offer to reload its open pages, as Chrome does: a page already using a permission, such as its camera or location, can go on using it until it loads again, and nothing said that a reload applies the change.
- An agent's `browser_press` with `Shift+Insert` or the `Paste` key, or with `Control+V` or `Control+Shift+V` on Windows and Linux, pasted what the person had copied, such as a password, into the agent's page, where the page and the agent could read it; these paste keys are now refused, and agents enter text with `browser_insert_text`.
- The application menu's Undo, Redo, Cut, Copy, Paste, Select All and Toggle Full Screen now follow Hronaut's language, as its other items do, rather than staying in English; on macOS the Edit menu also has Paste and Match Style and Delete, as Chrome's does.
- A website text field's menu offered Paste and Match Style with an image on the clipboard, which has no text to paste, and used that macOS name on Windows and Linux too; as in Chrome, on Windows and Linux it is now named Paste as Plain Text and greyed out until the clipboard holds text, and a misspelled word's menu, which leads with its suggestions, leaves it out.
- A tab whose page was destroyed while the tab stayed open failed with Electron's English "Object has been destroyed" when its tab menu reloaded it, a link was dropped on it, or an agent reloaded, navigated, went Back or Forward in it or stopped it, and a reload first removed the row that said the page was gone; its tab menu's Reload items are now greyed out, Reload Tabs skips it, and each of the others keeps the row and says the page is no longer available and to reopen it from Recently closed.
- Right-clicking the agent card's answer or note field, or selected text in the agent card or a toast, now offers Cut, Copy, Paste and the other editing actions, as in Hronaut's own window; it opened no menu, so pasting an answer took the keyboard.

## [3.14.19] - 2026-11-06

### Changed

- A tab in the tab strip now shows as soon as you press the mouse button on it, as in Chrome, rather than when you let go. Pressing one of several selected tabs keeps them selected so you can drag them together.

### Fixed

- A tab's speaker in the tab strip, and its Playing audio note on Home, no longer flicker off and on through the short pauses in a video, a game or a call: as in Chrome, they stay until 2 seconds after the sound stops, and the tab is not put to sleep in those pauses.
- A tab you close after its page crashed or could not load is now listed in Recently closed by its page's title, or by its address, rather than as Page unavailable or Site unavailable, and it reopens with that title, as in Chrome.
- Undo after closing several tabs at once, the one you were on among them, such as selected tabs or with Close other tabs, now shows that tab again, with the others back behind it, rather than leaving you on the tab that replaced them.
- Clicking or touching a page of a split view whose input you locked now makes it the active pane, so Unlock input beside the address bar acts on it, as after any other click on either page. The page still gets none of it.
- A tab whose page had crashed or could not load now comes back after a restart, or with its archived workspace, by its page's title or its address, as in Chrome, rather than as Page unavailable or Site unavailable.
- History now opens with the keyboard in its search, with the last search selected, as Chrome's History page does, also from Ctrl+H (Cmd+Y on macOS) pressed in a page, which left the keyboard in the website behind the panel. Closing History with the keyboard in it gives the keyboard back to the page, and the key pressed in the page closes History and leaves the keyboard there.
- A drag or a double-click on the split view divider now leaves the keyboard with the page, as in Chrome, so the arrow keys, Home, End and Enter typed next go to the page rather than resizing the split.
- A page that cannot open or stops working in the split view's other pane now says so, in a row named for that pane with its own Try again, as Chrome shows an error page in each pane; the pane showed a blank page.
- Reopening a tab you closed from a split view, with Ctrl/Cmd+Shift+T, Undo or the tab menu's Reopen closed tab, now puts it back beside the page it was shown with, on its side, with the split's layout and proportion and the same pane active, while that page is still the one shown; only the reopened tab was shown, and the page beside it went out of view.

## [3.14.18] - 2026-11-06

### Changed

- Hronaut's window spends less time keeping its tabs up to date while several agents work, so it answers clicks a little sooner: it draws again only the tabs and controls whose part of the browser changed, rather than the whole window with every tab, workspace and closed dialog in it.
- A tab you click, move or mute in the tab strip, or reach with Ctrl+Tab, Ctrl+1 to Ctrl+9 or Ctrl+Shift+Page Up/Down, now shows the change at once, before Hronaut finishes it, so the strip keeps up while several agents work. A sleeping or loading tab still shows once it has woken, and the strip shows Hronaut's own result if it differs.
- The pictures of your tabs in Home's **Tabs** view are now made in the background, as agents' screenshots already were, rather than by the part of Hronaut that runs its window, so the window answers a little sooner while several agents take screenshots. The pictures look as they did.
- Hronaut's window and the panels it opens over the page, such as address suggestions and the tab rail, now load only English and the language you use rather than all seventeen. The window starts drawing sooner, address suggestions appear in about half the time the first time you type, and the three use about 60 MB less memory between them.
- Agents working in tabs you are not looking at no longer make Hronaut's window update its tabs more than ten times a second, so the window spends about a sixth less of its time keeping up while several agents work.

## [3.14.17] - 2026-11-05

### Changed

- Agent calls build less of the browser's state, so Hronaut's window pauses less while several agents work, and their snapshots and screenshots answer sooner.
- Screenshots agents take are made into PNG images in a background thread rather than in the process that runs Hronaut's window, so the window pauses less while several agents work.
- Hronaut Home has three views instead of five: Tabs, Workspaces and Agents. Agents holds the connected agents with their live activity, connecting an agent, the overview and the tool library, and the agent status at the top opens it. Each view is headed by its name and what it holds, with no greeting, and an agent waiting for you is named on one line above every view, with a button that opens its workspace. Workspaces take the whole width.
- Workspace cards on Home are quieter: the name keeps its row, a line under it holds the tab count and the workspace's settings as small icons named in their tooltips (the card's menu names them too), an agent's step reads on two lines, and the count of websites whose data the workspace keeps moves to Copy or move data in the card's menu. The "New workspace" tile and the hint over the list are gone; Create workspace stays above the list. The filters inside each Home view, such as Open and Archived, are small pills under Home's tabs.
- In Home's Tabs view, Interaction locked or Muted is said once beside a workspace's name when all of its open tabs, two or more, have it, instead of on every card, and a sleeping tab without a picture shows its site's icon instead of a moon. In Spanish, French, Italian and Portuguese the counts under the Tabs name use the singular for one open tab, archived workspace or closed tab.

### Fixed

- A held Ctrl+J (Cmd+Option+L on macOS) now opens or closes Downloads once, as in Chrome, and a held Shift+Esc opens the Task manager once. Each repeat the page or Hronaut's window left alone opened or closed them again, so they ended open or closed by chance.
- A website that handles Ctrl/Cmd+F, Ctrl/Cmd+L, Ctrl/Cmd+R, with or without Shift, or Ctrl/Cmd with =, +, - or 0 itself now keeps the key, as in Chrome, such as a web editor's own search, line selection or recent folders, or a design tool zooming its canvas; Hronaut opened Find, went to the address bar, reloaded or zoomed instead. Where the website leaves them alone they still do, once for a held key, as in Chrome: a held Ctrl/Cmd+= or -, Ctrl/Cmd+R or F5 zoomed or reloaded again with each repeat. On Linux and Windows the Super or Windows key no longer works in place of Ctrl with these keys, as in Chrome.
- View Page Source, Save Page As, Print, Find Next and Find Previous chosen with the keyboard, with Enter in the open menu or with Ctrl+F2 or VoiceOver on macOS, now act while a panel in its own window has focus, as when chosen with the mouse, and Back and Forward chosen with the keyboard go back and forward as the toolbar's arrows do.
- A tab left with a click on another tab now gives the address field or Find the keyboard back when you come back to it, as one left with Ctrl+Tab does and as in Chrome; it gave its page the keyboard.
- Keys typed right after Ctrl/Cmd+L, Ctrl/Cmd+F or F6 in a page now go to the field the key opens, as in Chrome, also while Hronaut's window is busy, such as with many tabs open. They could reach the window first and go where it had the keyboard before, such as after the address's text, which the address field then selected along with them.
- A workspace card's open menu on Home now stays put while an agent browses in that workspace. Each page the agent opened drew the whole card again, menu included, under the pointer and the keyboard.

## [3.14.16] - 2026-11-05

### Changed

- Search tabs, opened with Ctrl/Cmd+Shift+A, the tab-search button or the workspace switcher, is now the Tabs view of Hronaut Home, the first of its views, instead of a dialog drawn over the page: it lists the open tabs as cards with their pictures grouped by workspace, with archived workspaces and recently closed tabs, gives its search field the keyboard, and Escape goes back to the page you came from.

### Fixed

- An agent's wheel input, or touch input outside an emulated phone viewport, on a page the person pinched larger now says that the page is pinched and that `browser_zoom` `reset` undoes it, as clicks, hover and drag already did, instead of only that the point must be inside the viewport; a native right-click on a page pinched while the pointer moved to it now gives the pinch as its reason, with the same advice.
- Resetting the zoom, such as with Ctrl/Cmd+0, Reset in the zoom bar or an agent's `browser_zoom` `reset`, now also shows a pinched page's source (a `view-source:` address) at its normal scale again; it stayed pinched, and an agent's native input there kept being refused.
- A website that keeps F11 (Control+Command+F on macOS) to itself no longer holds you in full screen: as in Chrome, the key is the browser's while the window is in full screen, and on a locked page or under Hronaut's dialogs it always toggles full screen.
- A tab you drag no longer carries its internal id: released over a website, the website could read the id from the drop, as text and as the tab's own type. The tab strip still moves the tabs you drag.
- View → Print… chosen from the menu now brings the main window forward first, as Save Page As does, so its print dialog is no longer for a page out of view behind a panel in its own window or in the tray.
- A link, image or text dropped on the address field now takes the place of the address shown, selected, as in Chrome, so Enter opens it and Ctrl+Z brings the address back; it landed where the pointer was in that address, such as right after the current page's address.
- Save Page As on a tab showing an image, a PDF, text or JSON now downloads that file to the name you choose, as Chrome does, suggesting the name its address ends in. It suggested a name ending in .html, wrote a web page showing the file under a name ending in .html instead of the one chosen, and then said it could not save the page.
- A link dropped on a page that does not take it, from another app or the other side of a split view, now opens in a new tab beside the page, as Chrome does. It opened nothing. A file dropped there is still not opened, and Hronaut now says why.
- A website that handles Ctrl/Cmd+D, or Ctrl+H (Cmd+Y on macOS), itself now keeps the key, as in Chrome, such as a web editor adding the next match with Ctrl+D or opening Replace with Ctrl+H, or a design tool duplicating with Cmd+D; Hronaut bookmarked the page or opened history instead. Pressed where the website leaves them alone, they still do.
- An agent's `browser_zoom` `reset` on a page the person pinched larger now answers once the page shows its normal scale. On a busy machine the page could still report its pinched scale right after the answer.

## [3.14.15] - 2026-11-05

### Fixed

- A window whose monitor came back with another display id, as after plugging it into another port or a driver update, opened centered on the primary monitor at the default size; Hronaut's window and a detached panel now open on the monitor their saved place lies on, at their saved size, as in Chrome, and a window no monitor holds any more keeps its size, centered on the primary monitor.
- With Launch minimized on, a window last left maximized or in full screen opened on screen when Hronaut started at sign-in, since Electron shows a hidden window to maximize it; it now stays hidden in the tray and opens maximized or in full screen when the person first shows it.
- A page that put an element in full screen inside another, such as a video inside a player already in full screen, kept the player in full screen when Hronaut asked it to leave, as on switching tabs, so the window stayed in full screen over the next tab; the page now leaves every level, as Chrome does.
- A panel in its own window, such as Page tools, saved whether its window was maximized or in full screen but always opened at its normal size; it now opens maximized or in full screen as it was left.
- An agent's click on a page pinched larger that was still loading scrolled the page to its target and moved the pointer there before it was refused, so the person's pinched view moved and the page could react to a pointer at the wrong place; it is now refused before the page scrolls or the pointer moves.
- A page in a tab out of view that took full screen, as when an agent clicked a video's full screen button there, could stay in full screen inside its page card when the person switched to it about two seconds later; it now leaves full screen there too.
- A panel in its own window that was still opening when an agent showed Hronaut with `browser_show`, which takes no focus, took the focus from the person's app once it had painted; it now stays without focus, as Hronaut's window does.
- A website embedded in another's page, such as an ad or a chat widget, could ask to show notifications on every page that embedded it; as in Chrome, only the page's own website may ask now, a frame of another website is refused without a prompt, and an Allow or Deny saved for one is forgotten.
- Closing a website's permission prompt with Escape or its close button, such as one asking for your location or to show notifications, saved a Deny for the website as clicking Deny does, so it never asked again and Settings listed a choice you did not make; as in Chrome, it now refuses only that request and keeps nothing, so the website may ask again, and a website whose prompt you closed three times is refused without asking for a week, until Hronaut restarts or you decide in Site controls or Settings. Camera, microphone, file and app link prompts, which Hronaut never remembers, still refuse for the page until it loads again.
- A website's request to reach a device on your local network or an app on this device, such as a local development server, to use the fonts on your computer, or to use your MIDI devices showed its Chromium identifier in the permission prompt and in Settings, such as “loopback network”; these requests are now named in the interface language.

## [3.14.14] - 2026-11-04

### Security

- Hronaut now runs on Electron 45.2.3, which backports upstream fixes to Chromium, V8, ANGLE, Dawn, FFmpeg, PDFium, Skia and minigbm; Chromium stays at 156.0.8078.80.

## [3.14.13] - 2026-11-04

### Fixed

- Save Image in a page's context menu was unavailable for an image the page made itself from a `data:` or `blob:` address, such as a chart drawn into an image. It now saves such an image, as in Chrome, and Save Video and Save Audio save such a recording; they still do not open in a new tab.
- On Windows and Linux, opening a page's context menu with Shift+F10 or the Menu key opened it at the mouse pointer, wherever it was, even outside the window; it opens at the focused element or the selection, as in Chrome, and a right-click's menu still opens at the pointer.
- Remove collection in Bookmarks could not be undone, so a slip lost the collection's name and which bookmarks it held; it now shows an Undo toast, as removing a bookmark does, which puts the collection back in its place with its bookmarks and shows it in the panel again.
- Ctrl+Z (Cmd+Z on macOS) did nothing while a drop-down list in Hronaut's window had the keyboard, such as the bookmark filter that Remove collection leaves it in, as if the list had text of its own to undo; it now runs Undo while one is on offer, as it does outside text fields.
- A right-click on a canvas, such as a chart a page draws, now offers **Copy Image**, which copies the picture it shows, as Chrome does, also for a canvas with another website's picture in it, which Chrome leaves unavailable. The menu had only the page's items, so the picture could be had only from a screenshot. Inside a frame of another site, where Electron cannot copy from, the item is unavailable.
- A history file Hronaut could not read, such as one a newer version wrote or a disk error cut short, was replaced by the first visit saved, which lost every visit in it. It is now kept beside the new file as `history.json.unreadable-<UTC time>`, as an unreadable bookmarks file is. Clearing all history, a time range of it or a website's visits also removes the kept files that may hold such visits, even when one of them cannot be removed, and a kept file last written more than 90 days ago, whose visits are therefore all older than the history keeps, goes when Hronaut opens the history.
- **Add “…” to Dictionary** in a text field's context menu added the word only in the page's own workspace, so it stayed underlined as misspelled in every other workspace. It now adds the word for every workspace, as Chrome keeps one dictionary for its profile, and a workspace opened later gets the words the others have.
- With Spell check off, a workspace opened afterwards still checked spelling in its websites' text fields when languages were chosen in Settings, as Electron turns checking on whenever it is given languages. It now stays off, as in every other workspace.
- A page saved with Add current or Ctrl/Cmd+D while the bookmarks panel shows a collection now goes into that collection, as a page added in Chrome's bookmark manager goes into the folder it shows. Ctrl/Cmd+D does the same with the collection the panel last showed while it is closed. It used to go to Unfiled, so the list the panel showed did not have it. A save or load that fails after Ctrl/Cmd+D or the star opened the panel now shows its error there.
- A pinch on a touchpad or touch screen did nothing to a website, as Electron turns pinch zoom off. It now shows the website larger, as in Chrome, up to 3 times on macOS and 4 times elsewhere, and resetting the zoom, such as with Ctrl+0 or Cmd+0, also shows it at its normal scale again. Picking an element, recording steps and capturing an area take the point the pinch shows, and an agent's native clicks, hover and drag refuse a pinched page until its zoom is reset, as its wheel and touch input do.
- A website's own full screen, such as a video player's, in a tab the window did not show, such as one an agent clicked in the background, put the window in full screen and straight back, on macOS with two animations. The window now takes full screen only for the page it shows, in a window that is not minimized or hidden, as in Chrome. A page out of view stays in its page card and leaves full screen once it is shown.

## [3.14.12] - 2026-11-04

### Fixed

- With Find open, pressing Ctrl+F or Cmd+F again, or the Find button, selects the text in its field and keeps the current match, as in Chrome, instead of searching again from the first match.
- Closing Find with Escape or its Close button leaves the current match selected, as in Chrome, so you can copy it, a match in a link gives the link the page's focus, so Enter follows it, and Find opens again on that match; emptying the Find field still clears the selection.
- Up, Down, Page Up and Page Down in the Find field, and Ctrl+Home and Ctrl+End (Control on macOS), scroll the page, as in Chrome, also when a text field in the page was focused; they only moved the caret in the Find field, or did nothing.
- Opening Find with text selected in the page searches for that text, as in Chrome, up to 250 characters, also with Ctrl+F, Cmd+F or the Find button in an open Find bar until you type in it; it opened with the last search. A password field's text is never taken up. Find closed on a match in a frame from the same origin, such as an embedded document, now opens again on that match rather than the one after it.
- Typing a dotted name whose last part is no top-level domain in the address bar, or giving one to `browser_navigate`, such as `node.js`, `index.html` or `package.json`, searches for it, as in Chrome; it opened a site no server answers, such as `https://node.js`. A local network name such as `nas.lan` is searched too, and a port, a path that ends in a slash, as in `nas.lan/`, or two of a path, a query and a fragment open it, now over HTTP, as in Chrome; once visited, typing it in full opens it from history. The page menu's **Go to** now offers any selected web address, such as `example.com`, as Chrome does, not only one written with `https://` or starting with `www.`.
- Switching tabs hides Find and the tab shown again brings it back with its text, its count and the match it was on, as in Chrome, also after Home; it closed Find and ended the page's search, so coming back meant searching again.
- Coming back to a tab you left with the keyboard in the address field or Find's field, such as with Ctrl+Tab, gives that field the keyboard again, as in Chrome: the address field has the text and selection it had and shows no suggestions until you type, and Find's field has its text selected; the page took the keyboard.
- `browser_press` with `Shift+F10` in a page the person had not locked opened Hronaut's page menu as the person's own, at their pointer and over whatever tab they were on, where Paste would give the agent's page their clipboard; on Windows and Linux it now needs a page locked in the trusted UI, where only the page's own menu opens.
- Holding Enter on Add current or Remove current in Bookmarks, on a bookmark's Rename or Edit address, or on Open in background in Bookmarks or History pressed it again with each repeat until the key was let go: the bookmark was removed and added anew without its name or collection, the name or address field opened and closed, and one more tab opened each time; a held Enter now presses it once, as it does Remove.
- With Follow agents on, a page's context menu left open longer than following waits after a click had an agent's tab brought into view under it, and its items, such as Paste, then acted on the page that had left the view. Following now waits while the menu is open and for a few seconds after it closes, and an item whose page is no longer shown says so instead of acting on it.

## [3.14.11] - 2026-11-04

### Fixed

- The command palette, opened with its shortcut while the pointer rests where its list appears, no longer selects the command under the pointer, so Enter runs the command it opened on, and a pointer resting beside its rows no longer selects the one the list scrolls or moves under it; the pointer selects a command once it moves, as before.
- Closing a new tab after you type a second address into it, or a duplicated tab after you type any address into it, no longer takes you back to the tab it was opened from, as in Chrome.
- The tab keys, such as Ctrl+Tab, Ctrl+Page Down and Ctrl+1 to Ctrl+9, pass over the tabs of a workspace folded in the tab strip and leave it folded, as Chrome does with a collapsed tab group.
- Once you press End, Home, Left or Right, or click in the address field, while it fills in the rest of an address, the rest counts as typed, as in Chrome: the suggestions follow the whole address, and going up from them comes back to it rather than to the letters you typed.
- Closing or putting to sleep the tab in view no longer shows a tab of a workspace folded in the tab strip, which then unfolded, while a tab of another workspace is left, as Chrome passes over a collapsed tab group.
- Save as PDF, and saving a recording's video or a HAR file from Hronaut's own controls, into a download folder Hronaut cannot write to, such as on a drive that became read-only, asks where to save the file, over the window you asked from and starting in your Documents folder, as a website download does, instead of failing.
- Page zoom goes through Chrome's steps, from 25% to 500%, in the toolbar, the keys, Ctrl with the mouse wheel and `browser_zoom`, instead of stopping at 50% and 400% with a 60% step Chrome does not have.
- On Windows and Linux, Ctrl+Shift+Minus zooms the page out, as in Chrome, once the page leaves the key alone: JupyterLab, which splits a cell with it, keeps it. A Japanese keyboard's Ctrl+Shift with the minus key no longer zooms in.

## [3.14.10] - 2026-11-04

### Changed

- Hronaut now ships Mediabunny 1.65.0, which exports recorded page videos, and @solana/kit 8.6.0, which Solana wallets use.

## [3.14.9] - 2026-11-04

### Security

- Hronaut now runs on Electron 45.2.2 with Chromium 156.0.8078.80, which brings the 21 security fixes Chrome 156.0.8078.79 shipped on October 29, among them the critical CVE-2026-76024 (MediaStream) and 19 rated high, such as CVE-2026-119262 (V8).

## [3.14.8] - 2026-11-03

### Security

- Hronaut now runs on Electron 45.2.1 with Chromium 156.0.8078.75, which brings Chrome's security fixes of October 27, among them the critical CVE-2026-118306 (FileSystem), CVE-2026-118331 (FileAPI), CVE-2026-118344 (Layout) and CVE-2026-118348 (Skia). Hronaut 3.14.7 ran Chromium 156.0.8078.49, which they affect.

## [3.14.7] - 2026-10-31

### Fixed

- The save dialog of **Save Page As**, and of a download when **Ask where to save each file** is on, now opens in the folder you last saved into from one, as in Chrome; it always opened in the download folder. Choosing a new download folder in Settings, or resetting the download settings, starts it there again.
- As in Chrome, the address bar opens a one-word name followed by a path that ends in a slash, such as `intranet/` or `go/docs/`, or by two of a path, a query and a fragment, such as `wiki/page?id=4`, as a website on the local network over HTTP, instead of searching for it, and reads the page after `view-source:` as a typed address, so `view-source:example.com` shows the source of `https://example.com`; the page there was not read as an address.
- A download into a download folder Hronaut cannot write to, such as one on a drive that became read-only, now asks where to save it, starting in your Documents folder, as in Chrome, instead of failing.
- As in Chrome, text typed in the address bar and not sent is shown again when you come back to its tab, with a keyword search's engine; switching tabs threw it away. A tab that opened another page meanwhile shows that page's address, and so does the address bar when the page moves on while you are no longer typing in it.
- As in Chrome, **Close Tabs to the Right** (**Close Tabs Below** with vertical tabs) on a pinned tab closes the tabs of its workspace that are not pinned; it was always off there.
- Holding Ctrl+W or another browser shortcut pressed in a page no longer sends the key's repeats to the page of the tab shown next, which a web IDE may read as closing an editor; Chrome keeps Ctrl+W from pages. Likewise, a held Escape that ends the screenshot area or the element picker no longer reaches the page.
- As in Chrome, a copy made with **Duplicate Tab** (or **Duplicate Tabs**) and closed right away shows the tab of its workspace you were on again, instead of the tab after the copy.
- As in Chrome, a new tab closed without being used is left out of **Recently closed** and offers no Undo, so **Reopen Closed Tab** (Ctrl/Cmd+Shift+T) brings back the tab you closed before it instead of an empty tab. A pinned tab or a tab with a label is still remembered.
- On Windows and Linux, Ctrl+1 to Ctrl+8 now reach the website in focus first, as in Chrome, so a web editor can use them, such as to go to its first editor group; when the website leaves one alone it goes to that tab, and Ctrl+9 to the last one, with the number row or the numeric keypad. A page locked while an agent works still sends them to the browser, and now also F5, F6, Alt+D and Chrome's other keys a website may keep, which did nothing there.
- On macOS, Control+Page Down and Control+Page Up go to the next and previous tab, and Control+Shift+Page Down and Control+Shift+Page Up move the tab once the website in focus leaves them alone, as in Chrome; they did nothing, and **Keyboard shortcuts** now lists the keys that move the tab there too.

## [3.14.6] - 2026-10-31

### Fixed

- In a workspace limited to listed sites, **Back** and **Forward** could open a page of a site the workspace no longer allowed, past a page Chromium skips, such as one that opened the next by script as a sign-in hop does: only the page next to the current one was checked. Back and Forward now go exactly one page while a page further along is one the workspace may not open.

## [3.14.5] - 2026-10-31

### Fixed

- After an agent's script on a page was interrupted by the page's print dialog or a website's alert or confirm box, the page's own alert, confirm and prompt boxes stayed answered without showing for as long as the script went on running, so a confirm you met on the page was answered for you; a script waiting for something that never came could leave them answered until the page loaded again. This happened while you worked in another app, or when the agent asked for the page's boxes to be answered. The page's boxes now show again once the interrupting box closes, or at once.
- An agent that asked for a page's zoom without saying what to change reset the zoom you had chosen for that site, in that workspace's tabs and after restarting Hronaut. Asking now only reads the zoom, and read-only agent access you set up from now on can read it too.
- Closing Find in page with Escape or its Close button left the keyboard in Hronaut's window, so Space, Page Down and the arrow keys no longer scrolled the page and typing went nowhere. As in Chrome, the page now takes the keyboard back.
- The View menu's Actual Size, Zoom In and Zoom Out zoomed Hronaut Home and a page under Settings, which their keys leave alone, and Home stayed zoomed after restarting Hronaut. Chosen from the menu, they now zoom as their keys do, and Home always opens at 100%, also where it was zoomed before.
- With Follow agents on, an agent working in another tab could take the view while you searched a page with Find, which closed Find and lost your place among its matches. Following now waits while the keyboard is in Find, as it does in the address bar.
- An agent that answered a website's alert or confirm box after you had already answered it answered the page's next box instead, such as one asking to delete something. The tab and the agent's results now name each box, and an agent that passes that name answers only the box it read.
- Clicking a link that only starts a download, or that the website answers with no content, closed Find and lost your place among its matches, though the page stayed. Find now stays open over such a link, as in Chrome, and closes only when another page replaces the one it searched, so it also stays while the next page loads.
- On a very long page, such as a large log, Find said its search failed when the page took more than 5 seconds to count the matches, and Retry failed the same way, though the page had highlighted them. Find now waits for the count, as Chrome does.
- A click in the address bar put the caret where it landed, so a new address typed after it went into the middle of the page's. As in Chrome, the click that puts the keyboard in the field selects the whole address, so typing replaces it; a drag or a second click still selects part of it or places the caret, and a right click selects it before its menu opens.
- Up and Down in the address bar's suggestions went round the rows only, so once a row was highlighted, Enter could not open the text you typed without editing it. As in Chrome, they now go through the rows and back to the text typed, with the rest of an address the field had filled in after it.
- After **Ctrl+Enter** in Find followed the link a match is in, **Back** skipped the page the link left, or did nothing when that page was the tab's first, unless you had clicked or typed in it before. Chromium skips on Back a page that moves on without your activation, and your key went to Find, not to the page. Hronaut now marks the page as activated by you when it follows the link, so Back returns to it.

## [3.14.4] - 2026-10-31

### Fixed

- A website that showed alert or confirm boxes one after another held Hronaut's window: each box had to be answered before anything else worked, and the next one came at once. As in Chrome, from a website's second box onward in a tab, the box now offers to prevent the page from creating more; once you tick it, that website's later boxes in the tab are answered Cancel without showing, until the tab closes.
- When the page you were looking at opened a window while an agent's tool call ran on it, such as a script the agent ran there, the new tab took the view and the keys you were typing, as if you had clicked. It now opens as its workspace's tab without being shown, as one that an agent's click opens, and Follow agents shows it once the agent works in it. A window you open with a click or key press in that page while the agent's call runs still opens in front.
- When you closed a tab behind the one you were looking at, such as from the tab strip, and its page asked to keep unsaved changes, Hronaut asked "Close this tab?" over the other page, so you could not see which page you would discard. As in Chrome, that page now comes into view for the question; if you keep it, you go on editing it, and if you discard it, you are back on the tab you were on. While a split view is open, the question still asks over it, so your split view stays.
- While one page of a split view was in full screen, a window that the other, hidden page opened on its own, such as from a timer, took the view, which ended the split view and the full screen you were watching. That window now opens behind, as one from any tab you are not looking at does.
- A website's alert or confirm box that Hronaut or an agent answered for you stayed on screen, and Hronaut's window did not respond until you clicked it. While Settings or another of Hronaut's own screens covered the pages, such a box even showed on top of it. Hronaut now closes the box once the dialog is answered, and turns down a website's box while its own screens cover the pages.
- While a website showed an alert or confirm box, an agent's request for the page's network requests or browser issues never answered, and neither did the agent's answer to the box after it, so only you could free the page. An agent also could not answer an alert that a page showed as it opened in a new tab. These now answer at once, and the agent can answer the box.
- When an agent's key press, click or script made a website show an alert or confirm box, the agent's call waited for the box and its answer to the box was refused as busy, so only you could answer it; a press or click never returned, and every later call on the tab waited too. The call now returns and says which box the page shows, the agent's other calls on that page say at once that the box holds it, and the agent can answer the box. Closing a tab while its page showed such a box also left Hronaut's window not responding until you clicked the box; the box now closes with the tab.
- When you printed a page, Hronaut stopped watching it for a submitted sign-in form, so signing in after the print dialog closed offered no password save. Printing also ended an element pick or area selection you had started on the page and left its overlay on the page. They now wait until the print dialog closes.
- When an agent's click or other action made the page open its print dialog, Home's activity and the action's audit record showed it as failed, though it had happened, and the agent's result did not say it must not be repeated. It now shows as having unknown effects, as does an action that makes a website show an alert or confirm, and the agent's result says so.

## [3.14.3] - 2026-10-31

### Fixed

- Since 3.14.2, when a form you sent could not reach its website, such as while the computer was offline, Hronaut loaded the form's address again by itself a second later, without what the form sent, so the tab showed whatever that address shows, such as the empty form, instead of the failure. As in Chrome, a page a form sent is no longer loaded again by itself.
- When one of Home's status reads never got an answer, Home stopped updating: the dashboard, the connected agents and their recent steps stayed as they were until Home was reloaded. Home now counts a read with no answer after 10 seconds as failed, shows that it is reconnecting and reads again 2 seconds later.
- When the computer's clock was set back or forward while an agent's step ran, such as on Linux when a clock kept in local time is corrected soon after Hronaut opened at login, the time that step took, shown when you point at it in Home's recent activity, was off by the change, often an hour, or was 0 ms. It is now measured on a clock that setting the computer's clock does not change.
- When the computer's clock was set forward by more than five minutes, such as on Linux when a clock kept in local time is corrected soon after Hronaut opened at login, every agent lost its workspace's write lease at once, and a command an agent was running then, such as a click, had its result discarded as if the workspace had changed. A lease now ends only after its own five minutes, measured on a clock that setting the computer's clock does not change; the end time agents are told is on the computer's clock as it is now.
- When a page showed a frame or other content from a website whose certificate you chose to trust anyway, the address field said "Not secure" only until the tab started opening something else: a link that turned out to be a download, an address that answered with nothing to show or a load you stopped left the same page on screen with the padlock back, and so did a connection lost while the page loaded the rest of its content. As in Chrome, the page now stays "Not secure" until another page replaces it.
- Clearing your history kept the certificates you chose to trust anyway with "Proceed (unsafe)", so those websites' pages kept opening without a warning until Hronaut quit. As in Chrome, clearing history, all of it from the History panel or Settings, a time range or one website's, now forgets them for the websites it clears, and their pages warn you again once Hronaut connects to them anew. Pages of those websites stay "Not secure" until Hronaut quits.
- When Hronaut quit, or could not show its window, while a website asked for a permission such as your location or notifications, the prompt closed as if you had chosen Deny, and Hronaut kept that Deny for the website from then on. A prompt nobody answered now keeps nothing, and the website can ask again.
- A page could ask to open links in other apps over and over, a different kind of link each time, so a new prompt showed as soon as you answered the last one. As in Chrome, once a page asked, it can ask again only after you click, press a key or touch it, in any of its frames; until then, its links to other apps are refused without asking. One Allow also opens a link only once, even when the page asked for it several times while the prompt showed.
- Reload, Back, Forward and a page picked from their history list did nothing at all on a page that asks before you leave it, such as an editor with unsaved changes, and an agent was told the tab had reloaded or gone back. As in Chrome, Hronaut now asks whether to reload or leave the page, and an agent is told that the page stayed open.
- A page that closed itself, such as the "you can close this tab" page a desktop app's sign-in ends on, left its tab open saying the page was no longer available, unless a page had opened it as a window. Its tab now closes, and Reopen closed tab brings it back.
- A window that a page in a tab behind opened, such as on a timer, was shown in place of the page you were looking at and took the keys you were typing; one from a page in another workspace took you to that workspace. It now opens behind the tab you see, or as its workspace's tab without being shown, unless you clicked or typed in that page moments before.

### Security

- follow-redirects 1.16.1 → 1.16.2, which the TRON wallet library (`tronweb`) loads through axios: it fixes an advisory where custom credentials headers could follow a redirect to another site (GHSA-mrwp-f3q8-3g9p).

## [3.14.2] - 2026-10-30

### Fixed

- When the computer's clock was set back while Hronaut ran, such as on Linux when a clock kept in local time is corrected soon after Hronaut opened at login, an agent that had just finished a step showed as working, and an agent that quit stayed listed as connected, for as long as the clock was set back, often an hour. Set forward, agents disappeared at once. Both now keep their own times, and the steps an agent took still show the time they happened.
- When the computer's clock was set back while Hronaut ran, such as on Linux when a clock kept in local time is corrected soon after Hronaut opened at login, your last click or key in a tab could count for a page that opened as long after it as the clock was set back, often an hour, so that page could ask again for a website sign-in you had cancelled. Only a page that opens within a second of your click or key counts as yours, whatever the clock does.
- When the computer's clock was set back or forward while Hronaut ran, such as on Linux when a clock kept in local time is corrected soon after Hronaut opened at login, Memory Saver and the offer to save a password went by the clock. Set forward, Memory Saver put tabs you had just used to sleep at its next check, and a form you sent right after a click or key made before the change got no offer to save its password; set back, tabs stayed awake, and a form a page sent by itself in a tab you had used got the offer, for as long as the clock was set back, often an hour. A two-step sign-in likewise kept or forgot the username from its first step by the clock. These now count time on a clock that setting the computer's clock does not change.
- When the computer's clock was set back or forward while Hronaut ran, more features went by the clock. Set back, a page an agent was working on stopped offering you the take over, and a workspace's blocked navigation attempts left out repeats of the last one, for as long as the clock was set back. The time left that agents were told for a virtual passkey, logpoints, a forced CSS state and a DOM breakpoint was off by the change, and set forward, a reading of a page's React components under way ended with nothing. These now count time on a clock that setting the computer's clock does not change.
- The remaining waits and lifetimes that went by the computer's clock now count time on a clock that setting it does not change: filling a saved password while an agent command finishes, an import preview from another browser, an incident review and its capture, End process in the task manager, the passwords Hronaut suggested, Save Link As names, screenshot comparisons for agents, the Claude Code setup plan, the release history, a live region recording and the tab it keeps awake, the elapsed times of a DOM changes recording, and the element positions an annotated screenshot compares. Set forward, for example, an import preview or incident review expired at once, a live region recording stopped as expired and Memory Saver could put its tab to sleep; set back, an incident review and the tab a live region recording kept awake lasted as much longer. An incident review now also ends at the expiry it shows.
- A tab whose page could not reach its website, such as one Hronaut restored at login before the network was up, kept showing the failure until you reloaded it. As in Chrome, Hronaut now loads such a page again by itself once the computer is online and the tab is in view: 1 s after the failure, then waiting longer after each failed try, up to every 30 minutes. It waits while an agent command runs in the tab, and leaves a refused certificate, other failures and a tab whose network an agent emulates offline or routes as they are.
- On Linux, when Hronaut opened at sign-in before the desktop's tray had started, its tray icon never showed: Chromium places a tray icon in the desktop's tray only if the tray runs and is ready to show icons when the icon is created, and otherwise in an older kind of tray that current desktops do not show. With **Launch minimized**, nothing of Hronaut was visible. Hronaut now follows the desktop's tray on the session bus and creates its icon again once the tray starts, or restarts, so the icon shows there.

## [3.14.1] - 2026-10-30

### Fixed

- A website could read the saved username and password Hronaut was about to fill into it, even when Hronaut then filled nothing, by replacing a JavaScript built-in the fill used and looking at the code that called it. The fill now runs as strict code a website cannot reach, so the website gets the username and password only when Hronaut puts them in its fields.
- A website can no longer change the fields Hronaut sets in a `browser_webmcp` answer, such as its workspace and tab, or send an agent a tool list or tool result past WebMCP's limits, by replacing the JavaScript built-ins that Hronaut's WebMCP code uses in the page. Hronaut now checks the page's answer itself and keeps only the fields it knows, within WebMCP's limits, and the answer's text is compact JSON.
- When a website's WebMCP tool ran but its result or error could not be read, `browser_webmcp` now says the tool ran and may have had effects (`OUTCOME_UNKNOWN` for a result, `TOOL_ERROR` for an error) instead of that it never ran, so an agent does not repeat it.
- The browser issues an agent reads no longer say that Hronaut cancels every HTTP sign-in request a website makes: since 3.14.0 it asks you to sign in for the page's own website, as Chrome does, and the issues now say so.
- A panel moved to its own window and opened while Hronaut was still restoring your workspaces at startup now shows every workspace and tab once they are back. It could show only those restored by the time it opened, until the next change to a tab.
- Hronaut's buttons and menus no longer stop responding when the computer's clock is set back while Hronaut runs, such as on Linux when a clock kept in local time is corrected soon after Hronaut opened at login. Until the clock caught up again, often an hour, clicks in the window did nothing and Settings would not open, while agents could still connect. Tooltips and the pointer in the command and password lists also no longer depend on the clock.
- When an agent opened a tab and sent it on to a page that asks for a username and password before its first page had shown, Hronaut could close the sign-in at once and the website showed its refusal, without you being asked. It now asks you, as it does for any page an agent opens.
- An agent's waits for page text or an element, element and React inspections, frame observations, logpoint source maps and the wait for workspace work at quit no longer go on for an hour when the computer's clock is set back while they run. They end at their own time limits, and so do the short pauses Hronaut keeps after a sign-in closes and after a page's title changes.

## [3.14.0] - 2026-10-29

### Added

- A website that asks for a username and password with HTTP authentication shows Hronaut's sign-in dialog, as Chrome does, instead of its 401 page: it names the website and the workspace, warns on an unencrypted connection, and sends what you type only to that website; the workspace stays signed in to it until Hronaut quits. Hronaut never shows what you type to agents, once you cancel a sign-in the tab's pages, and the tabs they open, cannot ask again by themselves, and an agent waiting for such a page is told that the person was asked to sign in.
- **Proceed (unsafe)** for a website whose certificate is not trusted, as in Chrome: the tab says **Your connection is not private**, and where Chrome would let you go on, **Proceed to** the website asks in Hronaut's own dialog and then trusts that certificate for that website in the workspace until Hronaut quits; its pages show **Not secure**. It is never offered for a website that accepts only secure connections or for a revoked or blocked certificate, and agents cannot choose it.
- **Loop**, **Show Controls** and **Picture in Picture** when you right-click a video, and **Loop** for an audio, as in Chrome, also for one inside a frame of another site: each shows whether it is on for that video or audio and turns it off or on. Picture in Picture shows the video in a small window of its own that stays on top.
- **Not secure** beside an HTTP page's address, as in Chrome, and Site controls now say first whether the connection to the website is secure. A page on this computer, such as `localhost` or `127.0.0.1`, shows the information icon without the warning, as in Chrome, and Site controls say that its connection does not leave the computer.
- **Spell check languages** in **Settings → General**, as in Chrome: on Windows and Linux, websites' text fields can check spelling in several languages at once, chosen from Chromium's dictionaries, instead of only the one for the system language. A text field's **Spell check → Language settings** opens the setting.
- Drag a link from a page or another app onto a tab to open it there, or near a tab's edge or onto a workspace's **New tab** button to open it in a new tab beside that tab or at the end of the workspace, as in Chrome. A marker shows where it will open; dropped text that is no address searches, and a `javascript:` address opens nothing.
- **Suggest Strong Password** in a password field's right-click menu, as in Chrome: Hronaut makes a random password of 15 letters and digits, fills it into the field and the one that confirms it while agents pause, and when the page submits it, offers to save it with a note that nothing else shows it. It is offered while passwords can be saved.
- Hronaut also offers to save a password after a sign-up, password change or other scripted button such as **Create account**, **Register** or **Change password**, not only after logging in, and in a form that changes a password it offers the new password instead of nothing. When such a form has no username, the offer updates the website's only saved password, or else the saved one whose password is the current one you typed, as in Chrome, instead of saving it for an unnamed account.
- Select several tabs of a workspace, as in Chrome: **Ctrl+click** (**Cmd+click** on macOS) adds a tab to the selection or takes it out, and **Shift+click** selects the tabs from the last one clicked. The right-click menu of a selected tab then reloads, duplicates, mutes, pins, unpins or closes them all, **Ctrl/Cmd+W** closes them all, and dragging one of them moves them together.

### Fixed

- Hronaut no longer quits at random while a page uploads a file or other binary data, as X does while you scroll it. Electron 45.0 crashed Hronaut when such a request went out while Hronaut watched the tab's requests; Hronaut now runs on Electron 45.1, which fixes it.
- A tab showing a video in picture-in-picture, its own or an embedded player's, no longer goes to sleep, which closed the video's window: like a tab playing audio, it stays active, as Chrome never discards such a tab. **Put Tab to Sleep** says why, and keeps the tab in view.
- A page's request no longer fails at random with **Failed to fetch** (`net::ERR_FAILED`) just after a one-time request condition or a hold caught a request. Settling the rules a moment later sent the page's request interception to Chromium again, which could cut off a request the page was starting; Hronaut now leaves interception that still covers the rules in place, and ends it once nothing is left to intercept.
- Filling a saved password or importing a browser's cookies no longer fails with **an agent command was still running** while a coding agent such as Claude Code is merely connected. The stream an agent keeps open to hear from Hronaut counted as a command in progress, and with 32 agents connected every request was refused as **Too many active MCP requests**. Home's **active** count and each connection's **Active** label now count only requests in progress.
- When more than 100 agent sessions pile up, Hronaut lets go of one its client left, then one only waiting for messages, and of those the one used longest ago, instead of the oldest session, which could be an agent still at work.
- Changing or resetting the MCP access token, or turning authentication on or off, ends the sessions on the old token at once: agents that can no longer act leave the toolbar and Home instead of staying listed while their stream stays open, and a call one of them had in progress fails at once instead of staying counted as running.
- Pinning a tab moves it to the end of its workspace's pinned tabs, and unpinning one moves it to the first place after them, as in Chrome. A tab kept the place it was opened in among the pinned or the other tabs, so pinning the last tab and then unpinning it sent it back to the far end, or, after a restart, left it first.
- An agent's new tab no longer shows its activity on another tab opened at the same moment. The tab strip, **Follow agents** and the agent's steps could name a tab the person or another agent opened at the same time, even in another workspace, and **Follow agents** could switch the view there.
- Hronaut no longer waits for the system keyring before it opens, as when it starts at sign-in while the keyring stays locked: the window, the tray and the agents' connection open at once, and saved passwords and wallets follow once the keyring is unlocked. Until the request to unlock it was answered, Hronaut showed nothing and agents could not connect.
- When Hronaut cannot start, it now says so and offers to quit, instead of staying open without a window, where opening it again did nothing.
- Opening Hronaut again while it is still starting, as from a launcher just after sign-in, now shows its window once it opens, even when it starts in the tray.
- On Linux, when no keyring answered as Hronaut started, as when you dismissed the request to unlock it, Hronaut no longer protects passwords, session cookies or wallet keys with the key Chromium falls back to then, which every Chromium-based app has. Passwords say a keyring is needed, session cookies are saved as the workspace keeps its other cookies, and wallets ask for a passphrase; restart Hronaut with the keyring unlocked to use it again.

## [3.13.0] - 2026-10-29

### Added

- On macOS, Hronaut's menus have a Mac app's own items, as in Chrome there: **About Hronaut** and **Settings…** (**Cmd+,**) at the top of the Hronaut menu and, before **Quit**, **Services**, **Hide Hronaut** (**Cmd+H**), **Hide Others** (**Cmd+Option+H**) and **Show All**, and a **Window** menu with **Minimize** (**Cmd+M**), **Zoom** and **Bring All to Front**. The Help menu has the system's search of the menus and leaves About to the Hronaut menu, and Help's **Keyboard shortcuts** lists **Cmd+,**.
- **Mute Site** and **Unmute Site** in a tab's menu, as in Chrome: Mute Site mutes the website in every tab of the tab's workspace and on its later pages, while a page of another website plays sound again. Unmuting one tab lasts until its next page of that website. **Settings → Site permissions** and the page's site controls list the website's **Sound** as **Mute**, where Allow or removing it gives the sound back.
- **Use graphics acceleration when available**, as in Chrome: **Settings → Performance → Graphics** turns off drawing with the graphics card, for a computer whose driver leaves windows black, blank or flickering, and turns it on again. Hronaut reads the choice at startup, so Settings asks for a restart until one applies it; resetting Performance turns it back on. A window too black to reach Settings has Chromium's way back, `hronaut --disable-gpu`, which Settings counts as a run without it.
- **Restart** beside a change that applies at the next start, as Chrome's **Relaunch**: **Use graphics acceleration when available** and **Use system title bar** show it with their restart notice. Like Quit, it first asks, as **Restart Hronaut?**, before cancelling downloads in progress, then starts Hronaut again with its command-line switches, except those about one run such as `--disable-gpu`, and its tabs restored; however often it is pressed, Hronaut restarts once.
- **Time range** for clearing history, as in Chrome's Delete browsing data: **Settings → Workspaces & data → Global history** clears the visits of the **Last hour**, **Last 24 hours**, **Last 7 days** or **Last 4 weeks**, or **All time** as before, with the pages visited then in Recently closed and in tabs' Back and Forward lists, and the steps Home's activity feed lists from then. A page visited before keeps those visits. The question before clearing names a range other than All time.
- Two more interface languages: Indonesian and Vietnamese. **System default** picks them from the operating system's language.
- Right-clicking a video now also offers **Copy Video Frame** and **Save Video Frame**, as in Chrome: they copy the picture the video shows to the clipboard or save it as a PNG to your downloads, also for a video inside a frame of the page or one with no address, such as a camera's. A still of a video could be had only from a screenshot of the page. A video that failed to load keeps them unavailable.
- **Ctrl+Enter** in Find (**Control+Return** on macOS) closes it and follows the link the current match is in, as in Chrome. Help's **Keyboard shortcuts** lists it.
- **Spell check** can be turned off, as in Chrome: the **Spell check** switch in **Settings → General**, or **Spell check → Check the spelling of text fields** in a text field's context menu, stops or starts checking spelling for every website and workspace at once. It stays on by default.
- **Open Link in Split View** in a link's context menu, as in Chrome: the link opens in a new tab beside the page, which keeps the keyboard. From a split view, the page and the link's tab take the split side by side, half each, and the tab that was beside the page stays open.
- **Import from browser** reads Chrome's and Chromium's sign-ins on a KDE desktop: their key comes from **KDE Wallet** (through `kwallet-query`), which may ask to open the wallet, as it comes from the Secret Service keyring elsewhere. When the key can't be read, the panel says why and how to fix it: for a missing `secret-tool` or `kwallet-query`, the install command for Ubuntu, Debian, Fedora and Arch with a Copy button; for a locked keyring or wallet, where to unlock it; then Continue again. Cancel stops a key read still waiting for an unlock, and no other keyring or wallet is asked after it.

### Changed

- Hronaut now runs on Electron 45.0 (Chromium 156.0.8078.48), which brings that release's security and stability fixes. A website's request to share the screen, a window or a tab is still refused without asking, now that Electron reports it as its own permission.
- After a restart, only the tabs shown load at once: the window's, and the one each workspace shows, where its agent reads and acts. The others come back asleep with their **Back** and **Forward** pages, scroll and form fields, and load when they are shown or used, as in Chrome, so a restart with dozens of tabs no longer loads them all together. Until then they hold no page, so they start no process of their own.
- Turning off **Automatically sleep inactive tabs** leaves the sleeping tabs asleep until each is shown or used, as in Chrome, instead of loading them all at once.
- Pages opened behind the shown one many at a time, by **Open all**, a workspace template or opening an archived workspace, load three at a time in the order they were opened. Each waits asleep for its turn, without a process of its own, loads at once when it is shown or an agent uses it, and stays asleep when it is put to sleep; a page still loading after 10 seconds lets the next one start.
- Tabs opened many at once, such as dozens an agent opens together, start loading their pages one after another, a moment apart, instead of all in the same instant, so Hronaut keeps answering the window and agents meanwhile: with 45 pages, most of its pauses while they start are about a third as long, and the longest about two thirds.
- Hronaut sends its window the state of the tabs only as fast as the window draws it, leaving it about half its time for clicks and keys, so with many pages loading at once it draws their newest state instead of working through seconds of older ones: with 45 pages opened by an agent, the window's longest pause is less than half of what it was. A page loading behind the shown one may no longer flash its spinner when its load is over within a moment.
- The Claude Code plugin moved to its own repository, [hronaut/hronaut-claude-plugin](https://github.com/hronaut/hronaut-claude-plugin), with its own versions. To keep it updated, add that marketplace instead of hronaut/hronaut: `/plugin marketplace remove hronaut`, then `/plugin marketplace add hronaut/hronaut-claude-plugin` and `/plugin install hronaut@hronaut`.
- The VS Code extension moved to its own repository, [hronaut/hronaut-vscode](https://github.com/hronaut/hronaut-vscode), with its own versions. Install it from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=hronaut.hronaut).
- The Official MCP Registry entry, Hronaut's Windows shortcuts and installed-apps entry, its Linux packages, app menu entry and the launch-at-sign-in entry it writes, and its Scoop manifest now describe it as hronaut.dev does: "A visible desktop browser for coding agents, with a separate workspace for each project."
- Home's Recommend Hronaut copies "I use Hronaut to give my coding agent its own browser and keep mine", with the same link, in every language.
- **About Hronaut** now describes Hronaut the same way as hronaut.dev, in every language.

### Fixed

- An unexpected error inside Hronaut no longer freezes every window, page and agent connection behind an error box that has to be dismissed first, which nobody could do while the window was hidden in the tray. Hronaut writes the error to its log and keeps working.
- Clearing history also clears the steps agents took in that time from their cards and **All steps**, with the pictures of the pages, as it already did for Home's activity feed.
- A page that crashes while it loads shows only the tab's **This page stopped working** notice, as in Chrome, without a **Navigation failed** toast quoting Electron's ERR_FAILED code. `browser_navigate` tells the agent that the page's renderer exited instead of reporting a network failure.
- **Bookmark all tabs** with Bookmarks in its own window always asks for the collection's name. When that window was closed, the window it opened could miss the request and ask nothing.
- A **Copy Image** that fails no longer empties the clipboard: what you had copied before stays there.
- **Resume Page** on Linux shows the page again at once. Freezing a page hides it in Chromium, which resuming does not undo, so a resumed page kept its timers and animations slowed down and reported itself hidden until Hronaut's visibility check, which first asks the page, got its answer, which under load could take long enough to notice. The same goes for an agent's resume (`browser_page_lifecycle`).
- **Debug report** keeps **Refresh** and **Copy report** in view in a short window or dock: the report scrolls as a whole between the panel's header and these buttons, where an empty report pushed them partly out of view and a report with messages could squeeze its list into a small box of its own.
- **Request conditions** no longer refuse a change as if their state were unknown right after a request went through them. An agent turning a rule on or off during the short refresh of the rules that follows, and any change to emulation while a rule a request used up waited for that refresh, were told to clear every condition or to recover them first; the change now waits for the refresh or goes ahead before it. A toggle is still refused while another change to the rules is applying, and the agent is told to retry shortly instead. The rules are refreshed only after a rule was used up, so they no longer show as unconfirmed for a moment after each request, and removing or changing a rule that is refused no longer cancels that refresh, which left them unconfirmed until the next change.
- Hronaut's window stays responsive while many pages load at once. Each change a loading page made, such as its address, title, icon or a cookie, sent every tab to the window, which drew them all again, so dozens of tabs loading together could freeze it for seconds. Changes that come together now reach the window together, at most about 30 times a second.
- With many pages loading at once, the **tab strip** and **rail** draw again only the tabs whose page changed, instead of every tab for each change, work out a tab's tooltip and name for screen readers again only when something they mention changes, and measure themselves again only when what they hold changes, not each time a page gets its title. The address bar and workspace switcher do no work while they are not shown.
- Pages no longer wait for Hronaut before each request they send. Hronaut lists a page's requests itself until the page's debugger takes over, and it now only watches them, so many pages loading at once no longer hold up each other's requests while Hronaut is busy. A request that redirects is listed once for each address it goes to, with that address's status, and a request cleared from the list stays cleared when it ends.
- With many pages loading at once, Hronaut saves the browsing history once a second rather than after each visit and title, and sends the windows only the pages that changed instead of the whole history each time.
- With many tabs open, Hronaut does less work for each change a page makes: **Back** and **Forward** are checked without reading each tab's whole history, a page's requests are found without copying its list of them, and the tabs' history saved for the next start is read again only for the tabs shown and those whose history moved, and written only when it changed. At startup, the saved history and **Recently closed** are read together. Website icons that Electron cannot read itself, such as ICO and SVG on Linux, are decoded one at a time in a page of their own instead of in Hronaut's window, and a page waits for Hronaut once before its scripts run instead of twice.
- When Hronaut exits at once, as it does when closing takes longer than ten seconds, it no longer shows or logs an "Object has been destroyed" error for its open tabs.

## [3.12.0] - 2026-10-25

### Added

- The Bookmarks panel has **Open all (N)** above the list, as Chrome's **Open all** on a bookmark folder: it opens every bookmark the list shows, after the chosen collection and the search, in the list's order, each in a background tab. From 15 tabs on it first asks **Open N tabs?**, and opening stops at the first tab that cannot open, such as at the 50-tab limit, saying how many opened.
- **Bookmark all tabs**, as in Chrome: **Ctrl/Cmd+Shift+D**, **View → Bookmark All Tabs…**, **Bookmark All Tabs…** in a tab's menu or the command palette asks in the Bookmarks panel, or in its own window, what to call a new collection, suggesting the workspace's name, and saves the workspace's open tabs in it in the tab strip's order. A page already in another collection stays there, and the panel says what it added. A website that handles **Ctrl/Cmd+Shift+D** itself keeps the key, as in Chrome.
- **Switch to this tab** in the address bar, as in Chrome: a bookmark or visit already open in another tab offers it, by a click or with **Tab** then **Enter**, and **@tabs** lists the open tabs to switch to.
- **Inline autocomplete** in the address bar, as in Chrome: typing the start of a bookmarked site, or one visited more than once, fills in the rest of its address after what you typed, selected, and **Enter** opens it with its own scheme and port; **Backspace** takes the rest away and the arrow keys go back to what you typed.
- **Link status bubble**, as in Chrome: pointing at a link, or giving one keyboard focus, shows its address in a small bubble at the page's bottom left corner after a short pause; it moves to the bottom right corner out of the pointer's way, widens to the whole address after resting on a long one, and shows nothing for an agent's pointing.
- **Tab to search** in the address bar, as in Chrome: typing a built-in search engine's site, such as `bing.com`, or a start the field fills in to one, offers **Press Tab to search Bing**; **Tab**, or a space after the site, turns the field into a search box for that engine, shown by a chip before the text, and **Backspace** at its start gives the site back.
- **Copy Link to Highlight**, as in Chrome: text selected on a page offers it in the page's context menu, after **Copy**, and copies a link to the page that opens it scrolled to that text, highlighted. The link takes whole words, and the words around text the page holds more than once.
- **Create QR Code**, as in Chrome: a web page's context menu offers **Create QR Code for this Page** after **Print**, and an image's menu offers **Create QR Code for this Image**. A dialog shows the address's QR code, which can be edited, copied as an image or downloaded as `qrcode_<host>.png`.
- Eight more interface languages: Italian, Brazilian Portuguese, Turkish, Hindi, Japanese, Korean, Simplified Chinese and Traditional Chinese. **System default** picks them from the operating system's language, with Chinese for Taiwan, Hong Kong and Macau, or written in Traditional script, shown in Traditional Chinese.
- **Site search**, as in Chrome: **Settings → Search engine → Site search** adds shortcuts, each with a name and a URL with `%s` for the search terms; a shortcut typed in the address bar offers **Press Tab to search** that site, and **Tab** or a space after it searches the site for what you type next.
- **Use secure DNS**, as in Chrome: **Settings → Workspaces & data → Secure DNS** keeps Chromium's automatic secure DNS by default, can send every lookup to Cloudflare, Google Public DNS, Quad9 or a custom DNS over HTTPS provider, or can be turned off. A change applies at once and from startup on, the hosts file, `localhost` and IP addresses keep working in every mode, and resetting Workspaces & data puts the automatic default back.

## [3.11.0] - 2026-10-24

### Added

- While files download, Hronaut's taskbar buttons on Windows, its Dock icon on macOS and its launcher icon on Linux desktops that show it, such as Ubuntu's, show how far the downloads have come (on macOS while every file's size is known), and on macOS and Linux how many are under way, as in Chrome.
- A cancelled or failed download in **Downloads** now offers **Retry**, as in Chrome, which downloads it again in its workspace, with that workspace's cookies, as a new entry; the old one stays. It also works after a restart for a download whose address Hronaut kept in full, with nothing redacted or cut, and agents can do the same with `retry` in `browser_downloads`.
- **Task manager**, as in Chrome: **Shift+Esc** on Windows and Linux, **View → Task manager** or the command palette lists Hronaut's processes with the memory, CPU and process ID of each, refreshed every second, and the tabs, subframes and Developer Tools each page process runs. **End process** ends a tab's page process, and the tab then says the page process was terminated, with **Try again** to load it in a new one.
- A completed download can be dragged out of **Downloads** by its icon or name, as in Chrome, onto a folder, another app or a page, which gets the file itself.
- **Bookmarks** can be exported to and imported from an HTML bookmarks file, as in Chrome's bookmark manager, so they move between Hronaut and Chrome, Firefox, Safari or Edge; imported folders become collections.

### Changed

- **Ctrl/Cmd+Shift+T**, a **Recently closed** entry and **Undo** after closing a tab bring the tab back with its **Back** and **Forward** pages, scrolled to where it was, as in Chrome, and loading it again no longer counts another visit in History.
- After a restart, tabs come back with their **Back** and **Forward** pages, scrolled to where they were and with what was typed into their forms, as in Chrome; password fields are never saved.
- After a restart, sites that keep a sign-in in a cookie without an expiry, called a session cookie, still have it, as in Chrome when it continues where you left off; Hronaut keeps those cookies with the workspace's other data, encrypted by the system's secret storage where it has one, and deletes them with the workspace.
- **Recently closed** and **Ctrl/Cmd+Shift+T** now keep the tabs closed before a restart, as in Chrome, and such a tab reopens with its **Back** and **Forward** pages, scrolled to where it was.
- **Downloads** now keeps its list across a restart, as Chrome keeps its download history, so a file downloaded before quitting can still be found and shown in its folder there.

### Fixed

- A screenshot of a tab that is not on screen, such as while Hronaut's window is minimized, no longer occasionally waits 15 seconds and fails when the page shows nothing new: Hronaut now asks the page to draw again.
- After a Hronaut dialog over a page, such as **Close this tab?** or **Leave this page?** answered with **Keep editing**, or a website's permission request, the keyboard is back on the page, as in Chrome, instead of on a control of Hronaut's window.
- On Windows and Linux, with a keyboard layout such as German, **Ctrl+Shift** with the **+** key or the **#** key under a Hronaut dialog or the command palette no longer zooms the page behind it or opens **Keyboard shortcuts** in the dialog's place.
- When the page changes while an agent saves its screenshot with `browser_screenshot_save` and the capture fails, the agent is told the page changed and to save again, instead of getting Chromium's own error, such as `UnknownVizError`.
- A link that opens a new tab, such as one with `target="_blank"`, a middle-click or **Open link in new tab**, and turns out to download a file no longer leaves an empty tab behind: the tab closes once the download has its file, as in Chrome, and the page it was opened from shows again.
- Clearing the history or removing a page from it, in the **History** panel, in **Settings → Workspaces & data** or by an agent, also takes those pages out of the **Back** and **Forward** lists of open tabs, as in Chrome, so **Back** no longer leads to them; an agent clearing a website's history changes only its own workspace's tabs.
- The **Downloads** panel shows a download at 99% until its last byte is in, as Chrome does, instead of at 100% while it still has bytes to go.
- A Hronaut question asked while its window is still starting, such as **MCP server failed to start** when another app uses Hronaut's port at launch, now shows in Hronaut's own dialog once the window has loaded, instead of in a system dialog.
- With **Ask where to save each file** on, a download is listed in **Downloads**, which then opens, once you choose where to save it, and cancelling the save dialog no longer leaves a **Cancelled** row behind, as in Chrome.
- With a keyboard layout such as French AZERTY, where the number row types characters like & or -, **Ctrl/Cmd** with those keys now selects that tab, as in Chrome: **Ctrl+&** did nothing and Ctrl with the **-** on the 6 key zoomed out.

## [3.10.0] - 2026-10-24

### Added

- On Windows and Linux, **Ctrl+Shift+Page Down** and **Ctrl+Shift+Page Up** move the tab in view after the next or before the previous of its workspace's tabs, as in Chrome, from the page or from Hronaut's window. Pinned tabs move among the pinned ones, and a tab at either end stays where it is. A website that handles one of these keys itself, such as a web code editor moving its own editor tab, keeps it.
- On Windows and Linux, **F6** and **Shift+F6** go from the page to the address bar and from Hronaut's window back to the page, as in Chrome, so the keyboard alone can return to the page from the address bar or the tab list. From Home, which has no address bar, they go to Hronaut's window. A website that handles the key itself keeps it.
- On Windows and Linux, **Ctrl+F4** closes the tab in view, as **Ctrl+W** does and as in Chrome, from the page or from Hronaut's window.
- On Windows and Linux, **Ctrl+E** goes to the address bar and **Alt+Home** opens Home, as in Chrome, from the page or from Hronaut's window. A website that handles one of these keys itself, such as a web document editor centring a paragraph with **Ctrl+E**, keeps it.
- On Windows and Linux, **Esc** pressed on a page that is loading stops it, as in Chrome. A website that handles the key itself, such as a web code editor, keeps it, and **Esc** in Hronaut's window or from an agent leaves the page loading.
- **Ctrl+Shift+J** (**Cmd+Option+J** on macOS) opens Developer Tools on the Console, with the keyboard in its prompt, or turns open ones to it, as in Chrome.

### Changed

- Hronaut's confirmations before a change it cannot undo, such as removing a wallet, clearing history or a website's cookies, deleting a workspace or turning MCP authentication off, now appear as Hronaut dialogs over the window instead of system dialogs. The question is the headline with what it means under it, in the interface language, and **Cancel** is focused, so **Enter** and **Escape** keep things as they are. A second click while the question waits asks nothing more.
- **Set up Claude Code** now asks you to confirm the change in a Hronaut dialog over the window instead of a system dialog. It shows the change as a diff: the settings file, the `hronaut` entry Hronaut writes, the entry it replaces, if any, and the name of the backup. The token still appears only as `•••`. Cancel stays focused, and a key still held from Home never confirms. Only Hronaut's window can answer the dialog, never Home. When the window is hidden, minimized or not loaded yet, a system dialog still asks.
- When saved workspaces cannot be opened at startup, Hronaut now says so in a small window of its own, in the interface language and theme, instead of a system dialog. **Quit** is focused, and the keyboard quits only once the window has had the focus for a moment, so a key held from before it appeared does nothing. The system dialog is left for when that window cannot open or loses its page.

### Fixed

- A Hronaut dialog that appears while **Edit workspace** or **Search tabs** is open, such as a website's permission request, now keeps the focus on its safe answer. The open panel took the focus back, so **Enter** pressed the panel's close button and **Tab** could not reach the dialog's other answer.
- On Windows and Linux, browser keys now do nothing while a Hronaut dialog or the command palette is open, so they no longer act on the page behind it or take the dialog's place. **Ctrl+R** and **F5** reloaded the page, **Ctrl+Plus** and **Ctrl+Minus** zoomed it, **Alt+D** took the keyboard out of the dialog to the address bar, and **Ctrl+Shift+P** and **Ctrl+Shift+/** put the command palette or Keyboard shortcuts in the dialog's place. Quitting with **Ctrl+Q** still works there.
- **Home**, **End** and the arrow keys pressed with **Alt**, **Ctrl** or **Cmd** no longer move the keyboard along the tabs, a settings choice such as the theme or the search engine, or a workspace's colors, nor resize a panel or the tab list, so they act as they do elsewhere in Hronaut's window. **Alt+Left** and **Alt+Right** on a tab moved the keyboard to the tab before or after instead of going back or forward, and **Alt+Left** on a theme chose another theme.

## [3.9.0] - 2026-10-24

### Changed

- Hronaut's own questions now appear as Hronaut dialogs over the window instead of system dialogs: saving or updating a password a page submitted, leaving or closing a page that asks to confirm, quitting with downloads in progress, reading another browser's cookies to import them, importing a password file, and the MCP server failing to start. The password dialog names the website and shows the username the page sent apart from Hronaut's words. Quitting with downloads in progress brings the window forward to ask, even from the tray; the others still use the system dialog while Hronaut's window is hidden, minimized or not loaded yet, and none of them asks once Hronaut is quitting.
- A new wallet's recovery phrase now appears in a Hronaut dialog over the window instead of a system dialog, as a numbered list of its words under the wallet's name, with what keeping it means. The words cannot be selected or copied, and while the phrase is on screen Hronaut asks the system to keep the window out of screen recordings and screen sharing, which Windows honors and macOS honors except for apps that record through ScreenCaptureKit. When the window is hidden or minimized, the system dialog still asks.

### Fixed

- A workspace Hronaut was deleting when it stopped, such as in a crash or a power cut before the deletion finished, now comes back with its tabs at the next start. It came back without them.
- Hronaut for Intel Macs and for arm64 Linux starts again. Their downloads lacked their build of `@node-rs/argon2`, which Hronaut loads at launch to protect wallet keys, so they stopped with "A JavaScript error occurred in the main process". The macOS and the Linux release each build the x64 and the arm64 app on one computer, where npm installs only that computer's native packages; they now install both CPUs' packages exactly as `package-lock.json` pins them before they build, and fail when an app lacks one built for its CPU.
- Opening a panel with a click or a key, such as **Search tabs**, no longer shows the tooltip of whatever lands under the resting pointer, such as a tab's address over the panel. Tooltips come back once the pointer moves.

### Security

- fast-uri 3.1.8 → 3.1.9, which the MCP library (`@modelcontextprotocol/sdk`) loads through Ajv: it fixes four URI parsing and normalization advisories (GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr, GHSA-333x-w4r6-6crp).

## [3.8.0] - 2026-10-23

### Changed

- `browser_new_tab`'s description now tells agents it answers while the new tab's page may still be loading, and to wait for it with `browser_wait` before clicking, pressing keys or reading the page, which an action meeting the first load's commit is rejected for. The starter workflows that open a page and then inspect it now wait for it the same way.
- Claude Code can install Hronaut as a plugin from this repository: `/plugin marketplace add hronaut/hronaut`, then `/plugin install hronaut@hronaut`, adds Hronaut's MCP server and the Hronaut skill, instead of copying a `claude mcp add` command from Home, which stored the owner token in Claude Code's settings. The plugin reads the token from Hronaut's profile each time it connects.
- A website's permission request, such as for your location, camera or notifications, now appears as a Hronaut dialog over the page instead of a system dialog. It speaks the interface language, follows your theme, shows what the website asks for with an icon, the website it is embedded in and the workspace your choice is remembered in, and keeps **Deny** focused, so **Enter** and **Escape** never allow. Its buttons take no click or key until it has been on screen for a moment with Hronaut's window in front, so a click or key meant for the page can't allow it. The notice that a website can't use a protected file or folder, such as your home folder, is a Hronaut dialog too. While Hronaut's window is hidden or minimized, the system dialog still asks.
- A VS Code extension in `extensions/vscode` gives VS Code's agents, such as GitHub Copilot's agent mode, Hronaut's MCP server without an `mcp.json` entry. It reads the token from Hronaut's profile when VS Code starts the server. The **VS Code extension** workflow builds it for the VS Code Marketplace and Open VSX.

### Fixed

- The address bar's suggestions now stay on screen while they change, as Chrome's do, such as when a page finishes loading in another tab and its visit joins them. They hid and shrank to a line until the new ones were drawn, so the list blinked, and a click on a row in that moment missed it.
- The signatures and keys of more shared and signed links are now redacted wherever Hronaut redacts signed links: SharePoint and OneDrive for work downloads (`tempauth`), personal OneDrive shares (`authkey`), Dropbox shares (`rlkey`), Google Drive shares (`resourcekey`), Discord attachments (`hm`), Facebook, Instagram and Messenger files (`oh`), links signed with `hmac`, such as Shopify's, and nginx secure links (`md5`). Download records and `browser_downloads`, network requests, HAR and cURL copies, and the links of snapshots and frames kept them, so whoever read them could fetch the file.
- Closing or deleting a workspace while it downloads no longer cancels its downloads: they finish, as Chrome's do when their tab or window closes, and a paused one can still be resumed. Its cookies, site data and cache are still deleted at once, and the rest of its storage once its downloads end. Closing a workspace closed every connection of its storage, so a download over HTTP/2, as most websites serve files, was cancelled and its partial file deleted.
- The browsing history now counts visits and keeps titles as Chrome does. Reloading a page, or following a link to a section of it, moves it to the top without counting another visit, so a page reloaded 20 times no longer shows "21 visits" and leads the list. The history also keeps only the titles a page sets until it finishes loading or in the 5 seconds after, at most 10 for each page, and a single-page app's route gets its own. So a title a page sets after it loaded to get attention, such as an unread count, a chat message or a timer, no longer replaces its name, and such a page no longer rewrites the history file every second. As in Chrome, a single-page app that changes its address can still give each address up to 10 titles.
- A page opened from a restored, duplicated or woken tab while the page it loaded again was still loading, such as through a link while an image of that page still loaded, now joins the browsing history. Such a tab left out of the history every page opened in it before a page finished loading.
- A sent EVM transaction no longer turns `failed` as replaced when it was mined but the node has lost it, such as a load-balanced node answering from a backend that lags behind, or a node that pruned old transactions. Hronaut now counts a transaction replaced only once it finds the block in which the account used the nonce and that block does not hold the transaction.

### Security

- Hronaut now runs on Electron 44.9.3, which no longer trusts the compromised eMudhra intermediate certificates, so a website can't be impersonated with a certificate they issued.
- The MCP server now parses requests with body-parser 2.4.0, which fixes a denial of service where bytes after a compressed request body kept the server busy.

## [3.7.0] - 2026-10-23

### Changed

- Home's title bar now shows the Home button's icon in the same badge as Settings' title, instead of Hronaut's logo, and the command palette's Home command uses that icon too instead of a house, so Home looks the same everywhere it appears.
- A middle-click or **Ctrl+click** (**Cmd+click** on a Mac) on a bookmark in **Bookmarks** or a page in **Browsing history** now opens it in a new tab behind and keeps the panel open, as in Chrome, and with **Shift** held opens it in front. These clicks opened it in front and closed the panel like a plain click, so opening several took the **Open in background tab** button each time.
- Right-clicking the address bar now offers **Paste and Go to** the copied address after **Paste**, or **Paste and Search for** copied text that is not an address, as Chrome does, which opens it in the current tab as Enter would. The text is read as Chrome's address bar reads a paste: an address split over lines opens whole, lines of words keep a space between them, and a leading `javascript:` is dropped, so pasted script is searched for and never run. With nothing on the clipboard to open, the item reads **Paste and Go** and is disabled.
- A middle-click on a row of the address bar's suggestions now opens it in a new tab behind the current one, as in Chrome, where it only closed the suggestions. The address field keeps the keyboard, the typed text and its suggestions, to open another row behind or edit the text, and so does **Alt+Shift+Enter** (**Cmd+Return** on a Mac), which closed the suggestions.
- Hronaut no longer keeps compatibility with data and versions older than this release: a wallet transaction simulation's revert reason is now saved as its own field, so reasons saved by older versions show as a plain simulation failure, and older versions cannot read wallet requests saved by this one; bookmark files are no longer tested to stay readable by Hronaut 2.18; and the message shown when saved workspaces cannot be read no longer suggests switching to another Hronaut version.
- Site permission decisions saved by early versions of Hronaut are no longer read, including decisions listed under **All workspaces** in **Settings → Site permissions**, so Hronaut asks again the next time such a website requests that permission. Every saved decision now belongs to the workspace it was made in, and Site controls can reset each one it shows.
- Hronaut no longer cleans up or upgrades data left by early versions. Startup stops removing the old shared browser profile's data. A wallet vault from before version 2 is no longer deleted with its pending requests: the wallet reports that its data failed integrity checks and stays off, watch-only wallets included, until `vault.json` and `requests.json` are deleted from the profile's `wallet` folder by hand. Old plaintext wallet policy, permission and usage files are left alone and grant nothing. Task-run history from before saved tasks is refused, and a human-decision history saved before its size was budgeted is no longer trimmed to fit. Action-audit receipts saved before decisions kept their authorization and observations their write lease, observation generation and evidence coverage can no longer be read, and when the next recording in its workspace starts, an interrupted recording of that kind leaves the list and its journal is kept beside the others as `<run id>.jsonl.unverified`, so it cannot keep recordings from starting there. `browser_task_runs` summaries now report only `outcome` and `reasonCode`, without the duplicate `state` and `terminalReason` fields.
- Workspaces, tabs and titles saved by early versions of Hronaut are no longer repaired or upgraded when Hronaut starts. A saved workspace without its own site data, without a kind or **Site access** settings, with a name that has line breaks or invisible formatting, or with a **Site access** rule whose `*` is misplaced, and a public observer workspace limited to no site or to every subdomain of one, now stops startup with the saved-workspaces notice, leaving the file and site data as they are, instead of being dropped or fixed quietly. A bookmark or history title cut inside a sign-in name and password by an early version is no longer replaced with the page address. Profiles saved by this version are not affected. A workspace name given from now on also loses the code points that Hronaut's version of Unicode does not assign yet, such as an emoji newer than it, as it loses invisible formatting, so a later update cannot make the saved name stop startup.
- With **Collapse tab rail when not in use** on, resting the pointer on the folded tab rail now opens it over the page, as in Zen browser, instead of pushing the page aside: the page keeps its size and place and goes on playing and updating under the rail, and a click or scroll just beside the open rail still reaches the page. The open rail looks and works as before, and folds away when the pointer leaves it, on **Esc**, when a dialog opens, when a page goes full screen or when the window loses focus. Opening the rail from the keyboard still opens it beside the page.

### Fixed

- Pasting into the address bar, by key or from its menu, now drops a leading `javascript:` and joins an address split over lines, as Chrome's address bar does, and so does dropping such text on it from a page, which then replaces the field's text and gives the field the keyboard with the text selected, as in Chrome. The text went in as copied, so `javascript:` text copied from a page, pasted and entered, ran as script in the tab.
- While a notification such as **Tab closed** shows at the bottom of the page, the page now gets clicks and wheel scrolling right beside it. The notification's view kept about 10 px of transparent room around it for a shadow, and that room took the page's clicks and wheel. The notification has no outer shadow now.
- A panel opened in its own window, such as **Console** or **Network**, now shows Hronaut's themed tooltips on its controls, as the main window does. It showed the operating system's tooltips instead, in the system's colors and font.
- An approval or allowance of exactly 2^96 − 1 or 2^128 − 1, the maximum of a 96- or 128-bit allowance, now counts as unlimited, as tokens such as UNI and COMP, which store allowances in 96 bits, treat it: the approval dialog and typed-data permits warn about it, a wallet policy sends such an approval transaction to a person, and `wallet_balance` marks the allowance `unlimited`. Only amounts of at least 2^160 − 1 counted before, so such a token's maximum approval read as a large, limited amount.
- A `browser_task_runs` success claim left in its verification, as when the connection loses permission while the claim is saved, now times out like a running task when its heartbeat or deadline passes. It kept reporting `running` with a heartbeat deadline in the past. A claim made in time still succeeds when Hronaut's second look at its evidence ends after the heartbeat or the deadline.
- A link or form on a dApp that starts a download, or that the server answers with no content, no longer cancels the page's pending wallet requests or returns it to its default network. The page stays, so its requests and network now stay too, and they end only when another document, or an error page, replaces it. A connection that breaks after the page appeared keeps them as well, and a request the page makes while the next page is still loading now ends when that page replaces it, instead of carrying over to the next page.
- An action-audit recording whose journal was cut off when Hronaut stopped while writing it no longer keeps every later recording in its workspace from starting. When the next recording starts, the cut-off one leaves the list and its journal, with every receipt saved before the cut, is kept beside the others as `<run id>.jsonl.unverified`. Retiring the oldest of three recordings no longer leaves its journal behind, unlisted, when removing it fails or Hronaut stops meanwhile, which also kept every later recording from starting.

### Known issues

- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.

## [3.6.0] - 2026-10-23

### Changed

- **General** is now the first section in **Settings**, and Settings and the command palette's **Settings** command open on it, as other apps' settings do. Before, Settings listed and opened **Appearance** first.
- Right-clicking a video or audio on a page now offers **Open Video in New Tab**, **Save Video** and **Copy Video Address** (or the same for audio), as Chrome does. The menu had nothing for them, so a video or audio could not be opened or saved by itself. As in Chrome, a stream the page builds itself, which Chromium cannot save, keeps Open and Save unavailable, and as for an image, only an http or https address opens or saves.
- On Windows and macOS, right-clicking a text field on a page or in Hronaut's own window, such as the address bar, now offers **Emoji** (**Emoji & Symbols** on macOS) first, which opens the system's emoji picker, as Chrome does. Linux has no system emoji picker, so its menus are unchanged.
- **Shift+Delete** (**Shift+Fn+Delete** on a Mac laptop) on a visit highlighted in the address bar's suggestions now forgets that visit, as removing it in History does, and highlights the suggestion in its place, as in Chrome. The address bar kept suggesting every visit until it was removed in History. A highlighted bookmark stays.
- Right-clicking an email link on a page now offers **Copy Email Address**, which copies the address alone, as Chrome does. **Copy Link Address** copied the whole link, with `mailto:`, any subject or body and its escaped characters, such as `mailto:support%40example.com?subject=Hi` for support@example.com.
- Right-clicking inside a frame of a page, such as an embedded payment form, now offers **View Frame Source** and **Reload Frame**, as Chrome does. The menu offered only the page's own source and reload, so a frame could not be reloaded or its source viewed by itself.
- A middle-click on the toolbar's **Back**, **Forward** or **Reload** now opens that page in a new tab behind the current one, with the tab's history, as in Chrome. So does **Ctrl+click** (**Cmd+click** on a Mac) on Back or Forward, and with **Shift** held Back and Forward open it in front. **Shift+click** or **Ctrl+click** on Reload now reloads without the cache, and **Cmd+click** on a Mac opens the page in a new tab behind. These clicks went back, forward or reloaded in the current tab, so the page could not be opened beside the one shown.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.5.0] - 2026-10-22

### Changed

- With **Collapse tab rail when not in use** on, the rail now slides closed over 300 ms, starting and ending gently, instead of shutting in 140 ms at full speed. The pause before it starts to close and opening it again are unchanged, and with reduced motion turned on in the system it still closes at once.
- **Ctrl/Cmd+P**, **View → Print…** and **Print…** in a page's context menu now open the system's print dialog for the page, where you can also save it as PDF, as in Chrome. Hronaut had no way to print a page. A website that handles the key itself, such as an online editor printing its document, keeps it, and a key an agent sends stays with the page. Nothing prints while a Hronaut dialog covers the page, on a locked tab or while an agent is sending the page input, and a page an agent is working on asks you to take over or pause its agents first, since the dialog holds the page still until it closes.
- **Ctrl/Cmd+G** and **Ctrl/Cmd+Shift+G**, and on Windows and Linux **F3** and **Shift+F3**, now go to the next and previous match of **Find**, as in Chrome, from the page or the Find field, and **Edit → Find Next** and **Find Previous** do the same; with Find closed they open it and search for its last text again. Hronaut did nothing with these keys. A website that handles one of them itself, such as a web editor going to a line with Ctrl+G, keeps it, and a key an agent sends stays with the page.
- MCP authentication is now on for a new profile: agents connect with the profile's token, which Hronaut Home's setup commands and configurations already include. Before, a new Hronaut let any process on the computer control its browser until **Require MCP authentication** was turned on in **Settings → MCP security**. A profile from an earlier version keeps the setting it saved, so agents set up without a token keep working; turn the setting on there to require the token. **Reset to default** now turns authentication on, where it turned it off for a listener on this computer alone.
- **Set up Claude Code** on Home now works with MCP authentication on. The entry it adds to Claude Code's `~/.claude.json` sends the profile's token in an `Authorization: Bearer` header, as the copied `claude mcp add` command does; Home and Hronaut's confirmation dialog show the token as `•••`, and on macOS and Linux the file is then readable only by you. An entry for this address that sends no credential Hronaut takes is offered as **Update Claude Code**; one with a capability profile's credential is left as it is. Before, the setup was available only with authentication off.
- **Find a section** in Settings now also finds a section by the settings in it, such as `tray`, `sound`, `port`, `token`, `history` or `license key`, in every interface language and in other forms of a word, so `ключ лицензии` finds **License** and `updated` finds **Updates**. A section whose name or description has the words comes first, and Enter opens it. Before, it matched only section names and their short descriptions, so searching for a setting by its name found nothing. Its rows are grouped under headings such as **Window**, **Startup and tray** and **Agent activity** instead of one long list.
- **Settings** reads more plainly and has fewer extra controls. **Workspaces & data** says how to start when there are no workspaces instead of showing an empty box, and **Clear history…** no longer comes with a **What to clear** choice whose only option was History. **Updates** has one **Check now** button instead of a second **Check again** in its status card. On Linux without a keyring, **Passwords** and **License** now say that a keyring such as GNOME Keyring or KDE Wallet is needed and how to get one, and **Wallets** that a passphrase you choose protects them, instead of naming `basic_text`, Argon2id or a "secure storage backend". **Search engine**, **Downloads** and **Performance** describe what agents do in words instead of `browser_navigate`, "MCP tabs" and a "human dialog".
- **Settings → MCP security** now opens on the capability profiles there are, with **New capability profile** to open the form for one, instead of always showing the whole form. **Cancel** closes and empties the form, and once a profile is created the form closes and the focus moves to its new credential.
- **Settings** has a new **General** section with the interface language, **Startup and tray**, and **Agent activity** (attention sound, agent cursors and the pinned live status), which were in **Appearance**. **Appearance** keeps the theme, interface size, tab position and title bar, and **Reset to default** in each section now sets back only that section's settings; it used to reset the language, startup and agent settings together with the theme.
- Right-clicking **Back** or **Forward** in the toolbar, holding it down, or, on Windows and Linux, pressing the menu key on it now lists the pages it goes through, up to 12 and nearest first, with **Show Full History** at the end, as in Chrome; pick a page to go straight to it. Hronaut's arrows went only one page at a time. Their tooltips say how to open the list.
- In the address bar, **Ctrl+Enter** now adds `www.` and `.com` to a site name, so `example` opens `www.example.com`, and **Alt+Enter** (**Option+Return** on macOS) opens the address or the highlighted suggestion in a new tab of the same workspace, as in Chrome. **Alt+Shift+Enter**, or **Cmd+Return** on macOS, opens it in a new tab behind the current one and keeps the typed text, and **Cmd+Shift+Return** opens it in a new tab in front. These keys did nothing before.
- **Ctrl+U** (**Cmd+Option+U** on macOS), **View → View Page Source** and **View Page Source** in a website's context menu now open the page's source in a new tab beside it, in the same workspace, as in Chrome. A website that handles the key itself keeps it, a key an agent sends stays with the page, and nothing opens while a Hronaut dialog covers the page.
- **Ctrl+J** (**Cmd+Option+L** on macOS) and **View → Downloads** now open the downloads panel, and close it again, as Chrome's key opens its downloads. A website that handles the key itself, such as a web editor showing its own panel, keeps it, a key an agent sends stays with the page, and a page in full screen leaves it so the panel shows. Over a Hronaut dialog, such as the command palette, the key does nothing, as **Ctrl+H** does.
- Selected text in a website now has **Search Google for “…”** in its context menu, after **Copy**, as in Chrome. It searches with the address bar's search engine and names it, shows the first 50 characters of the selection, and opens the results in a new tab beside the page, in the same workspace. A selection in a text field offers it after the editing commands, except on a misspelled word, a password field never does, and nothing opens while a Hronaut dialog covers the page.
- **Ctrl/Cmd+S**, **View → Save Page As…** and **Save As…** in a page's context menu now save the page where you choose, as in Chrome: the save dialog opens in the download folder under the page's title, and saves the page with the images and other files it shows in a folder beside it (**Webpage, Complete**), or as one file when the name ends in `.mhtml` (**Webpage, Single File**). A website that handles the key itself, such as a web editor saving its document, keeps it, a key an agent sends stays with the page, and nothing opens while a Hronaut dialog covers the page. A page that loads another page while the dialog is open is not saved, so the file never holds a page you did not choose.
- A selected web address in a website, written with `http://` or `https://` or starting with `www.`, now has **Go to …** in its context menu in place of the search, as in Chrome. It opens the address in a new tab beside the page, in the same workspace. Unlike Chrome, which knows every domain ending, Hronaut still searches a bare `example.com`, so text with a dot in it, such as `Node.js`, is never taken for a site. A link's own address and an address with a sign-in offer neither, and Hronaut Home offers neither for its text.

### Fixed

- Text with spaces after a word and a colon, typed in the address bar or sent with `browser_navigate`, is now searched, as in Chrome, such as `site:github.com electron` or a pasted error message like `TypeError: x is undefined`. Hronaut took it for an address of an unknown scheme and refused it with “Agent workspaces cannot open local, privileged, or credential-bearing browser URLs.”
- Clicking a suggestion under the address bar now opens it while the tab's page changes its address, as a page that is still loading or redirecting does, or a documentation site that moves its address to the section in view. The click did nothing, though Enter on the same suggestion opened it. Pressing the right or middle mouse button on a suggestion no longer opens it in the tab; as in Chrome, only the primary button chooses one.
- `browser_press` with `Enter` or `Space` now does what the key does on a keyboard: Enter submits a form from one of its fields, starts a new line in a text area and presses a focused button, and Space types a space. Before, the page got only the key without its character, so none of this happened while the tool reported the key as pressed. An `Enter` that submits a form to another page, or that a web app answers by changing the address, is now reported as pressed instead of as an error. A named key written in another case, such as `enter`, now presses that key instead of a key without a name.
- `browser_wait`, `browser_scroll`, `browser_hover`, element screenshots, `browser_storage`, `browser_storage_changes` and `browser_repro` recordings no longer give the page a person's activation. Their page scripts, and the marker Hronaut sets on a page during an agent's input, ran as a user gesture, so a page an agent only waited on, scrolled, hovered or read could go full screen or ask the person before they left it. Clicks, drags, typing, filling and choosing files still activate the page, as a person's do, and so do keys other than modifiers and Escape, as in Chrome.
- Loading another address from a page that asks before it is left, as an editor with unsaved changes does, no longer silently does nothing. From the address bar Hronaut now asks **Leave this page?**, as Chrome asks "Leave site?", and loads the address once you choose **Leave page**; `browser_navigate` returns an error saying the page stayed open instead of reporting success.
- `browser_type` and `browser_fill_form` now report what a field holds once the page has formatted it, such as a phone number with its dashes. They reported the text they were given, so `twelve` typed into a number field or `03/04/2025` into a date field read as typed while the field stayed empty. Such text is now refused with what the field takes, such as a date like 2025-03-04, and the field is left untouched; a color or range field, which always holds a value, reports the one it kept. A password or one-time-code field never returns text the page put there instead of the typed text. When `browser_fill_form` stops at a field, its error now says which fields before it were already filled.
- On Windows, a screenshot an agent takes of the page Hronaut's window shows while the window is minimized no longer hangs after the first one. Hronaut hid that page once the minimized window had no room for it, and Windows never draws a hidden page, so the next screenshot, such as a full-page one, waited until the agent's request timed out. The page now also shows again when the window is restored after such a screenshot.
- A tab no longer shows an agent working on it for as long as Hronaut stays open when the agent's action never ends. After ten minutes, longer than any tool waits on a page, the tab, **Follow**, tab sleep and the tray let go of such an action. Before, the tab kept showing it, such as **Running a script on the page**, until it was closed, and could not sleep. A `browser_network_routes` call refused before it changed anything, such as when the page moved on while the tab woke, now ends its action at once. The agent's card, its avatar's tooltip, the live strip and Home now name the agent's newest step instead of an action left unended past five minutes.
- A page that never finishes loading, such as one with an image its server never answers, no longer holds an agent's calls on its tab. `browser_snapshot`, `browser_click`, `browser_evaluate`, `browser_wait` and the other calls that run in the page now run once the page has shown its content, as DevTools does, instead of waiting for its last image. `browser_navigate`, the address bar and any call that wakes a sleeping tab go on after 30 seconds while the page keeps loading in its tab, as in Chrome. Before, such a call waited until the agent's request timed out, kept the agent's workspace busy for its next calls and left the tab showing the agent at work. When the new page has not shown at all after those 30 seconds, an agent's `browser_navigate` and a wake now say "Timed out waiting for the page to finish loading.", as Reload of a page that failed to load does when it still has not loaded.
- A right-click in a text field of Hronaut's own window, such as the license key in **Settings → License**, the address bar or **Find**, now opens a menu with **Undo**, **Redo**, **Cut**, **Copy**, **Paste**, **Delete** and **Select All**, as a text field on a page has; on selected text elsewhere in the window it offers **Copy**. No menu opened there, so a license key could be pasted only with the keyboard.
- **Clear history…** in **Settings → Workspaces & data** is now unavailable when there is no history, and no longer shows a count of the selected categories, such as “(1)”, after its name. **Sleep eligible tabs now** in **Settings → Performance** is unavailable when every website tab is already asleep. **Detect visible challenges** and **Hide URL details from agents** no longer start their description with “Off by default”, which their switch already shows.
- An agent's click on a page's **Print** button no longer keeps the agent's workspace busy until you close the print dialog. The dialog holds the page until you print or cancel, so the click never returned and every other call in the workspace answered `WORKSPACE_BUSY`. Now the click ends with an error saying the page opened its print dialog, other calls on that tab say so at once without reaching the page until the dialog closes, closing the tab still works, and the workspace's other tabs keep working. The same goes for a page you are printing with **Print…**.
- An agent's calls that run a script in the page, such as `browser_snapshot` and `browser_click`, now answer at once on a tab showing a page's source (a `view-source:` address), saying that page scripts never finish there and that nothing was sent. Before, they never answered, so the agent waited until its request timed out. A `browser_screenshot` of the view or the whole page, printing and DevTools keep working on such a tab, and the calls work again once the tab goes back to the page itself.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.4.0] - 2026-10-22

### Changed

- Error notices from Hronaut itself now appear in your interface language, starting with those about Hronaut still starting, opening an address, tab actions such as pinning, moving, labeling, zooming, freezing a page or locking its input, bookmarks, new tabs and reopened tabs, a tab that cannot sleep, a workspace still busy with another task, split view and copying, selecting an element, capturing an area, a page snapshot or a PDF, full-page previews in tab search, workspace names, limits and deletion protection, closing, archiving, restoring and Undo, an archived workspace or workspace storage still busy with another task, moving or copying workspace data, Site access rules, workspace templates, launch at sign-in, runtime settings, MCP capability profiles, release history, the license key and the MCP port, filling a saved password, wallets (unlocking the vault and its passphrase, imports and watch-only wallets, automation policies, confirming a new wallet's recovery phrase and the approval prompt), changing or restoring browser emulation, and the notice shown when the window could not finish loading its tabs or settings and could not stop listening for their changes. A saved password that cannot be decrypted, for example while the system's secure storage is locked, now says so instead of showing the secure storage's own error. Filling a password while an agent command runs, and an emulation change Hronaut could not confirm, now say what to do next, such as restoring the retained settings in **Environment**. When a site cannot be reached for a common reason, such as a refused connection, the notice says so and ends with the code, such as ERR_CONNECTION_REFUSED, instead of repeating the whole address. When an export such as a PDF, a video or a network log cannot be saved because the download folder refuses it, the disk is full or the folder is read-only, the notice says so and ends with the code, such as ENOSPC, without the file name. When another app already uses the MCP port, or the system does not allow it, the notice says so instead of repeating the system's error. A notice about a tab, workspace, archived workspace or bookmark that is already gone says so instead of showing its internal ID. The page shown when Hronaut cannot start speaks your system's language when Hronaut has it, and the error title of the workspace library is translated. Home's buttons and workspace list no longer start an error with "Error invoking remote method". An error a website's page could receive stays in English, so it never tells a website your interface language.
- Hronaut now remembers a site permission, such as location or notifications, for the workspace you made it in, so another workspace, such as another client's, asks again. The prompt names that workspace, since the tab that asks may be in one you are not looking at, such as an agent's, and camera, microphone, file and app link prompts name it too. For a website embedded in a page of another website, such as a video-call widget, the decision also belongs to that page: the prompt names it, and another page that embeds the same website asks again. Allowing a widget on one page used to let every other page that embedded it use the permission without asking, and a decision made in one workspace applied in all of them. Decisions you saved before keep working as they did and show as **All workspaces** in **Settings → Site permissions**, which now names each decision's workspace and embedding page and finds them by either. **Site controls** shows only the decisions that apply to the tab's workspace and page, and changing an **All workspaces** decision there changes it for that workspace only, where the website embedded in another page then asks again. Closing or deleting a workspace for good now forgets its decisions, and so does the next start for a workspace that went while Hronaut was closed. An earlier version of Hronaut ignores the saved decisions once they are in the new format and asks again, and its next decision rewrites the file, so going back to it loses the decisions made in this version.
- `browser_storage` can delete one exact cookie, by its domain and path, while Developer Tools is open for the tab. It used to ask you to close Developer Tools first. A selected cookie that exists only in a partition is now attempted, stays, and is reported as still present with an unknown outcome, where it used to be rejected before anything was sent.
- Once your trial or license has ended, Hronaut now asks for a license with a card under the toolbar, at launch or as soon as access ends, instead of a plain grey bar. It says what stays (your workspaces, sign-ins and saved data), what a license gives agents, and the price, with **Buy license**, **Enter license key** and **Not now**. When a paid license has ended, **License settings** comes first, since a license may only need checking again after a week offline. **Not now** closes the card until the next launch, or until access returns and ends again, and leaves a red **License needed** reminder in the top bar, next to the other controls, which opens License settings and takes the focus the card had. Nothing changes during the trial.
- New profiles now start in the **Cyberpunk** theme, the look hronaut.dev shows, and **Reset to default** in **Settings → Appearance** returns to it; existing profiles keep their theme, **System** included. Cyberpunk itself now uses hronaut.dev's colors: a deeper violet-black canvas (`#0a0414`) and panels (`#12081f`), a cyan-washed hover and finer dividers, with the same cyan and magenta accents. Like every dark theme, Cyberpunk asks websites for their dark appearance, and on macOS and Windows 11 it draws no translucent window material, which only Light and Dark use.
- Hronaut's own scrollbars, in the rail, **Settings**, panels, overlays and Home, now take the theme's colors instead of the system's stock ones (in Cyberpunk, hronaut.dev's `#4e1c6f` thumb). Websites keep their own scrollbars.
- **Settings → Site permissions** has a new switch, **Let websites save to files you open or drop**, off by default. When it is on, an online editor can save changes to a file you opened or dropped on it, such as with Ctrl+S, without asking. As the switch warns, a website could then also overwrite other files in the folder of any file it was given, including one an agent drops on a page, because Electron checks that the same way; turn it on only while you use websites you trust. Resetting the section to default turns it back off.
- A tab a page opens, from a link opened with Ctrl/Cmd+click, middle-click or `target="_blank"`, from **Open Link in New Tab** or **Open Image in New Tab**, or from `window.open()`, now goes beside that page's tab, as in Chrome: right after it when it opens in front, and after the tabs the page already opened when it opens behind, so links opened one after another keep their order. Such tabs went after the workspace's last tab, far from the page that opened them. Tabs from the **+** button, Ctrl/Cmd+T, bookmarks, history and agents' `browser_new_tab` still go last.
- Closing a tab a page opened, while it shows, now shows the next tab that page opened and then the page itself, as in Chrome, instead of the tab to its right, so links opened one after another can be read and closed in turn. As in Chrome, the workspace forgets which page opened its tabs, so closing one shows the tab beside it again, once you go between such a tab and an unrelated tab of the workspace, or a tab there is sent to an address you typed or an agent gave. When a page opens a tab in front, only that tab still counts as the page's.
- A new tab you open with **+** or Ctrl/Cmd+T and close before going to another tab now shows the tab you were on again, as in Chrome, instead of the workspace's last tab. Typing an address into it keeps the way back.
- **Alt+Left** and **Alt+Right** (**Cmd+[** and **Cmd+]** on macOS) and, on Windows and Linux, the mouse's back and forward side buttons now go back and forward in the shown tab, as in Chrome; they did nothing, so going back took the toolbar's arrow. The keys work from the website in focus and from Hronaut's own window, such as the address bar, and a website that uses them itself, such as an editor or a slide deck, keeps them. A key an agent sends stays with the page. Like Ctrl with the mouse wheel, they leave the page alone while a Hronaut dialog such as Settings or a wallet approval covers it, on a tab whose page input is locked, and while an agent is typing or clicking in it or you are picking an element or a screenshot area. **View** lists **Back** and **Forward**, and Keyboard shortcuts lists the keys.
- Chrome's other keys for reloading, changing tabs and the address bar now work too. On Windows and Linux, **F5** reloads the page, **Shift+F5** or **Ctrl+F5** reloads it without cached files, **Alt+D** goes to the address bar, and **Ctrl+Page Down** and **Ctrl+Page Up** go to the next and previous tab. On macOS, **Cmd+Shift+]** and **Cmd+Shift+[** or **Cmd+Option+Right** and **Cmd+Option+Left** go to the next and previous tab. Hronaut did nothing with these keys. As in Chrome, a website that uses F5 or Alt+D itself, such as a web editor's debugger or a web terminal, keeps them, and a key an agent sends stays with the page.

### Fixed

- A website's own full screen, such as a video player's, now fills the whole window. Once you allowed **Fullscreen** for the site, the window went into full screen, but the page stayed in its card beside the tabs and under the toolbar. Showing another tab, or a browser shortcut such as **Ctrl/Cmd+L** that opens one of Hronaut's controls, now takes the page out of full screen, and closing a page in full screen takes the window out of it; the window used to stay in full screen showing Home or the other tab, and the next start opened it in full screen.
- The wallet approval dialog now shows only an error about the request in front of you. It used to show the last wallet error from anywhere, so a request could open with the error of an earlier failed unlock in **Settings → Wallets**, or with the failure of the request you had just approved once the next request took its place. When a request fails after it has left the queue, such as a send that fails after you approved it, Hronaut now tells you in a notification.
- On macOS and Windows, two downloads that start at the same time with names that differ only in letter case, such as `Report.pdf` and `report.pdf`, now both keep their file: the second is saved as `report (1).pdf`. Those systems treat the two names as one file, so the download that finished last used to replace the other.
- **Settings**, **Commands**, **Search tabs**, Find, the zoom bar, **Downloads**, **History**, **Bookmarks** or another Hronaut dialog that you open right after pressing **Ctrl/Cmd+T**, or right after **Ctrl/Cmd+L** on Home, now stays open with the keyboard focus. Settings, Search tabs, Find and the zoom bar used to close by themselves a moment later, once the new tab or the website was ready, and the address field took the focus from all of them.
- Pressing Escape in the address field or another field while the agent status popover is open no longer moves the keyboard focus to the agent status button: the popover closes and the focus stays in the field. An Escape that ends typing with an input method, or that the field already used, such as to close the address suggestions, now leaves the popover open. Before, every Escape closed it and pulled the focus away.
- When stopping the worker observation on one tab fails, the reason now shows only on that tab's **Stop observing workers** button, in plain words, until a later stop works or the observation ends. It used to show on the button of every tab observing workers, with a technical prefix, and stayed until the next stop on any tab.
- A late **Could not undo** about an earlier Undo no longer replaces a toast on screen that offers **Undo** for something you did since. When no such toast is showing, it still says that the earlier Undo failed.
- Archiving, closing or clearing a workspace now closes every one of its tabs, even when you show another tab while it does. When the tab you were looking at handed over to a sleeping tab and you, or **Follow agents**, showed another tab meanwhile, that tab stayed open without its workspace, its site data could be deleted under it, and the next start showed the recovery notice and quit. The workspace's sleeping tabs no longer load their sites just before they close, and an agent's `browser_close_tab` no longer leaves the tab open when you select another tab at the same time.
- With **Follow agents** on, a tab an agent opens or selects now waits like the rest of following: while a page you watch fills the window in full screen, while the address field has focus or an agent card is open, while **Settings** or another of Hronaut's dialogs covers the pages, for a few seconds after you use a page, or while another agent is being followed, the tab opens or becomes active in the agent's workspace without taking the view. It used to show at once: it replaced the page behind the address field, **Settings** or an agent card, interrupted you right after you had used a page, and took the view from another agent being followed. A tab an agent opens from a bookmark, its history, or a link or page that opens a new tab now shows once the agent works in it.
- When a website asks to open a link in another app, such as a Zoom or VS Code link, Hronaut now asks for every different link, and its prompt names the link's scheme, such as `zoommtg:`, under the name **External apps**. **Allow** opens only the link it asked about. The prompt used to say only "requests “openExternal” permission", and one Allow was saved for the site, so it could later open any other app, such as `ms-msdt:` or `search-ms:` links, without asking. **Settings → Site permissions** no longer lists such a saved decision, which no longer has any effect.
- After you choose **Deny** for a camera or microphone request, the website can no longer ask for it again and again: the same request from that website, in the page or in any of its frames, is refused without asking until the page loads again. Identical requests made at the same time share one prompt. The same holds for file access, and for links to the same app. A page that asked 25 times at once, or asked again after every refusal, from one frame or from many, used to show one window-blocking prompt after another.
- A permission you allowed for a website now also works in its `about:blank`, `about:srcdoc` and `blob:` frames, such as a mail client's message view or an editor's preview. Those frames were told the permission was granted but their requests were refused without a prompt.
- A sandboxed frame on a website, which runs without an origin of its own, is no longer treated as that website: a permission you allowed for the site, such as **Notifications** or **Clipboard read**, no longer passes Hronaut's permission check for the frame. Hronaut went by the frame's address, so such a frame was told the website's permission was granted.
- When something fails in **Settings** or in one of Hronaut's panels, the message now gives only the reason, such as "The tab is no longer available." It used to start with Electron's technical prefix, "Error invoking remote method '…': Error:". This covers **Settings → MCP security**, **Workspaces & data**, **Downloads**, **Site permissions**, **Passwords** and **License**, the **Network**, **Console**, **History**, **Bookmarks** and **Downloads** panels, site data and storage, the environment and responsive preview panels, the page diagnostics, **Service-worker history**, video recording, reviewed incident packages and workspace templates.
- **Copy credential** under **Settings → MCP security → Capability profiles** now changes to **Credential copied** once the new credential is on the clipboard, and a copy that fails shows a **Copy failed** notice with the reason. The button used to give no sign either way, so you could dismiss the credential, which is shown only once, believing it was copied when it was not. A copy that finishes after you dismissed the credential, or after a newer one replaced it, does not read as copied, but a failed one is still reported. Screen readers announce only the new button label, not the credential again.
- In the **Split view** menu, the keyboard focus now comes back to the control you used, such as **Stacked**, **Swap panes** or the **First pane** slider, once Hronaut has applied the change or reported that it failed. The focus used to leave the menu while the change was applied, so the next Tab started at the top of the window, and after one arrow-key step on the slider the next one did nothing.
- In **Bookmarks**, the keyboard focus now comes back to **Add current** or **Remove current** once the bookmark is saved or removed, so pressing Enter again undoes it, and also when the change fails. The shortcut that bookmarks the current page gives the focus back to the panel control you were on in the same way. The focus used to leave the panel while the change was saved, so Enter did nothing and the next Tab started at the top of the window.
- In **Downloads**, the keyboard focus now comes back to **Show in folder** once the folder opens or Hronaut reports that it could not, for example because the file was deleted. The focus used to leave the panel, so the next Tab started at the top of the window.
- In **Downloads**, when a transfer finishes while the keyboard focus is on its **Pause**, **Resume** or **Cancel download** button, the focus now moves to the first button the finished download offers, such as **Show in folder** or the one that removes it from the list. This also holds when the transfer finishes while Hronaut is still answering the button you pressed. The focus used to leave the panel, so the next Tab started at the top of the window.
- In **History**, the keyboard focus now comes back to an entry when opening it fails, for example because the tab limit is reached, and to **Clear all** when clearing fails; once **Clear all** has emptied History, the focus moves to the panel's close button. The focus used to leave the panel, so Enter could not retry and the next Tab started at the top of the window.
- Closing the focused tab with Delete now moves the keyboard focus to the next tab, or the previous one when it was the last, instead of leaving the tab strip, and a tab you move with **Move Tab Left**, **Move Tab Right** or **Pin Tab** from its menu keeps the focus.
- While you drag a tab, the drop marker now leaves when you move over a tab it cannot be dropped beside, such as the tab itself, a pinned tab or a tab in another workspace. It used to stay beside the last tab you passed, as if dropping would move the tab there.
- The keyboard focus no longer falls out of the window after a button or setting that waits for Hronaut: it comes back to that control, or to its panel or the request filter when that control can no longer be used, in tab search (**Close tab**, **Restore workspace** and **Delete archived workspace** after a failure), the workspace editor (saving with Enter, **Copy selected data** or **Move selected data**, **Close workspace**), Settings (**Reset to default**, a site permission's decision, **Ask where to save each file**, **Change…**, **Open folder**, **Automatically sleep inactive tabs**, **Sleep after**, **Sleep eligible tabs now**, **Choose browser CSV…**), Environment (**Apply**, **Apply & reload**, **Reset environment**, **Restore retained settings**) and the **Network** panel's **Clear**. Back from a full-page preview opened with Alt+Enter in tab search now returns to the search field instead of the tab's More actions button.
- The keyboard focus also comes back after **Apply preview** and **Reset viewport** in the responsive preview, **Zoom in**, **Zoom out** and **Reset** in the zoom bar, moving, switching, removing and adding request conditions in the **Network** panel, **Copy page snapshot** in **Page tools**, and the video recorder's buttons, such as **Add annotation**. When the control can no longer be used, such as **Reset** at 100% or a removed condition's button, or would now act on another item, such as a video annotation's **Remove** once the next annotation takes its row, the focus goes to its panel, never to another button that a held Enter would press. The focus used to leave the window, so pressing Enter again on **Zoom in** did nothing and the next Tab started at the top of the window.
- In **Settings → Wallets**, a bounded policy you are writing is no longer cleared when you save the wallet's workspace access, rename it, add or remove another policy, or approve or reject a wallet request, and workspace access choices you have not saved yet are no longer reset by those changes either. Every such change read the wallet list again, and the new copy of the same wallet counted as choosing another wallet. Choosing another wallet still starts its drafts over.
- In the **Console**, a newer message no longer closes an expanded call stack or takes the keyboard focus off a row's Copy button, and a repeated message keeps its row.
- Hronaut keeps saving your tabs and workspaces after it refuses an address whose scheme or host is extremely long, such as one with a 600-letter scheme typed in the address bar or sent by an agent. The workspace's record of refused addresses kept it in full, the saved session refuses an entry that long, and every later save failed silently, so tabs and workspaces changed afterwards were gone at the next start. Such an address is now recorded as an invalid address.
- Agents can keep using the browser after many long reviews. Hronaut kept up to 100 finished decisions however large they were, and about 80 four-step reviews written in a script such as Cyrillic outgrew the size its saved history allows: the next save failed and every agent browser command in every workspace was refused until Hronaut restarted. The oldest finished decisions now make room for a new one, and a decision that still cannot fit beside the open ones is refused on its own. A history an earlier version left just under that size is trimmed the same way when Hronaut starts, so it no longer fails again after every restart.
- `browser_public_outcome` no longer fails with "Agents are paused for this target" whenever any tab in Hronaut is paused, such as a tab you paused in your own workspace. It looked for the writer tab in the observer workspace, so a single paused tab anywhere blocked every call. A writer tab you paused or took over is still refused.
- Filling a saved password no longer fails when the system's secure storage asks Hronaut to re-encrypt it with a newer key and that fails, for example because the disk is full. The password, which had already been read, is filled and keeps its previous encryption until the next fill tries again. The fill used to fail with the secure storage's own untranslated error.
- **Memory Saver** no longer puts a tab to sleep as soon as you leave it after you had it in view for longer than its timeout, such as a page you read or watched for an hour without clicking or typing in it. Switching to another tab, closing split view or pairing another page in split view now starts the tab's inactive time; it used to count from when you last showed, clicked or typed in it, so the tab slept within half a minute and loaded again when you came back.
- Archiving or closing a workspace no longer pushes tabs you closed in other workspaces out of **Recently closed**. Closing the workspace's own tabs filled the list of 50, so the oldest tabs closed elsewhere could no longer be reopened with **Reopen Closed Tab**, **Ctrl/Cmd+Shift+T** or **Search tabs**, although the workspace's own entries leave the list again.
- On **Home**, the keyboard focus comes back to the button you pressed once it is done waiting: the button that opens the full guide, **Open in VS Code**, **Troubleshoot connection**, the button that reports setup trouble and **Use port**, also when you come back to Hronaut after the guide or VS Code opened in front of it, and **Set up Claude Code** when preparing the change fails, or the setup command when the button is no longer offered. It used to fall to the top of the page while the button waited, so the next Tab started over and a button offering to retry could not be pressed again straight away. **Troubleshoot connection** also no longer disappears while it is opening the guide.
- Holding Enter in **Set up Claude Code** on Home can no longer add Hronaut to Claude Code without a deliberate choice. Once the change is ready, the keyboard focus moves to the change it shows instead of **Apply change…**, Cancel leaves it on the setup command instead of **Set up Claude Code** (or **Update Claude Code**), and the confirmation now keeps the file as it is when you press Enter: choose **Add to Claude Code** to make the change. A key held on **Set up Claude Code**, or on the first-run offer, could otherwise press **Apply change…** and then confirm it.
- Importing cookies from Chrome or Chromium into a workspace now brings over sign-ins whose cookies expire at a fraction of a second, which most login cookies do. Hronaut read their expiry a tiny bit off, so it reported most of them as **Failed** even though they were saved, and when you chose both a site and one of its subdomains, such as `example.com` and `accounts.example.com`, it skipped the second as if a page had already signed in there, which could leave you signed out. A cookie that the other browser keeps for more than 400 days, longer than Chromium allows, such as one from Firefox, now imports to expire after 400 days, as Chromium would keep it, instead of being reported as failed.
- In **Site storage**, deleting a cookie row now deletes only that cookie. A site can set several cookies with one name, on different paths or domains, each shown as its own row; deleting one deleted all of them, including HttpOnly ones the panel protects, and **Clear** took those HttpOnly cookies along too, which could sign you out.
- In **Site storage**, changing the value of a cookie row and choosing **Update** now changes that cookie. It wrote a new cookie of that name on the site's own host at "/" instead, which for a row on another path or a parent domain left the row unchanged and replaced a different cookie, and a row beside an HttpOnly cookie of the same name could not be updated at all. `browser_storage` `set` also accepts `cookieDomain` and `cookiePath` to change one existing cookie this way, keeping its domain, path, Secure, SameSite and expiry.
- `browser_resize` now offers widths from 320 and heights from 240 up to 3840 CSS pixels, the largest viewport it can apply. Its input promised up to 7680 × 4320, but any size above 3840 either way failed with a viewport error.
- Pressing Escape in the main window now closes what is open there before a panel in its own window. With panels opening in their own window, Escape typed in **Find**, **Zoom**, **Downloads** or **History** closed **Site storage** or **Site controls** there instead and left the bar or panel open, Escape in **History** closed **Bookmarks** the same way, and Escape closed any panel in its own window before the update notice, the split view menu, or an area capture or element pick that it should have cancelled. Once nothing else is open in the main window, Escape still closes the panel in its own window.
- Holding Enter on a button that asks before a change Hronaut cannot undo, or pressing Enter twice quickly, can no longer confirm the change. Removing a wallet, revoking an MCP capability profile, deactivating the license, turning off MCP authentication, clearing history, browsing data or a site's storage, moving workspace data, and deleting or permanently clearing a workspace, also from Home, asked with a dialog whose OK was the button Enter pressed, labeled in English. The dialog now has Cancel as its default button and speaks your interface language: Enter never chooses OK, Escape chooses Cancel, and going ahead takes choosing **OK**.
- An agent that bookmarks a page you already bookmarked no longer renames your bookmark. `browser_bookmarks` `add` replaced its title with the one the agent sent, or with the page's address when it sent none, so a bookmark you called "My bank" could become its URL; the bookmark now stays as it is, and agents change a title only with `rename`.
- Archiving two workspaces at the same time, such as one you archive while an agent saves another, can no longer leave more than 50 archived workspaces, which stopped Hronaut's next start with a recovery notice. When both needed the last archive place, both were archived; now the second is refused with the archive limit and stays open.
- A bookmarks file Hronaut cannot read, such as one cut short by a disk error or a sync tool, or one written by a newer Hronaut, is now kept: it stays in place until you save a bookmark or create a collection, which first renames it to `bookmarks.json.unreadable-<UTC time>` in the profile folder; if that save fails, as on Windows while a sync tool holds the file, the next one does. Hronaut started with no bookmarks either way, but the next bookmark you saved replaced the file and every bookmark in it was gone.
- Importing a workspace template that needs more tabs or open workspaces than Hronaut has room for now stops before anything is created and says how many tabs and workspaces it needs and how many are free. It used to create workspaces and open start pages until it hit one of these limits, then remove them all again and show only that the import did not finish.
- **Close other tabs** and **Close tabs to the right** no longer wake sleeping tabs only to close them. When the tab you were looking at was among those closing, it closed before the tabs after it, and each sleeping one was shown in turn, loading its site again, before it closed too; the shown tab now closes after the others and hands over to a tab that stays open. **Close duplicate tabs** does the same. As a result, **Reopen closed tab** now brings back the tab you were looking at first, and when a page asks to stay, the tab you were looking at stays open with it.
- Restricting a workspace to **Only listed sites** now replaces every page outside the list with a blank page, without the old page's title or icon. A sleeping tab on such a page kept it and opened it again when woken, and archiving the workspace then saved that address, so restoring it was refused every time; a page outside the list that was still opening when you saved the rules went on to open; and a page that asks before you leave, such as an editor with unsaved text, stayed open while the rules were saved as if it had been replaced. Allowed pages that are still opening or waking up are left to finish.
- Memory Saver no longer puts a tab to sleep, and throws away what you typed, while the draft is in an embedded page or inside a web component. It checked only the page's own form fields and editors, so a comment box in an embedded frame, such as a support chat or a third-party comment widget, or a field built as a web component counted as untouched; it now checks embedded pages and fields in open shadow roots too. An embedded page that cannot answer within a second, such as one not allowed to run scripts, is still not checked, so it cannot keep a tab awake for good.
- Closing a panel right after moving it to its own window no longer opens that window anyway. The first time a panel moved to its own window after Hronaut started, closing it in the moment before Hronaut created that window, while it read the window's saved size and position, left the window to open moments later, showing a panel the main window had already closed. Closing the panel while its window was still loading no longer shows "Browser action failed" with the load error and the folder Hronaut is installed in, or puts the panel back where it was docked before; it closes, as it does once its window has loaded.
- Site access now refuses a rule with a `*` anywhere other than the start of a subdomain rule or the port of a loopback host, such as `http://*.localhost:*` or `https://a.*.example.com`, and says where a `*` can go. Such a rule was saved as written and never matched a site, so a workspace limited to it blocked the sites it seemed to allow. A rule like this saved by an earlier version is dropped when Hronaut starts, which changes nothing the workspace allows; a public observer workspace whose origin was such a rule stays limited, to no site.
- Waking a sleeping tab keeps the pages before it in the tab's history. Waking loaded the page again after Hronaut's own blank "Sleeping tab" page, so Back opened that page instead of the one you came from, and in a workspace limited to listed sites Back did nothing; duplicating the tab copied that page too. Pages you had gone back from before the tab slept are still not kept. Like Back, and like Chrome when it wakes a tab, waking now takes the page from the browser's cache when it has a copy, unless the site asked not to keep one.
- Holding Escape a moment too long no longer closes more than one thing. Once the first press had closed something, the key's repeats went on to close the next open surface, so holding Escape to close Find also closed Site storage in its own window, and holding it to leave a Tab search page preview closed Tab search; now only the first press does anything.
- Holding Enter on a row's remove button in **Bookmarks**, **History**, **Downloads** or saved passwords, or on **Forget** in site permissions, now removes only that row. The button hands the keyboard focus to the next row's, so each repeat of the held key removed one more row: holding Enter for a second on one bookmark removed all six. Removing the last row no longer closes the panel too, and holding Enter on a download's cancel button no longer also removes it from the list. Pressing Enter again still removes the next row.
- Removing an entry in **History** now moves the keyboard focus to the next entry's remove button, as **Bookmarks** and **Downloads** do. History's updated list arrived before the removal finished, while the other entries' buttons were still unavailable, so the focus often went to the search field instead.
- Holding Delete on a focused tab now closes only that tab, and holding M mutes or unmutes it once. A closed tab hands the keyboard focus to the next tab, so each repeat of the held key closed one more tab, and holding Delete for a moment closed every tab after it. Ctrl or Cmd with Shift and Delete on a focused tab now opens **Workspaces & data** instead of closing the tab.
- Holding Enter to validate a wallet import no longer adds the wallet before you see its review. **Validate and review** hands the keyboard focus to **Add encrypted wallet**, so the held key's repeats added the wallet before its address could be checked; adding it now takes a new press.
- Holding Enter to fill a saved password on a site with more than one saved account now leaves the choice of account to you. The account picker opens with the keyboard focus in its search field, so the held key's repeats filled the first account into the page.
- Imported wallets in **Settings > Wallets** now show **Imported wallet** as their kind, in every language. The list showed the untranslated text `wallets.kinds.imported` instead.
- Holding Enter on **Hand back** in the pinned live status no longer pauses or takes over from the agent you handed back to. Hand back hands the keyboard focus to **Take over** or **Pause**, so the held key's repeats pressed it, and **Take over** paused the agent and took its tab. Holding Enter on **Pause**, there or in an agent's card, or on one of the card's switches, now changes it once instead of on every repeat, and holding Enter on the card's close button or on **Unpin** no longer opens the card again from the agent's avatar.
- Holding Enter on a tab's close button in **Tab search** now closes that tab and stays in Tab search. Closing it puts the keyboard focus in the search field, so the held key's repeats went on to open the selected result, which closed Tab search, and then opened Tab search again from the toolbar, over and over until the key was let go. Holding Enter on **Search tabs** in the toolbar, on Tab search's close button or on the palette's **Search tabs** command no longer loops the same way, holding Alt and Enter opens a page preview once instead of opening and closing it on every repeat, and holding Enter on a tab's **⋯** menu or one of its items no longer pins the tab.
- Holding Enter on **Switch workspace**, the palette's **Switch workspace** command or the command palette button now leaves the choice to you. The switcher and the palette open with the keyboard focus in their search field and a choice already selected, so the held key's repeats switched to another workspace or ran the first command. Holding Enter to close them, or on a command, no longer opens them again from the button they give the focus back to.
- **New workspace** in the workspace switcher now opens the workspace editor. It closed the switcher and nothing opened, because the editor still saw the switcher as open.
- A tab an agent just opened or acted on now gets its preview in the tab overview. When the picture of the agent's step was being taken at the same moment, the tab's own capture got nothing and was not tried again, so the overview could show no preview for the tab until its page changed.
- Holding Delete to close the active tab no longer deletes text in the next tab's page. The tab that takes its place gets the keyboard focus, and the held key's repeats went on to that page, where they could delete the text in its focused field. A key held down in the shell no longer repeats into the page it hands the focus to, and a key pressed in the page still repeats as before.
- Holding Enter on **Archive** in a workspace card's menu on Home now leaves the workspace archived. Archiving moves the keyboard focus to **Undo**, so the held key's repeats pressed it and restored the workspace. A held Enter on Home's workspace buttons and card menus now presses them once.
- **Set up Claude Code** in Home's first-run panel now puts the keyboard focus on the change it shows, as the same button in **Connect an agent** does. The first-run button hid with its panel but kept the focus for a moment, so the change sometimes did not take the focus, and the focus went to the top of the page.
- Counts now use the word form each number takes, such as 2 файли cookie, 5 кадров or 2 żądania in Polish, Russian and Ukrainian, and 1 tool, 1 request or 1 saved account in English, which read 1 tools, 1 requests and 1 saved accounts. This covers Site controls, Home, Privacy settings' website list, the Page tools labels, the quality, accessibility, performance and DOM changes reports, the Environment panel, address suggestions, Memory Saver's summary and the saved-passwords import dialog. A label with two counts, such as the quality check's errors and warnings or a site's history pages and visits, now gives each count its own form: it read "1 errors · 3 warnings".
- Dates and decimal numbers now follow Hronaut's interface language in wallet approvals and wallet settings, MCP capability expiry, the incident package review, the workspace navigation audit, PWA lifecycle events, Network durations, the storage quota share, layout shift scores and video timings. Dates there used the system's format, so with a Ukrainian interface on an English system a wallet approval's expiry read 1/15/2027, 8:00:00 AM; English dates there now name the month. Decimals always used a point, so German showed Network durations as 1.25 s.
- French now writes a count of 0 in the singular, as French grammar does, such as 0 onglet or 0 erreur. It read 0 onglets and 0 erreurs.
- A screen reader now reads the agent card in Hronaut's interface language. The card is drawn in its own view, whose page always said it was English, so a Ukrainian or German card was read with English pronunciation.
- A saved-passwords file Hronaut cannot read, such as one cut short by a disk error or a sync tool, or one written by a newer Hronaut, is now kept: it stays in place until you save or import a password, which first renames it to `credentials.json.unreadable-<UTC time>` in the profile folder. Hronaut started with no saved passwords either way, but the next password you saved replaced the file and every password in it was gone. To use the kept file again, for example in the newer Hronaut that wrote it, quit Hronaut and rename it back to `credentials.json`; it replaces the passwords saved since. It holds the sites, usernames and encrypted passwords, so delete it once you no longer need it.
- An address on the local network typed or passed to `browser_navigate` without `http://`, such as a development server's Network address `192.168.1.20:5173`, a Tailscale `100.x` address, `host.docker.internal:3000` or `nas.local`, now opens over HTTP, as `localhost` does. It opened over HTTPS, which such a server usually does not serve, so the page failed to load. Public addresses, and any address that names port 443, still open over HTTPS.
- A PDF, screenshot or HAR saved from a page whose title starts with a dot, such as ".NET documentation", is no longer hidden on macOS and Linux: the leading dot is left out of the file name. `browser_pdf_save`, `browser_screenshot_save` and `browser_network_har` now refuse a requested file name that starts with a dot, which was hidden too, and `.pdf` alone saved a second copy named `.pdf (1)` with no extension.
- A download from a `data:` address, such as a CSV or image a page generates with a download link, no longer keeps the whole file in its download record. `browser_downloads` returned the file's full contents as the download's `url`, a 600 KB base64 CSV as about 800,000 characters, with every list, pause or cancel, and the download panel received it again on every progress update. The record now keeps only the media type, such as `data:text/csv,`, and any other download address is cut at 4,096 characters.
- A download whose suggested name is longer than many file systems allow, 255 bytes, such as a long title in a server's file name header or about 130 Cyrillic letters, is now saved under a shortened name that keeps its extension. Hronaut used the whole name, so the file could not be created and the download stopped as interrupted, and Resume tried the same name again.
- A second download of a compressed archive such as `release.tar.gz` is now saved as `release (1).tar.gz`, as Chrome names it. Hronaut named it `release.tar (1).gz`, which unpacks to a file without its `.tar` extension. The same holds for `.tar.zst`, `.tar.xz`, `.sql.gz` and similar names.
- A one-word machine name with a port typed or passed to `browser_navigate`, such as `devbox:3000`, a Tailscale MagicDNS name or `nas:5000`, now opens that website over HTTP. Hronaut read `devbox:` as a URL scheme, so the tab refused the address as one a workspace cannot open. Short number links such as `tel:911` and a number before the colon, such as `16:9` or `10:30`, are still not read as a machine name.
- Passwords exported as CSV from Bitwarden or KeePass now import. Settings suggests exporting from another password manager, but Bitwarden names its columns `login_uri`, `login_username` and `login_password` and KeePass names its user name column `Login Name`, so Hronaut refused the file for missing url, username and password columns. Hronaut now also reads those, and the other column names Chrome's own import reads, such as `hostname` and `account`; a file that imported before reads the same columns. A Bitwarden login that lists several websites is saved for each of them, up to ten.
- On macOS, Control with a letter or another key now stays with the website or the field you are typing in instead of acting as Command. Control+F opened Find instead of moving the caret in a text field, Control+D added a bookmark instead of deleting forward, Control+K in the address bar opened the workspace switcher, and in a web terminal Control+W closed the tab and Control+R reloaded it. As in Chrome, Hronaut's browser keys on macOS use Command without Control; Control+Tab still cycles tabs and Control with a number-row digit still goes to a pinned workspace. Command+Control+F, the macOS full screen key, no longer opens Find.
- Right-clicking Hronaut Home no longer offers **Inspect**, which opened Developer Tools on Home's own page although F12 and the other Developer Tools keys refuse there. Home's page holds Hronaut's privileged Home controls, so it has no Developer Tools, whichever action asks.
- Turning the mouse wheel with Ctrl held now zooms the website on Windows and Linux, one step per notch, as in Chrome. It did nothing: the page stayed at its size. A page that uses Ctrl with the wheel itself, such as a map or a design tool, keeps it, and Hronaut Home keeps its size.
- **Save page as PDF** now uses the standard paper of your region: A4 in most of the world, and Letter in the US, Canada, Mexico and the other countries that use it. It always used Letter, so a page saved in Europe or Asia came out with cut edges or shrunk when printed on A4. Agents' `browser_pdf_save` still uses Letter unless it names a paper size.
- Typing a number such as `3.14`, `2.0`, `1.2.3` or `22.5/7` in the address bar or a new tab, or giving one to `browser_navigate`, now searches for it, as Chrome does. Hronaut read it as a short IPv4 address and opened that server, so `3.14` went to `https://3.0.0.14` on the internet. A full address such as `8.8.8.8`, a number ending in a slash such as `1.2/`, and a local address with a port or path such as `10.5:3000` still open.
- **Save Image** and **Save Link** in a website's context menu now send the page's origin as the referrer, so they work on sites that serve their images and files only to their own pages, such as many image hosts and galleries. Hronaut sent no referrer, so such a site refused the request and the download failed. The page's referrer policy still applies: a page that sends no referrer, a sandboxed frame, and an HTTPS page saving from an address that is not HTTPS send none, and only a page whose policy sends its full address to every site sends more than its origin.
- A website that updates its own history entry without changing the address, as single-page apps do with `history.replaceState` to keep a scroll position or router state, no longer adds a visit to Hronaut's history each time. One load of such a page could show "11 visits" in History, jump to the top of History and address suggestions while in the background, and rewrite the history file each time. Like Chrome, a page changing its own state is not a visit; only a change to another address, route or section counts.
- Clearing your history now also forgets your recently closed tabs, as Chrome does. **Clear all** in History, clearing history in Privacy settings, or an agent clearing it left every closed tab's title and full address in Tab search's **Recently closed**, ready to reopen with Ctrl/Cmd+Shift+T, and in agents' view of the workspace. Removing one page from the history, or clearing one website's, forgets the closed tabs that showed it.
- The history no longer saves the fragment of an untitled page's address as its title. Chromium names a page without a title by its address as it shows it, with the fragment and often without the scheme, such as `app.example/oauth/callback#access_token=…`, so a sign-in callback page saved its token in the history, its suggestions and agents' `browser_visit_history`, although the history leaves fragments out of addresses. Such a title is now the address without its fragment, also when Chromium shows the address without `www.`, with its escapes decoded or wrapped for right-to-left text, and history saved by an earlier version is repaired when Hronaut starts. An untitled page that then changes its address within the page, as a callback page can with `history.replaceState` once it has read its token, is now named by its new address in its tab, the history, saved and closed tabs and agents' `browser_tabs`; it kept the old address with its token.
- Quitting Hronaut with a download in progress now asks first, as Chrome does. **Quit** in Hronaut's menu or tray, closing the window when it does not hide in the tray, and restarting to install an update, including restarting on Linux into a version your package manager installed while Hronaut ran, cancelled every download in progress and deleted its unfinished file without a word, and nothing could resume it later. **Keep downloading** is the default answer; after a package manager update, the update notice then says the new version is installed, and **Try again** restarts Hronaut once your downloads finish. A quit from outside Hronaut does not ask, such as `hronaut --quit`, **Quit** in the macOS Dock, or the computer shutting down, unless the system closes Hronaut's window first, as some Linux desktops do at logout. On macOS, restarting to install an update also no longer stops when the window hides in the tray instead of closing.
- A finished download whose file was moved or deleted now reads **Moved or deleted** in the Downloads panel, struck through as in Chrome, without **Show in folder** or **Copy saved path**; Hronaut checks each finished file, one at a time in the background, when the panel opens or a new download starts, and a file put back reads as finished again. The panel used to call such a file complete, and **Show in folder** then failed with an English error. That error and the panel's other download errors, such as pausing a download that has just finished, now appear in your interface language, and agents' `browser_downloads` keeps its messages and marks such a record `fileRemoved`.
- **Save Link** in a website's context menu now saves a link with a `download` attribute under that name, as Chrome does, such as `report.csv` for a link to `/export?id=5`. Hronaut saved it under the name from the address instead, here `export.csv`, since the request Electron starts for the save cannot carry the name. A name the server gives the file still comes first, and a link that redirects to another site keeps the name from the address, as when you click it.
- Holding Enter on **Replay XHR** in the Network panel, or double-clicking it, no longer replays a POST, PUT, DELETE or other request that can change data without the second press it asks for. The first press turned the button into **Confirm replay POST** (or the request's method) and kept the focus there, so the key's repeats, or the double-click's second click, confirmed it and the request was sent again. Confirming now takes a new press or click.
- A website's permission prompt, such as for location or the camera, now closes by itself once its tab closes, the page or frame that asked loads another document, for example when you reload it, even if the reload ends on an error page, or the page removes the frame that asked. It stayed open until answered, and every other prompt, from any tab, waited behind it, including the same page asking again; the answer it took was then ignored. The request is refused, and nothing is saved.
- A request that failed before its response now has its duration in `browser_network`, its details and the Network panel's Duration sort, measured by Chromium's clock from its start to its failure. It has no resource timing, so agents got no `durationMs`, and sorting by duration put it among the unmeasured requests after all the others, though its row showed a duration: a request that hung for 30 seconds before failing came last when sorting by the longest first. A request recorded without its duration, as when the Network debugger is not attached, now sorts by the time from its start to its end, as its row shows it.
- The Network panel now lists the page's requests when it opens from **Request conditions**, in Page tools, the address bar or the command palette, and when it docks back from its own window. It said no requests were captured yet, or kept the list it had before it left, until you pressed **Refresh**; only its **Network** button in Page tools and the command palette's Network command read them.
- The Network panel now says in the interface language, and in words for a person, when a request has left its log, the page changed while the panel read it, a replay needs a reload, cannot be made or was not seen to finish, or a request cannot be copied as cURL or PowerShell, and what to do instead. It showed these in English, in the words agents read, which agents still get unchanged. Request conditions' **Response headers** field now says it needs a JSON object when its text is not JSON, instead of the parser's English message.
- Request conditions in the Network panel now say in the interface language what to fix when a URL pattern has no scheme or contains a control character, a response header's name or value has a character HTTP does not allow, a mock response has too many or too long headers or a body over 512 KiB, the tab already has 50 conditions or is Hronaut Home, and when a condition was removed meanwhile, for example by an agent. They showed English error text written for agents, Node's own header message or, for a long body, a raw schema error.
- `browser_network_routes` now tells an agent why it refused a change before sending anything, in a `message` beside `status: "NOT_DISPATCHED"`: for example a URL pattern without a scheme, a response header HTTP does not allow, a tab that already has 50 rules, an unknown or missing `routeId`, or a missing `urlPattern`. It answered every such refusal with "No configuration command was submitted. Inspect current authority and application health before proceeding." A review that could not be finalized after such a refusal now also reports `reviewFinalization: "failed"`, as `browser_emulate` does.
- **Site storage** now shows the site's storage as it is now when it docks back from its own window. It showed what it had before it left, including items deleted or changed meanwhile.
- **Environment** and **Responsive preview** now show the tab's settings as they are when they dock back from their own window. They kept the draft from before they left, so **Apply** or **Apply preview** could undo what was applied in the window.
- **Visual compare**, **Issues**, **Code coverage** and **JavaScript CPU profile** now read the tab again when they dock back from their own window. They showed what they had before they left, such as no baseline after one was set there, or a recording as stopped while it ran.
- Audits and reports (**Quality audit**, **Accessibility**, **Performance**, **Design overview**, **Page metadata**, **Connection security**, **Memory** and **Debug report**) now run for the page shown when they dock back from their own window with no report, for example after the tab navigated or another tab was selected while they were there. They showed no report and nothing to run it with until closed and opened again.
- **Site controls** now show the site's cookie and history counts when they dock back from their own window after the tab navigated or another tab was selected while they were there. They showed "…" until closed and opened again.
- A file access prompt that names no file no longer says both that Hronaut remembers the choice and that it asks again next time.
- The Network panel now names request types, response sources, initiators and WebSocket messages in the interface language, in the request list, request details and content search. A German panel showed Chromium's English codes, such as `fetch/xhr`, **Disk cache** and `received binary`. In English, a row's type now reads as its filter chip does, such as **Fetch/XHR** or **JS**, and the details name types and initiators as words, such as **Script** or **Signed exchange**. Filters, HAR files and MCP results keep the codes, and the filter box still matches the English names.
- Text Hronaut adds only in some cases no longer runs into the words before it. A WebSocket frame read "Payload omitted for binary(opcode 2).", a request condition "Fail as Failed· until removed", and **Code coverage** "precise mode· bounded result". The Network panel's message counts, copy note and search summary, Site storage notes, the **JavaScript CPU profile**'s page-changed note, the Design overview's large-text note and the command palette's and tab search's spoken selection lost the space before them too.
- The Network panel now says in the interface language why it shows no body, such as a binary or multipart body Hronaut withholds or a response body that has not completed, and names where content search found a match, such as **Response body** or a received WebSocket text message. In English the withheld body reads as a sentence, such as **Binary body omitted.**, instead of `[binary body omitted]`. MCP results, HAR files and copies keep the English notes.
- The Responsive preview's viewport presets, such as **Compact phone**, and the search engine descriptions in **Settings → Search engine** now appear in the interface language. A German preview listed the presets in English next to its translated **Benutzerdefiniert** preset. Engine names stay as they are.
- **Page performance**, **Accessibility**, **Connection security** and the **Debug report** now show ratings, states and types in the interface language instead of the codes web-vitals, axe and Chromium report. A German **Page performance** panel rated LCP `needs improvement` and named script work `event-listener`; it now reads **verbesserungswürdig** and **Event-Listener**, and user timings read **Marke** or **Messung**. Accessibility violations show their impact and the audited standard as words, such as **schwerwiegend** and **WCAG A und AA**; **Connection security** names its state and certificate transparency, such as **nicht sicher** and **Nicht konform**, also in Page tools; and the **Debug report** names console levels and request types as the Console and Network panels do. In English, the security badge now reads **not secure** instead of `insecure`, certificate transparency **Compliant** instead of `compliant`, the standard **WCAG A and AA** instead of `wcag-aa`, script work **event listener**, and Debug report request types **Fetch** or **Script**. MCP results and copied reports keep the codes.
- The **Issues** panel now names each Chromium issue in the interface language, such as **Unsicherer gemischter Inhalt** or **Cookie-Kompatibilitätsproblem** in German, instead of English headlines such as "Insecure mixed content". The issue code under the headline, copied issues and MCP results stay English. An issue code Hronaut doesn't know still gets a headline made from its code, now also for a code named like a built-in object property, which before got no headline or severity in the panel or in MCP results.
- The **Repro recorder** timeline now names each step and its action in the interface language, such as **Klick** and **button „Sign in“ anklicken** in German, instead of `click` and "Click button “Sign in”". Page labels, element names, addresses and keys stay as recorded, and a step whose sentence was changed by redaction, such as a field labelled “Password:”, shows as recorded. MCP results, copied timelines and Playwright exports keep the English steps, and an English timeline reads exactly as they do.
- **Site storage** (its tracked changes, and the service workers and their history on the **Offline** tab), **DOM changes** and **Code coverage**, also in its **Page tools** label, now name what they report in the interface language. A German storage comparison marked rows `added` and `removed`, DOM changes read `child-list`, coverage read "Modus „block“", and the service-worker history read `statechange`, `activated` and `duration-limit`; they now read **hinzugefügt**, **Kindelemente**, **Modus „Block“**, **Status geändert**, **aktiviert** and **Zwei-Minuten-Limit erreicht**. In English, DOM changes now read **children** instead of `child-list`, and service-worker events and stop reasons read as phrases such as **state changed** and **two-minute limit reached**. An event or state a page reports that Hronaut doesn't know still shows as the page sent it. MCP results and copied reports keep the codes.
- Diagnostic text that puts an address in typographic quotes now keeps the address and its closing quote. Redaction read the closing quote as part of the address and percent-encoded it, so a **Repro recorder** step on a link labelled with its address read `Click link “https://example.test/%E2%80%9D` in the timeline, `browser_repro` results and copies, and stayed in English in a translated timeline. Console messages and incident packages quoting an address in “…”, «…» or „…“ lost the quote the same way, and one with no path, such as “https://example.test”, came out as `https://example.xn--test-jb7a/`.
- The **Quality audit** panel now shows its categories, statuses, summaries, evidence, findings and caveats in the interface language. A German audit read **Accessibility**, `warning`, "2 violations across 3 affected nodes" and "LCP is rated needs improvement at 3200 ms."; it now reads **Barrierefreiheit**, **Warnung**, **2 Verstöße in 3 betroffenen Knoten** and **LCP ist mit 3.200 ms als „verbesserungswürdig“ bewertet.** Rule names from axe, issue codes and text Hronaut doesn't recognize stay as recorded, and copied audits and MCP results stay English. In English, ratings and security states read as words, such as `needs improvement` and `not secure`, a count of one takes the singular, numbers are grouped, each finding names its category as the category cards do, such as **Chromium issues** instead of `browser-issues`, and metadata findings read as in **Page metadata**.
- **Request conditions** in the Network panel now name failure reasons in the interface language, in the **Failure reason** menu and in each condition's line, such as **Fehlschlagen: Zeitüberschreitung** in German instead of "Fehlschlagen als TimedOut". In English the reasons read as words too, such as **Fail: Timed out**, and Chromium's generic `Failed` reads **Generic failure**. MCP results, including `browser_network_routes`, keep Chromium's codes.
- **Page performance**, the **Accessibility** comparison with a baseline and the IndexedDB inspector in **Site storage** now list their notes on how to read the report in the interface language. A German panel listed them in English, such as "This is one local current-visit sample, not field data…". The IndexedDB inspector also told the person reading it to "Use browser_site_data only when the task explicitly requires clearing origin storage", words meant for agents; it now says, in every language, that it only reads IndexedDB and never changes or clears it. MCP results and copied reports keep the English notes.
- The **Repro recorder**'s selected checkpoint now names its condition as the **Condition** menu does, such as **Bedingung: Elementanzahl 3** in German or **Condition: URL pathname /orders/complete** in English, instead of the recorded code (`count`, `urlPath`), and an exact-text checkpoint quotes the text it expects. Copied timelines, Playwright exports and MCP results are unchanged.
- When an agent waits on a decision, the tab, workspace and agent tooltips, the agent card, the tray icon's tooltip and menu, and the system notification now say why in the interface language, such as **The agent wants your approval before it acts.**, instead of "Human decision required: approve-action" in every language. The agent card already did once it had read the decision. A reason an agent writes itself still shows as written. MCP results keep the English line, and the French tab tooltip now puts a space before its colon.
- **Site storage**'s **Overview**, **Changes** and **Offline** views, including the **Service-worker history**, now list their notes on how to read the report in the interface language, and a cache the page no longer has is named in it too, such as **Cache nicht gefunden: app-shell-v2** in German. A German panel listed the notes in English. Four of them also told the person reading the panel to "Use browser_site_data only when the task explicitly requires clearing origin data" or to "Request includeValues" or "includeHeaders", words meant for agents; they now say the inspector only reads and never clears, or that values or headers are left out. Chromium's own reason after a fallback or installability note stays as Chromium wrote it. MCP results and copied reports keep the English notes.
- The workspace editor now names its colors in the interface language, such as **Violett** in German, where they were "Purple" and the other English names in every language, for screen readers and in the tooltip. The **Portable workspace templates** editor lists the same names instead of the codes saved in the file ("purple"), and names a template's source platform as **macOS**, **Windows** or **Linux** instead of "macos". Template files keep the codes.
- The **Portable workspace templates** editor now says why it refuses an entry in the interface language, such as **Ungültiger Arbeitsbereichsname in der Vorlage.** in German for a cleared name, where every language read "Invalid template workspace name.", "Workspace description contains unsupported control characters." or "Template start pages require HTTP(S) without URL credentials." New entries are named in the interface language too, such as **Arbeitsbereich 1** instead of "Workspace 1".
- The **Video recorder** now says why capture paused or stopped by itself in the interface language, such as **Aufnahme pausiert, während der Computer im Ruhezustand war.** in German, where every language read "Capture paused for system sleep; resume explicitly" and the other notices in English. The English notices now speak to the person, such as **Resume the video to continue.**, instead of telling them to "resume explicitly", and stopping a recording yourself no longer leaves a note telling you to resume it. MCP results keep the English notice.
- **Settings** › **Wallets** now says why managed wallets are disabled in the interface language, such as **Die Wallet-Daten haben die Integritätsprüfung nicht bestanden.** in German, where the translated status ended in English ("Wallet data failed integrity checks. Wallet operations are disabled."). The reason now replaces the sentence about the key-protection backend, which repeated it or, after a failed integrity check, wrongly said no secure backend was available, and the English reasons are worded for people, such as **No secure key storage is available for wallets.** While wallets start, the status no longer adds "Wallet service is initializing." in English.
- The **Video recorder** now says why it refuses an edit or an action in the interface language, such as **Anmerkungen müssen in die Aufnahme passen** in German, where it showed English ("Annotations must fit inside the recording"). This covers annotations, clips, audio events and camera moves that don't fit, returning to the recording's origin, an audio file Hronaut can't read, the recording changing while you choose audio, an export that timed out and a fourth recording. MCP results keep the English text.
- The **Video recorder** now says in the interface language why it refuses an annotation, kept range, audio event or camera move that ends before it starts, such as **Das Ende der Anmerkung muss nach ihrem Anfang liegen** in German, and asks you to check the values of any other edit it refuses. The panel showed the raw list of failed checks, with entries such as `"message": "Annotation end must follow its start"`, in English in every language. An audio file the recorder cannot use, such as one that is not a PCM16 WAV, is now named in the interface language too. `browser_video` keeps the English messages.
- Websites can now read a file you drop on them or pick in their **Open** dialog, such as in an online editor, and a folder you pick and allow: reading failed with `NotAllowedError`, and a picked folder failed even after you chose **Allow**. A file or folder a website keeps, such as one it stores to reopen your recent files, stays readable after the page reloads or Hronaut restarts, and the prompt for reading a folder says so. A website you let change a folder can save inside it until the page reloads. A call page you let use your camera or microphone now sees them as allowed, with their names, so it can list and switch devices, where it saw them as blocked. Electron cannot ask before a website writes a single file you opened or dropped, so that is still refused. File access prompts no longer say their decision applies only once.
- A website no longer waits forever after you pick a location Chromium protects in its picker, or drop such a folder on it, such as your whole Documents or home folder, a system folder, `~/.ssh` or Hronaut's own data. Hronaut says the website can't use it and lets you choose another folder or file in the picker, or cancel; it never gives the website that location, and a dropped folder is refused either way.
- Saving over a file in a website's **Save** dialog (`showSaveFilePicker()`) no longer leaves it empty. Chromium empties the file you pick before the website writes to it, and Hronaut then refused the write, so the website reported an error and the file stayed empty. The website can now save to that file while Hronaut runs, as in Chrome, unless it had already read or tried to write that file, such as one you opened in it: it then saves there once, and you pick the file again for the next save or turn on **Let websites save to files you open or drop**.
- **Settings → Downloads** now says in your interface language why it could not create or open the download folder, such as Hronaut having no permission there, a full disk, a read-only or missing drive, or a file in the way, and includes the code, such as EACCES. It showed the system's English error with the folder's whole path, such as `ENOTDIR: not a directory, mkdir '…'`, or the file manager's own English text. Choosing a folder while the Hronaut window is unavailable is translated too.
- A website's sign-in popup, such as **Sign in with Google**, now works. Hronaut opened the popup in a new tab but gave the website no window for it, so `window.open()` returned nothing, many sites said the popup was blocked, and the popup could not send the result back through `window.opener`. The popup still opens as a tab of the same workspace, with its sign-ins, and stays open if the page that opened it closes. When the popup closes itself, its tab now closes too and Hronaut shows the tab that opened it, where it used to say its page was no longer available. While both are open, the popup and the tab that opened it stay awake. As in Chrome, a popup and its opener on the same origin (scheme, host and port) can read each other's pages, and pausing one does not pause the other, so pause both before typing anything the agent must not read.
- When a workspace other than the first has a pinned tab, tab shortcuts and the tab shown after you close one, or put one to sleep, now follow the tabs on screen. Hronaut put every pinned tab before every workspace's other tabs, so closing a tab could show a tab of another workspace instead of the one beside it, and **Ctrl/Cmd+1** to **Ctrl/Cmd+9** and **Ctrl+Tab** went by that order.
- Hronaut now keeps when each workspace was last used across a restart. Putting the saved tabs back at startup counted as using every open workspace, so after each restart Home's workspace cards all read **Last used now**, and the workspace switcher and **Alt+0** (**Control+0** on macOS) lost which workspace you or an agent used last.
- When you close the tab on screen and it is the last of its workspace's tabs in the strip, or the bottom one with vertical tabs, Hronaut now shows the tab beside it in the same workspace, as Chrome does in a tab group. It showed the first tab of the next workspace instead, so you landed in another workspace with its own sign-ins, and **Close Other Tabs**, **Close Tabs to the Right** and **Close Tabs Below** could do the same when the tab on screen was among those closed. **Put Tab to Sleep** on the tab on screen now also shows another tab of its workspace, waking it if needed, and moves to another workspace only when its own has no other tab.
- **Clear history** now removes the visits in the history file even when Hronaut could not read that file, such as one saved by a newer version or a damaged one, and so does clearing one website's history. Hronaut then listed no history and wrote nothing on clearing, so the visits stayed on disk until the next page you visited replaced the file.
- **Import from browser…** no longer gets stuck when you click **Continue** more than five minutes after opening it, for example after closing the source browser as an error asks, or after the workspace changed. Every **Continue** then said the preview had expired until you cancelled and opened the import again. Hronaut now lists the profiles again and goes on with the one you chose, or asks you to choose again when it cannot tell which one that was.
- A sleeping tab whose website cannot be reached, such as a local dev server you stopped, now opens on the browser's error page for its address, as in Chrome, so **Reload** tries again. Selecting it failed with "The website refused the connection" and left the other tab on screen, and closing the tab beside it failed the same way.
- **Import from browser…** now finds Firefox profiles kept in your configuration folder (`~/.config/mozilla/firefox`, or where `XDG_CONFIG_HOME` points), where Firefox 147 and later put them for a new install. Those profiles were missing from the list, so with no other browser installed it said no supported browser profiles were found.
- **Reopen Closed Tab** (**Ctrl/Cmd+Shift+T**) no longer gets stuck after you restrict a workspace's **Site access** rules. When the most recently closed tab was on a site the new rules refuse, every Ctrl/Cmd+Shift+T failed with that site being blocked, and the older closed tabs, even those of other workspaces, could not be reopened with it. Closed tabs on pages a workspace's new rules refuse now leave **Recently closed**, as the denied pages of its open tabs are replaced.
- **Undo** after closing or archiving a workspace now brings it back as it was: in its place in the tab rail, pinned with its keyboard shortcut if it was, on the tab you were on, and with the tabs you had closed in it back in **Recently closed**. It came back at the bottom of the rail, unpinned, on its last tab, and those closed tabs were gone. Archiving a workspace also keeps which tabs had their zoom set apart from the site's other tabs and each tab's font size, and restoring it from the archive later shows the tab you were on; both were lost.
- When the tab a workspace last showed is closed while you look at another workspace, for example by an agent, going back to that workspace now shows the tab that closing it on screen would show: the tab that opened it, for a popup such as a sign-in window, or else the tab beside it. It showed the workspace's first tab, and agent commands without a tab ID used that tab too.
- A tab you muted now stays muted when it comes back: with **Reopen Closed Tab** (**Ctrl/Cmd+Shift+T**) or **Recently closed**, with **Undo** after closing it, and when its workspace is restored from the archive, with **Undo** after closing or archiving it, or after closing it failed; a duplicate of it is muted too. It came back with sound, although a restart kept it muted.
- With **Follow agents** on, an agent working in the tab you show beside yours in split view no longer takes over your pane. Its calls, once you had paused for a few seconds, made the agent's tab the active pane and moved keyboard focus out of your page, so what you typed next went nowhere, and the address field, the toolbar and Ctrl/Cmd+W then acted on the agent's tab. Follow now leaves a tab that is already in view as it is, and a call on such a tab no longer lets another agent's running call take the view a few seconds later after you used your page.
- In split view, clicking the other pane's page now cancels a sleeping tab you picked that is still waking, as clicking the pane's marked tab already did. The sleeping tab used to replace your split view once it woke, and took keyboard focus while you worked in the pane.
- A sleeping tab you picked no longer replaces the split view you open while it still wakes.
- Opening a split view with a sleeping tab no longer reports an error when you picked another tab or closed one of the two tabs while it woke, such as a failed page load for the tab you closed; the split view you no longer wanted does not open, without a message.
- In split view, touching the other pane's page on a touchscreen now makes it the active pane, as clicking it does. After a tap there, the address field, the toolbar and Ctrl/Cmd+W used to keep acting on the pane you had left.
- Find in page stays open, with its matches, when the page changes its address without loading another page, as in Chrome. On a site that moves its address to the section in view, stepping to a match further down used to close Find and clear its matches.
- Picking an element for an agent, or for an element screenshot, is no longer cancelled when the page changes its address without loading another page. On a site that moves its address to the section in view, scrolling toward the element ended the pick.
- Saving a bookmark's name without changing it, with Rename in Bookmarks or an agent's rename to the same name, no longer moves it to the top of Recently updated, as in Chrome.
- Escape now closes Search tabs after you save or cancel a tab's label there. Focus goes back to the card's Edit label button, where Escape and Ctrl/Cmd+Shift+A did nothing until you moved focus.
- Hronaut's browser keys, such as Ctrl/Cmd+L, Ctrl/Cmd+T and Ctrl/Cmd+W, Ctrl/Cmd+Z for Undo and M on a focused tab, now work while a Russian, Ukrainian, Greek or other layout of non-Latin letters is on. A key that types one of that layout's letters goes by its place on a US keyboard, as in Chrome; before, Ctrl+L with a Russian layout did nothing. A key that types punctuation there, such as the Hebrew layout's W key, still goes by it. Ctrl/Cmd with a key of the number row now goes by its digit where a layout types a letter there, so Ctrl+2 selects the second tab with AZERTY or Czech. Other Latin letters, such as AZERTY's, Dvorak's or the Turkish ı, keep their own.
- **Import from browser…** now finds Chrome, Chrome Beta and Chromium profiles where `CHROME_CONFIG_HOME` or `XDG_CONFIG_HOME` point, as Chrome keeps them there, as well as in `~/.config`. It only looked in `~/.config`, so with either variable set it listed none of them, while with `XDG_CONFIG_HOME` set it found Firefox there. A profile from a folder Chrome no longer uses names that folder, such as Google Chrome (~/.config), so two Default profiles can be told apart.
- **Reopen Closed Tab**, **Ctrl/Cmd+Shift+T** and **Recently closed** in **Search tabs** now put the tab back in its place among its workspace's tabs, as Chrome does. They opened it after the workspace's last tab.
- **Refresh** in **Settings → Workspaces & data** now reads the history totals again too, so totals that failed to load can be tried again; it read only the website list. **Reset to default** in that section, or a failed website clear, while no totals had loaded no longer leaves "Loading history totals…" with nothing loading.
- **Back** in **Import from browser…** now keeps the profile you chose, or chooses none when that profile is gone or can't be told from another. It chose the first profile again, so pressing **Continue** once more read another profile than the one you had picked.
- **New Tab** in a tab's menu now opens the tab in that tab's workspace, and it and **New Tab in Workspace** put the cursor in the address field, as the **+** button and **Ctrl/Cmd+T** do. New Tab opened the tab in the workspace of the tab shown, which differs when you right-click another workspace's tab in the rail, and both left the cursor out of the address field.
- **Open Link in New Tab** and **Open Image in New Tab** in a page's menu now send the address of the page or frame you right-clicked as the referrer, under its referrer policy, as Chrome does, so a site that serves a page or image only to its own pages opens it. They sent none, and such a site refused it.

### Security

- With **Follow agents** on, an agent no longer learns which tab Follow shows, or the name of the agent it follows, when that tab belongs to another workspace. `browser_status` and the other tools that return a workspace's state included both, and tools that return the browser state after an action, such as `browser_navigate`, `browser_select_tab` or `browser_close_tab`, also included another workspace's split view, so an agent could read the IDs of another workspace's tabs and which agent was working there. An agent still sees Follow and split view when they show its own workspace's tabs.
- `browser_storage` no longer deletes HttpOnly cookies. Deleting cookies by name, or clearing them, removed each one through Electron's cookie removal, which also took any HttpOnly cookie of the same name that the page receives, such as a sign-in on a parent path, and the parent domain's own host-only cookie of that name, which the tab never receives. Each cookie is now expired by its exact name, domain and path, and Chromium never lets that replace an HttpOnly cookie.
- `browser_site_data` clearing an origin's cookies no longer removes cookies that only its sibling subdomains or the parent domain receive. Clearing `https://app.example.com` removed the cookies of every `example.com` address, such as an HttpOnly sign-in on `admin.example.com`, and cached HTTP sign-ins for all of them, because Chromium clears cookies for a whole site; an agent allowed only that origin could do it, and the result, which counts only that origin's cookies, did not show it. Now only the cookies that origin receives are removed, including Secure cookies of a local address such as `http://localhost:3000`, which Chromium sends them to. A cached HTTP Basic or Digest sign-in now stays, since Electron cannot clear one for a single origin.
- Creating a workspace as a copy of another now keeps the **Only listed sites** rules you chose for it. They were replaced by the source's rules, so a copy of a workspace that allows every site, made with agent access on, let agents open any site; rules the source also lists are now kept, and any other rule is refused with a message instead of being replaced.
- In **Edit workspace**, turning on agent access together with a change to the Site access rules now turns access on only after the rules are saved. When Hronaut refused the rules, such as one with a path, agent access was already on under the workspace's old rules, which could allow every site, while the editor showed only the error. Now agent access stays off when the rules are refused, a refused name saves nothing, and turning agent access off still happens before looser rules apply.
- A website no longer gets the effect of a click every time one of its pages loads. Hronaut starts watching each page for unsaved edits, and it did so as if you had clicked the page, so right after loading a page could use what browsers keep for after a click, such as entering full screen.
- `browser_workspaces` no longer creates a public observer workspace for an `observerOrigin` such as `https://*.example.com/`. That origin became a subdomain wildcard, so the observer, meant to be limited to one site, allowed every subdomain.
- A signed storage or download link's signature is now redacted in the addresses Hronaut sanitizes for agents and diagnostics: download records and `browser_downloads`, network request addresses and their redirect, referrer and content-location headers, form-encoded network request bodies, debug reports, page snapshots and sanitized URL and cURL copies. The `sig`, `Signature`, `jwt`, `q-signature`, `hdnts`/`hdntl`/`hdnta` and `x-…-signature` values of Azure shared access signature, CloudFront, older S3 and Google Cloud Storage, Tencent COS, Akamai token, Alibaba OSS, GitHub release asset and similar links were kept, so anyone who read them could open the file until the link expired. S3 SigV4 and Google Cloud Storage V4 links were already unusable, since their credential was redacted. Other query values, such as an expiry time, stay readable.
- API keys, sessions and passwords in a few more common forms are now redacted wherever Hronaut sanitizes addresses and form bodies for agents and diagnostics, such as `browser_downloads`, network request details, HAR exports and page snapshots. A Google API `key`, `access_key`/`accessKey`, an API Management `subscription-key`, `auth`, a `sid` or `PHPSESSID` session, a Java session kept in the path (`;jsessionid=…`, also in a relative redirect and with URL detail omitted), and a `pwd` or `passphrase` field were kept: a WordPress sign-in posts its password as `pwd`, so the password stayed in that request's details. Console and diagnostic text now also hides `pwd=`, `passphrase:` and these sessions. Parameters whose names only contain `key`, `auth` or `sid`, such as `keyword` or `author`, stay readable; like `password`, `pwd` and `passphrase` count anywhere in a name.
- Passwords sent in a few more form fields are now redacted in network request details and network search, WebSocket and EventSource messages, the request's copies as cURL, PowerShell or fetch, HAR exports, agents' `browser_network_request` and the links in page snapshots: Drupal's `pass`, `pass[pass1]`, `pass[pass2]` and `current_pass`, WordPress's `pass1` and `pass2` when a password is set or reset, Roundcube's `_pass`, Simple Machines Forum's `passwrd`, and the `pw` field many other sites use, in form and JSON bodies such as Drupal's own REST sign-in. No pattern matched them, so the password stayed readable. Console and diagnostic text also hides `passwrd=`. Names that only contain `pass` or `pw`, such as `passenger`, `compass`, `pwa` or `pass_rate`, stay readable, and so does a JSON `true`, `false` or `null` under `pass` or `pw`, as in a test report; a name that ends in `_pass`, such as `boarding_pass`, is redacted too.
- Workspace names now stay on one line without hidden characters when a workspace is created, renamed or imported from a template: line breaks and tabs become spaces, and invisible formatting characters such as a right-to-left override, a zero-width space or tag characters are removed. An agent could name its workspace with them, so the name added a paragraph to a dialog that named it, read backwards, or hid text in it. The joiners and direction marks that emoji and some scripts need stay, and a name saved before is kept until the workspace is renamed.
- An EVM RPC node's error message no longer passes a key from an address on to the page or agent that sent the request. Hronaut removes addresses from the node's message, but it first turned characters such as `?`, `=`, `&` and `@` into spaces, which split an address there, so `https://upstream.example/v1?apikey=SECRET` reached the page as `apikey SECRET`, and an address with a user name and password kept its host, path and query.
- A tab whose agents you paused now stays paused when it comes back: with **Reopen Closed Tab** (**Ctrl/Cmd+Shift+T**) or **Recently closed**, with **Undo** after closing it, and when its workspace is restored from the archive, with **Undo** after closing or archiving it; a duplicate of it is paused too. Agents could act in it again, although a restart kept it paused. A tab whose input you locked now stays locked in the same cases.
- An agent opening its archived workspace with `browser_saved_workspaces` no longer shows it in the window. It ended your split view and moved keyboard focus into the agent's page, in another workspace, so what you typed next went to that page. The window now stays as it is, as with an agent's other calls; **Follow agents** still shows where it works.
- A download still running when control of its workspace changed, such as when you paused agents, no longer comes back under an agent's control when you archive and restore the workspace. `browser_downloads` listed it again, and the agent could pause, resume or cancel it.
- **Reset to default** in MCP security no longer turns authentication off while Hronaut still accepts connections from other computers. Remote access ends only with a restart, so until then anyone on your network could use Hronaut's browser without the token, with no question asked and both switches showing off. The reset now leaves authentication as it is in that case, also after the restart; with Hronaut on this computer alone it still turns it off.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.3.1] - 2026-10-19

### Security

- A website can no longer capture your screen behind a prompt about your camera and microphone. A page that asked for the screen through `getUserMedia` with `chromeMediaSource: "desktop"` showed "requests “Camera and microphone” permission", and Allow gave it a live video of your whole screen, other apps included. Hronaut now refuses every request to capture the screen, a window or a tab at once, without a prompt, and the website gets a permission error. `getDisplayMedia` requests used to show the same prompt and then fail even when allowed.

### Fixed

- When a website asks for only your microphone or only your camera, Hronaut's prompt now names just that device, such as "Microphone", in Hronaut's language. It used to say "Camera and microphone" for every such request; the line below it already listed the requested devices.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.3.0] - 2026-10-19

### Added

- Agents can check what Chromium itself computes for one element's accessibility, where page heuristics guess wrong: a number input is a spinbutton and a multiple select a listbox. `browser_computed_accessibility` returns the element's computed role, whether and why it is hidden from assistive technology (such as `aria-hidden`, `inert` or not rendered), and states such as expanded, selected, pressed, checked, required and readonly, with states Chromium did not report listed apart from false. The element's name, description and value never leave Hronaut, and elements with too much text to check first are refused.
- Agents can see what a value was when the page's code reached a line, without editing or rebuilding the app. `browser_logpoint` lists a page's scripts and the sources their source maps name, then records an expression at up to five source or script lines each time the page runs them, up to 50 times each for at most five minutes. Each hit pauses the page for about 2 ms while Chromium evaluates the expression under its side-effect check, so an expression that would change the page is refused instead of run; values are bounded and stay in memory, and reading them needs the same page-interaction permission as setting them. A logpoint stops at its hit limit before the page resumes, counting hits in other frames too, only fires in the exact build it was set in, survives a reload of that build, and ends when the page leaves its origin, you click or type in the page, agents are paused, Developer Tools open or you select **Logpoints** in the address bar.
- Agents can inspect apps that keep their state in a Web Worker. `browser_workers` lists the dedicated workers a page's own document started from its own scripts, each with a short-lived handle, and evaluates JavaScript in exactly the worker a handle names, never in the page or another worker. Results are bounded, a script still running at its deadline is stopped, and loading another page, a reload, a pause or the worker ending retires the handle instead of reaching another worker. Workers are never paused, and Hronaut's debugger leaves them again after each call.
- Agents can test an app's passkey registration and sign-in on localhost without your fingerprint reader, security key or a system dialog. `browser_virtual_passkey` attaches a software authenticator to one tab for one exact localhost origin, so the app's own `navigator.credentials` calls create real credentials and real signatures its server can verify; `configure` can make user verification fail, and `status` counts what the authenticator did. It works only with a capability profile whose `browser_virtual_passkey.origin` constraint lists the exact origins; full-access credentials are refused. It starts only when every frame of the page is at that origin, and ends as soon as any frame starts loading another origin, when it expires (10 minutes by default, 30 at most), when agents are paused, the agent loses control or you click or type in the page, when Developer Tools open, and when you select **Virtual passkey** in the address bar. Other tabs and popups keep your real authenticators, credentials stay in memory only, and results never include credential IDs, keys or user names. A sign-in must name the credential, as after a username step: username-less sign-in does not work in Hronaut's browser.
- Agents can find the code behind a DOM change, such as what disabled a button, emptied a list or closed a dialog. `browser_dom_mutation_source` arms a one-time capture on one element for an attribute change, a change below it or its removal, and returns the stack of the first matching change: function names, script addresses as origin and path, and positions, never values or page content. The page resumes at once, the breakpoint is removed after the first match, Hronaut's own snapshots and element lookups don't count as the change, and a navigation, a replaced element, a change of agent control, a renderer crash or opening Developer Tools invalidates it.
- Agents can test date-dependent screens at a chosen moment, such as "today" in a date picker, a greeting or an expiry banner around a calendar boundary. `browser_fixed_date` stages an instant for one tab and its current origin; from the next page load within that origin, whoever starts it, the page's `Date.now()`, `new Date()` and `Date()` return it from the page's first script, while timers, animations, frames, workers and other tabs keep real time and time zone emulation still applies. Staging never reloads the page. The fixed clock does not move, so timeouts measured with Date can stall until it is reset. Loading another origin, a person clicking or typing in the page or a change of agent control disarms it instead of carrying it on, and reset leaves the open page's fixed Date until it reloads; `status` says which.
- Agents can keep a page in its loading state for as long as they need to check it, then finish it with a known response. `browser_network_routes` with `holdUntilReleased: true` on a mock captures the page's next matching GET `fetch` or XMLHttpRequest to its own origin and holds it, so spinners, skeletons and disabled buttons stay on screen while the agent takes snapshots and screenshots; `action: "release"` then answers it with the mock response exactly once, and `action: "cancel"` fails it. A hold lasts at most `holdSeconds` (default 30, up to 120), a tab holds at most four requests, and `action: "held"` lists them without their URLs, headers or bodies. A hold that ends any other way (timeout, clearing request conditions, navigation, closing the tab or Hronaut, opening Developer Tools) fails the request instead of sending it to the real server.

### Fixed

- The window that shows a new wallet's recovery phrase is now in Hronaut's language, including its warning never to share the phrase and its **I saved it** and **Not yet** buttons. So are the window for choosing a video's audio (its title, button and file type) and the title of a tab's Developer Tools window. They used to stay in English in every language.
- A new tab now shows its name in Hronaut's language, such as "Нова вкладка" or "Neuer Tab". This applies in the tab strip, Search tabs, the command palette, split view, the tab menu, the Undo notice after closing the tab, and Home, including while the tab's first page loads. It used to read "New tab" in English in every language. Agents still see the title "New tab", and Search tabs and the command palette find a new tab by the name you see.
- A tab whose site could not be reached is now named in Hronaut's language, such as "Сайт недоступний" or "Website nicht erreichbar", instead of "Site unavailable" in every language. Agents see the same title, in the same language as the page problem they already receive.
- When a website asks for a permission, Hronaut's prompt now names it the way **Settings → Site permissions** does, such as "Location" or "Clipboard read", in Hronaut's language. It used to show Chromium's identifier, such as "geolocation" or "clipboard-read". Requests to lock the mouse pointer or the keyboard, control MIDI devices, keep the screen on or keep site data in persistent storage now have names too, in the prompt and in Settings. A file access request also says "read access" or "write access" in Hronaut's language instead of "readable" or "writable", and its sentence now reads naturally in German, French, Spanish, Polish and Russian.
- The status notice at the top of **Settings → Wallets** now shows an info icon, or a warning icon when wallets are off, like the notices in other settings sections. It used to show the letter "H".
- Hronaut in Ukrainian, Russian, German, French, Spanish or Polish no longer shows the Wallets settings, the video recorder, capability profiles, the remote connections setting and Home's MCP readiness checks in English. About 400 strings in each language had never been translated; they now are, and a test fails when a language shows English labels or sentences again. In those languages, **Settings → MCP security** also no longer says that only processes on this computer can connect while authentication is off: like the English text, it now warns that other computers can too when remote access is on.
- An agent's call on a tab no longer stays shown as running after Hronaut withholds its result because the agent's access changed while it ran, such as a capability profile expiring during a `browser_pwa_lifecycle` read. The activity now ends as failed.
- Recording code coverage no longer freezes a page that contains a `debugger` statement. The page used to stop at the statement until coverage was stopped, so the report missed everything after it; it now keeps running. Opening Developer Tools still ends the recording, and they pause on the statement as usual.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.2.0] - 2026-10-19

### Added

- Agents can copy a finished download into a folder you allow, under a new name, for documents that need a task-specific filename and location. `browser_download_copy` takes a completed download's id from `browser_downloads`, a folder and a portable file name, copies the file byte for byte up to 2 GiB, and returns the copy's path and size. It works only with a capability profile whose `browser_download_copy.directory` constraint lists the exact folders, created in Settings → MCP security; full-access credentials are refused. It never replaces an existing file, refuses a download whose file changed since it finished, creates the copy readable only by your account where the system supports that, and removes only its own partial file if the copy fails, reporting an unknown outcome when it cannot confirm the partial file is gone.
- Agents can fill a plain text field or text area with the exact text of a local file, so long or exact values such as fixtures, generated identifiers or multi-line JSON reach the field without being retyped in the call. `browser_fill_from_file` takes an absolute path to a UTF-8 file of up to 64 KiB, the origin the text is meant for and optionally the file's SHA-256, refuses before writing anything when the page is elsewhere or still loading, the file is unusable, or the text would not fit unchanged (line breaks in a single-line field, carriage returns, past `maxlength`), and reports whether the field holds exactly the text after the page's handlers ran and again a quarter second later, without repeating the text, the field's value or the path. It needs the external-request capability, like file uploads.
- Agents can insert text at the caret of a focused editor, or in place of its selection, without replacing the rest of its content: for continuing a draft, replacing a selected word, rich-text editors, and emoji or non-Latin text in one call. `browser_insert_text` takes a `ref` or `selector` for a text input, textarea or editable region that already has focus and up to 4,096 characters, and sends them through Chromium's native text input, so the page gets trusted `beforeinput`, `textInput` and `input` events as from an input method. Text that a field's `maxlength` would cut short is refused before anything is sent. While the text is sent, a guard cancels its insertion into any other element of the top-level page if focus moves there at that moment; it cannot reach frames, so focus that left for one makes the result unconfirmed. The result says whether the editor took the text (and whether Chromium or the editor itself inserted it), refused it, was blocked or is unconfirmed, including an editor that reported an edit but reset its content, and never repeats the text.
- You can keep URL query strings and fragments out of what agents read, for sites that put session or callback values in their addresses. **Hide URL details from agents** in **Settings → MCP security** (off by default) shows agents tab addresses as origin and path only, without credentials, in workspace state, saved workspaces, tab search, page problems, dialogs, hand-back notes, the URL line of page snapshots, quality checks, URL waits, visual comparisons and WebMCP calls, and a tab title that shows the address is shortened the same way. Results say `urlDetail: "omitted"`. Browsing itself still uses the real address. Paths, page text, screenshots and other tools can still show private details.
- Agents can see the flex container around an element when a card refuses to shrink or a toolbar overflows. `browser_element_inspect` with `includeFlexContainer: true` returns the element's sizing inputs and its immediate parent's flex direction, wrap, row and column gaps, text direction, writing mode and content size, or a reason when the parent is not an ordinary flex container (including shadow hosts, custom elements and native containers such as buttons) or the element is not rendered or out of flow. Siblings, other ancestors, text and attributes are not read, and the report does not say which constraint decided the size.
- Agents can skip receiving a screenshot that shows nothing new, which saves the image tokens of checking a canvas, map or chart again after an action. `browser_screenshot` with `trackChanges: true` also returns an `observationId`; a later viewport capture with `ifChangedSince` set to it returns `UNCHANGED` and no image when the returned image's pixels are identical, or `CHANGED` with the new image and a new id. Captures are compared only at the same page, page scroll position, viewport, zoom, forced CSS state and capture options, and otherwise start over with a fresh image (scrolling inside an element or a changed emulation is compared by its pixels), and a page that changed during the capture or did not answer in time gets its image with `NOT_TRACKED`. JPEG compression and downscaling can hide a small change. Each connection keeps at most 16 fingerprints in memory for 10 minutes after their last use, never the images, and only for results that were delivered. Unchanged pixels do not prove that the page or its state is unchanged.
- Agents can read what a web component renders inside its shadow root, which page snapshots do not show: the buttons, headings and text of components such as those built with Lit. `browser_snapshot` with `shadowHostSelector` captures the open shadow root of one element of the page, with nested open components and slotted content once each, as read-only text listing the same kinds of headings and controls a snapshot lists, without refs, and the rendered text. Content the page does not render, such as a closed `details`, is left out. Form field values and editor content are never read, frames and closed shadow roots are not entered, and nothing in the page is changed. A capture stopped by its node, depth, time or size limit says it is incomplete.
- Agents can drop local files onto a page's drop zone, for importers and attachment areas that have no file input, or to test drop handling itself. `browser_file_drop` takes a `ref` or a `selector` that matches one element and 1 to 20 absolute paths to readable files, and gives the page Chromium's own trusted `dragenter` and `dragover` events carrying the files, as a drag from the file manager would, and the `drop` only when the page accepts them. Before any drag event reaches the page it refuses a target that is missing, matches more than one element, is hidden, covered or a frame, or was replaced, a page shown at a zoom scale other than 1, and paths that are not readable files. The result says whether the page received the drop (`DROPPED`), did not accept it (`NOT_ACCEPTED`, after the drag leaves the page without dropping) or could not be observed (`DROP_UNCONFIRMED`), with the number of files but never their paths or contents. A page may upload files as soon as they are dropped, and a drop does not prove that it read them. It is in the QA and complete tool sets.

### Changed

- Home lists connected agents in a **Connected agents** panel beside the workspace cards instead of a cloud of chips over the greeting. Each client gets one row, the agents that need you first: its avatar with its state as a dot, its name with any bridge it came through shown apart ("Claude", "via mcp-remote 0.1.37"), what it is doing and the workspaces it is doing it in, each one a click away. Several sessions of one client, such as three Claude Code windows, share a row with a **3 sessions** toggle that tells them apart by state, workspace, when each connected and, when they differ, client version; it opens by itself once more than one of them is busy and stays open until you close it. The greeting now stays on one line, the agent status beside it is a single pill with the server's details in a popover that closes on Escape, a click elsewhere or moving focus past it, the workspace search shows its label as a placeholder, and the "Hronaut Home" label above the greeting is gone: Home's title in the window's top bar now carries the Hronaut icon instead.

### Fixed

- Saving a PDF of a tab whose page had crashed closed all of Hronaut. A PDF export or screenshot of a crashed page now fails at once with a message to reload or close the tab, and a screenshot no longer returns an image that is not the page. Both work again once the page loads.
- An agent that connects through a bridge such as mcp-remote is named as the product everywhere Hronaut names agents, as Home's list of connected agents already did: its avatar, card and cursor, the live status strip, the take-over prompt, the Following label, its steps, and Home's live activity and workspace cards now say "Claude (via mcp-remote 0.1.37)" instead of "claude-ai (via mcp-remote 0.1.37)". The one-line agent status in the toolbar and on Home leaves the bridge out, so it reads "Claude is working".

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.1.0] - 2026-10-18

### Added

- Agents can save a screenshot of the visible page as a PNG in the downloads folder without the image coming back in the response, to keep a local QA record their model does not have to look at. `browser_screenshot_save` takes an optional file name and `maxWidth`/`maxHeight`, never overwrites an existing file, and returns only the file's name, path, MIME type, pixel size, byte count and capture time, plus the forced CSS state note when one is applied. Captures with more pixels than an 8K frame, emulated viewports included, and PNGs over 64 MiB are refused. A navigation, a closed tab or a cancelled call before the file is complete fails the save, and Hronaut tries to remove its partial file. When the agents are paused or the workspace's access is withdrawn after the file was written, the agent is told a file was saved but not its name or location. The PNG holds whatever the page shows and stays on your computer. Verified on Linux; macOS and Windows are untested.
- Agents can tap and swipe with one finger on a page with touch emulation turned on, so a mobile carousel, swipe-to-dismiss card or touch-only canvas can be tested through its touch handlers instead of mouse events. `browser_touch` takes `gesture: "tap"` at viewport `x`/`y`, or `gesture: "swipe"` in a straight line to `endX`/`endY` over `durationMs` (50 to 2000 ms, 300 by default). The page gets trusted touch events and touch pointer events, and a tap also its click. The agent turns touch on first with `browser_emulate`; Hronaut never turns it on by itself. The gesture stops when the agents are paused, the page is locked, navigates (within the document too) or changes, or the call is cancelled, and a finger that went down is then lifted with a touch cancel, so the next gesture starts clean. Desktop Chromium touch emulation is not Safari, iOS or real-device testing. Verified on Linux; macOS and Windows are untested.
- Agents can Shift-drag, Alt-drag or Control-drag (Command-drag on macOS), for example to constrain movement or snap differently in a canvas editor. `browser_drag` takes `modifiers` (`Shift`, `Alt`, or `ControlOrMeta`, which is Meta on macOS and Control elsewhere) for element and coordinate drags. The page sees the keys on every mouse event of the drag, from the press through the release; no key events are sent, so no key can stay pressed. Verified on Linux; macOS and Windows are untested.
- Agents can Shift-click, Control-click or Meta-click a control, for example to extend or add to a selection in a list, grid or file manager. `browser_click` takes `modifiers` (`Shift`, `Control`, `Meta`, or `ControlOrMeta`, which is Meta on macOS and Control elsewhere) together with `native: true` and one ref or selector. The page sees the keys only on that click's own mouse events; no key events are sent, so no key can stay pressed. A `ControlOrMeta` click on a link opens it in a background tab of the same workspace. On macOS `Control` is rejected, since a Control click there opens a context menu. Verified on Linux; macOS and Windows are untested.
- The Network panel can copy a request as a PowerShell command. **Copy sanitized PowerShell** sits next to cURL and fetch and writes one `Invoke-WebRequest` command for Windows PowerShell 5.1 or PowerShell 7 and later, with the same secret filtering and body omissions as the other copies. Quotes, `$`, backticks and brackets in the request stay literal, and the body is sent as UTF-8. A request PowerShell cannot send faithfully, such as one with a repeated header or an uncommon method, gets an explicit error instead of a changed command. Agents can ask for the same text with `copyAs: "powershell"` on `browser_network_request`.
- Agents can save a page as PDF with bookmarks for its headings by passing `outline: true` to `browser_pdf_save`, so a long document exported from a wiki or docs site can be navigated from the PDF viewer's outline. The option is experimental and off by default. It makes a tagged PDF, which also carries the page's structure and image alt text and is larger. Bookmarks cover the headings Chromium prints, nested by level; a page without headings gets none. The result still returns only the file name, path and size.
- Agents can save a page as PDF at the paper size its CSS asks for by passing `preferCSSPageSize: true` to `browser_pdf_save`, to check a print stylesheet at its own size. A CSS `@page` size wins over `pageSize` and `landscape`, which still apply when the page sets none. The option is off by default, and a PDF that would have more than 1,000 pages at the CSS size is refused instead of saved.

### Changed

- The address field now fills the toolbar between the navigation buttons and the commands instead of stopping at 520 px in the middle of a wide window. The take-over prompt still fits beside it by taking room only while the field stays at least 520 px wide, and address suggestions open at the field's full width.
- Hronaut now runs on Electron 44.9 (Chromium 152.0.7977.167), which brings that release's security and stability fixes.
- Packaged Hronaut can no longer be started as a plain Node process, ignores `NODE_OPTIONS` and Node inspector switches, and loads its code only from its own `app.asar`, which macOS and Windows now check against the hash recorded at build time. This closes ways another program could run code with Hronaut's identity and permissions; nothing changes for people using the app.
- The tab rail is calmer. The agent status at its bottom stays on one line ("2 agents working" no longer wraps), with **Pause agents** as its icon when the rail is under 340 px wide. **Stay here** under a followed workspace is a quiet text action instead of a pill that filled the row. Rows no longer repeat the lock and muted speaker on every tab while the browser-wide lock or mute is on; the pressed buttons say it once, a tab that plays sound keeps its speaker, and each tab's tooltip still says it is locked or muted.

### Fixed

- A script that never finishes no longer blocks the agent's workspace or your window. Before, when `browser_evaluate` ran a script whose promise never settled, such as one waiting on a request that never answers, the call waited forever: every later action in that workspace was refused as busy until the tab was closed, even after the agent gave up on the call, and when Hronaut was in the background its window could not be focused again. Now `browser_evaluate` waits up to `timeoutMs`, 30 seconds by default and at most 300 seconds, and stops waiting at once when the agent cancels the call. The agent is told the script may still be running in the page, with its effects unknown, and the workspace and window are free again. A script that needs more time can pass a larger `timeoutMs`.
- An agent's action no longer hangs when the page's renderer crashes or is stopped. Before, the call waited forever, and because it kept its workspace busy, every later action in that workspace was refused as busy until the tab was closed; reading a crashed page, such as with `browser_snapshot`, also waited forever. Now an action in flight fails as soon as the renderer exits, with its effects reported as unknown, and actions on the crashed page fail at once with a message to reload or close the tab. You can still lock or unlock the crashed tab, and reloading it makes it work again. A key hold or a native click's press that the crash interrupted still asks the agent to close the tab before the next one, as after any unconfirmed release.
- An agent's hover or drag on a tab whose input you locked now reaches the page. Before, Hronaut's lock kept out every pointer move the agent made: `browser_hover` reported success but the page saw no movement, so no hover menu or tooltip opened, and a drag delivered only its press and release, so a page that follows the pointer while the button is held, such as a canvas editor or a sortable list, saw no drag, although `browser_drag` reported success. Your own pointer input stays locked out.
- When Hronaut refuses a wallet transaction without asking anyone, for example a send from a watch-only account, the page or agent now gets the reason, such as `Wallet policy rejected the request: wallet-capability-disabled`, instead of "Wallet request was rejected by the user". No person saw those requests. Pages still get error code 4001.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.

## [3.0.0] - 2026-10-17

### Changed

- Every theme now sits on the redesigned shell through its colors, corners and edges. Cyberpunk Turbo's hard 4 px corners reach Home and every newer panel instead of a fixed list of controls (pills and round marks stay round, and the page keeps its rounded corners); Cyberpunk's and Turbo's glowing edges reach every dialog and panel instead of four dialogs; and Matrix's background no longer scrolls while nothing happens. Each theme's text, warning, error and success colors now stay readable on every surface: Light and Sepia get darker error and success colors and a gold warning that no longer looks like the amber of a request waiting for you, Sepia's secondary text is slightly darker, Cyberpunk Turbo's error color is lighter, and the dark themes get a brighter warning orange. Sepia no longer borrows the dark themes' pale amber and pink for the paused and error agent status, and error messages in Downloads, Bookmarks, History, site storage and Settings use the theme's error color.
- When another app already uses Hronaut's MCP port, Hronaut now says so in plain words ("Another app is using port 47812, so agents can't connect.") instead of showing `EADDRINUSE`, and offers **Use port 47813**, a free port it found, on Home, in the agent status popover, in Settings and in the startup dialog. One click moves the listener there and saves it; then give your coding agent the new address, which Home shows. A port taken in the meantime is said so everywhere with the next free port offered, a port the system refuses is explained the same way, and when no nearby port is free Hronaut offers one the system picks.
- Home can add Hronaut to Claude Code for you. When Claude Code is on this computer and MCP authentication is off, its setup instructions, and the first-run panel, offer **Set up Claude Code**: Home shows the exact entry it would add to `~/.claude.json` (or replace, if Claude Code points to Hronaut at another address), and nothing changes until you confirm in Hronaut's own dialog. Hronaut saves a byte-for-byte backup beside the file first and keeps every other setting. It asks you to review again if the file changed meanwhile, and points you to the command if the file cannot be rewritten exactly. Agents found on this computer now lead the list of setup instructions, marked **On this computer**. Hronaut only checks that their usual folders or settings files exist; it never runs them.
- Home shows **Live activity** beside your workspaces: what each agent just did, in plain words, with the workspace and when, marked **Local only**. Repeated steps show once with a count, a request still waiting for you says so in amber, and choosing a step opens its workspace. Overview now lists recent actions in plain words too and keeps its setup checks and client list folded away; each check says Ready, Needs attention or Not yet. The MCP endpoint and **Copy URL** moved under **Details** beside the agent status.
- Home opens as mission control for your agents: a greeting with "2 agents connected. 1 workspace needs you.", a chip for each connected agent and **Connect an agent**, and a live card per workspace with its tabs and icons, what its agent is doing or last did, and an amber ring when an agent needs you. The whole card opens the workspace and its **⋯** menu holds the rest. Archiving or clearing a workspace from Home now offers **Undo** instead of asking first, as it does elsewhere in Hronaut.
- Home now updates as soon as an agent connects, acts or asks for you, instead of on its next refresh, and no longer receives MCP session ids. It also keeps the last 50 steps agents finished, in memory only, for its live activity.
- The command palette (Ctrl/Cmd+Shift+P) now also finds your open tabs, workspaces, Settings sections and recently visited pages as you type, in one list under their own headings, so you can jump to a tab, a workspace or a setting without opening another panel. Commands stay first unless something else matches clearly better by name, and a Settings section never outranks a command of the same name, so "downloads" still shows your downloads; with nothing typed the palette lists commands as before.
- Home now uses the same colors, type, corners and shadows as the rest of Hronaut and follows its theme, instead of a palette of its own. Home and the agent status button in the top strip say the same thing in plain words: **Ready for agents**, **Claude Code connected**, **Claude Code is working**, **Needs you**, **Agents paused**, **Getting ready for agents** or **Agents can’t connect**, instead of "MCP server online", "MCP ready" or "MCP error". The server's own state, request counts and any startup error are under **Details** on Home and in the button's popover and tooltip. Agents are named as people know them, such as Claude Code for `claude-code`, here, on their avatars and on their cursor. An agent that quit without saying goodbye stops counting after 5 minutes, as its avatar does.
- Search tabs shows real thumbnails for more of your tabs. A tab keeps the picture it had when it goes to sleep, dimmed under a **Sleeping** badge, instead of "Sleeping — open to preview"; the tab in view is pictured again about a second after you click, type or scroll; and a screenshot of a background tab, by an agent or by you, updates its card. Hronaut still never wakes a tab to picture it, and a tab with no picture yet now says **No preview yet** with its site icon and address. Pin and **Full-page preview** moved from every card into a **⋯** menu beside **×**.
- Settings is rebuilt on the redesign's controls. Each group of settings now sits in a rounded card with a hairline between rows, like the theme picker, and on/off settings that save as soon as you change them use a switch instead of a small checkbox (a few, like the system title bar, still say when they need a restart); screen readers still announce them as checkboxes. The settings column is limited to a comfortable reading width on wide windows. Forms that apply with a Save button, such as the workspace editor, keep checkboxes.
- The workspace editor matches the new Settings cards. Allow direct agent access, Hide from left sidebar and Protect from deletion share one rounded card with a hairline between them instead of three separate boxes, and the Website access, Continuity & human decisions, and Copy or move website data sections are cards with a chevron that turns as they open instead of a plus and minus sign. Its workspace pickers and allowed-sites field use the shared controls and share one look with the name and description fields, and in high-contrast mode a focused field keeps a visible outline. The Keyboard shortcuts dialog now writes keys the way your platform does, as the command palette does: ⌘, ⌥, ⌃ and ⇧ on macOS, Ctrl, Alt and Shift elsewhere. It also lists only your platform's keys for picking an element, history and developer tools: ⌘⌥C, ⌘Y and ⌘⌥I on macOS, Ctrl+Shift+C, Ctrl+H and F12 elsewhere.
- The top of the open tab rail is regrouped. The pin that keeps the rail open is now an icon beside Home instead of a row of its own, with the same tooltip and one click. Below it, a small **Workspaces** heading above the groups carries two icon buttons: Switch workspace, which opens the new workspace switcher, and Create workspace, which moved there from the end of the list. Search tabs stays at the bottom of the rail and on Ctrl+Shift+A (Cmd+Shift+A on macOS). A folded rail still shows Home, the pin under it and Create workspace at the end, and its workspaces and tabs keep their rows when it opens. If a dialog opened from the rail, such as the workspace switcher, closes after the rail has folded behind it, focus now returns to Home, which opens the rail again, instead of being lost. The tab strip above the page is unchanged.
- Each workspace in the tab rail and tab strip is now a card in a soft tint of its color with a 1 px border in that color, and the workspace showing the page in view is tinted a little more, so you can tell at a glance where you are. A round color dot after the folding arrow replaces the thin color bar, and the workspace's header shares its card's color instead of a separate darker band. Dark themes use a stronger tint than light ones; a workspace that needs you keeps its amber border.
- The website now sits in the window as a card with 12 px rounded corners, a hairline edge and a soft shadow, instead of running edge to edge against the toolbar and the tab rail. With the tab rail, the rail, the toolbar and the space around the page share one surface without dividing lines, and on Windows and Linux the minimize, maximize and close buttons sit on that same color. A 10 px margin separates the page from the window's right and bottom edges, from a docked or side panel and, with tabs above the page, from the left edge, so at the same window size the page's viewport is about 10 px shorter and 10 to 20 px narrower. In a short window, a panel docked above or below the page keeps the height it had, so Page tools still shows a whole result, and the margins come out of the page. Each page of a split view is its own card. Home, emulated viewports and the picture of the page under a dialog have the same corners.
- With the tab rail, Hronaut's frame around the page now takes a soft wash of the color of the workspace you are looking at, strongest in the top-left corner behind the rail and fading out before the middle of the window, so you can tell out of the corner of your eye which client or project a page belongs to. Switching to a page in another workspace crossfades the color over 600 ms. Home, Settings and pages outside a workspace keep the plain surface, and so do the tab strip above the page and panels in their own windows. The page itself and the window controls keep their colors, and text keeps its contrast.
- On macOS and on Windows 11 (22H2 and later), the open tab rail is now translucent in the Light and Dark themes: the desktop shows softly through it, with macOS's sidebar vibrancy and Windows' Mica, while the toolbar, the space around the page and the workspace cards keep their solid colors. Linux, older Windows, Windows with the system title bar, the other themes, tabs above the page and the system's Reduce transparency, Increase contrast, transparency effects off or high-contrast settings keep the solid rail. The Find, Zoom and page problem bars now start beside the tab rail instead of under it, so a page problem's message is no longer partly hidden behind the rail.
- The website toolbar is regrouped. The four tab toggles, input lock, agent pause, freeze and mute, now sit together in one capsule instead of four separate boxes. A pressed toggle keeps its fill and a ring in its own color under the pointer, so it never looks merely hovered. The address field is centered between the navigation buttons and the commands and grows to at most 520 px, so on a wide window it no longer stretches across the whole toolbar; status badges such as emulation or request routes lift that limit so they never squeeze out the address, and address suggestions stay under the field when it moves. In a narrower window, such as 1024 px with the tab rail open, the address field fills the first row and every command moves together to a tidy second row that ends where the address ends, instead of a few commands staying beside the address and the rest wrapping loosely below. The last command also keeps a 20 px space before the window controls on Windows and Linux. Every command, tooltip and shortcut is unchanged.
- The toolbar now shows the coding agents working in the workspace you are looking at, as round avatars after the address field. Each shows the first letter of the MCP client's own name, in a color that stays the same for that client. Up to three are shown, then +N with the other names. An idle agent is pale, a working agent has a breathing ring (steady with reduced motion), and an agent that needs you comes first with an amber ring and badge and its reason in the tooltip. Hover shows what the agent is doing in plain words, such as "Opening a page" or "Reading the page"; click opens its card (see below). An agent appears after its first call in that workspace, whatever the tool, and leaves 5 minutes after its last call or when its MCP session closes; one that is waiting for you stays until you answer. Only the client's name (cleaned up, at most 64 characters), the kind of step and, for some steps, what it acts on (see below) reach the toolbar, never typed text, field values, queries or the session ID.
- Clicking an agent's avatar in the toolbar, or pressing Ctrl+. (Cmd+. on macOS), opens a card for that agent under its avatar, above the page. It shows the client's name, "Connected over MCP" with the workspace, whether it is working, idle or needs you and why, what it is doing now, and its last three finished steps, with failed ones in red. From the card you can turn Follow on or off for all workspaces, show or hide agent cursors on the page, pause or resume agents on the tab it used, take over (which pauses agents on that tab and shows it), and show that tab when it is not the one in view. Pause and take over are unavailable while agent control is locked. Esc or the close button closes the card and returns focus to the avatar; clicking anywhere else, switching workspace or leaving the window closes it too, and Follow waits while it is open. The shortcut opens the card of the agent that needs you, or else the first one; a website keeps Ctrl+. for itself, such as for an editor's quick fix, while its workspace has no agents. The agent whose card is open keeps its avatar in view until the card closes, even when other agents would push it into +N; one that disconnects meanwhile stays, marked as disconnected. The card is drawn by Hronaut in its own layer and only ever receives the text it shows.
- An agent's steps now say what they act on, in the avatar's tooltip and in its card: "Clicking “Review order”", "Typed in Promo code", "Opened shop.example/checkout in a new tab", instead of only "Clicking on the page", "Typed" or "Opened a page". Hronaut takes the name when its own page snapshot shows that control to the agent: a button or link by its label, a button input by its caption, and a form field only by its label, placeholder or title, never by what is typed in it or its value; a field without one keeps the general phrase. Addresses show only the site and path, without sign-in details, query or fragment, and only for web pages; search terms keep the general phrase. Steps that act on a CSS selector or coordinates, run scripts or read the page keep the general phrase too, as does any step after the page loads another document. These names reach only Hronaut's own toolbar and card, never agents, saved data or diagnostics.
- When an agent asks for you, the **Needs you** mark on its avatar, workspace and tab now stays until the request is answered or ends, instead of disappearing at your next click or key press anywhere in Hronaut, even in another workspace (a known issue in 2.50.0). A click or key press still tells agents you have seen it, as before: the tray pulse, taskbar flash and notification stop, and `browser_status` and `browser_preflight` no longer report the request. The agent's card now answers it under **Why it needs you**: **Done, hand back** tells the agent that asked that you finished, the same as **Mark as resolved** in the tab menu, and **Dismiss** clears it without saying the task is done. For a decision the agent left for you, the card offers **Review the decision**, which opens the workspace with its activity and decisions shown, and the mark stays until the decision is answered or closed. The mark also ends when, after you saw it, the agent that asked goes on to act in that workspace, such as clicking, typing or opening a page, so it does not linger after the agent continued without waiting; acting on another tab than the one it asked about does not count. A request with no agent avatar to answer it from, such as one made without a workspace, or after the MCP server stopped or agent access to the workspace was turned off, still ends at your click as before. As before, it ends when the request expires, a newer request replaces it, its tab or workspace closes, or you choose **Dismiss** in the tray menu.
- A page that needs you now has an amber ring around it while the request is open: the handoff edge light. When an agent asks for you on a tab, that tab's page gets the ring whenever it is in view; a request for a whole workspace rings each of its pages in view, as the rail marks that workspace. The ring swells once over 2.4 seconds when it appears (it just appears with reduced motion), then holds until the request is answered or ends, so a glance at the window says which page is waiting for you. Hronaut draws it in the space around the page, never on the website, and sets it aside while a dialog or menu covers the page. High-contrast modes show a system-colored outline instead.
- An agent's cursor on the page now carries its name. When an agent clicks, hovers or drags, an arrow in the agent's avatar color glides to the spot with a tag showing the agent's name, such as "Claude Code", so you can tell which agent is acting and where. It glides from where it is in 600 to 900 ms, depending on the distance, instead of appearing in place. Since the page gets the click at once, a small ripple marks the spot as it happens, while the cursor is still on its way; a drag gets the ripple where it grabs, and the cursor stays pressed from the drag's start to its end. The cursor stays for 2 seconds after it arrives and then fades. With reduced motion it jumps and the ripple only fades, and high-contrast modes draw it in system colors. The cursor never takes clicks and is hidden from screen readers, and the website cannot read its name, though a website could still hide or move it, since it is drawn on the page. Hronaut takes it off the page before an agent's screenshot or visual comparison and before saving a page as PDF, so it is not in those captures; video recordings show it. To turn agent cursors off, use **Show agent cursors** in Appearance settings or the new switch in an agent's card.
- When you answer an agent's decision in **Edit workspace → Human decisions**, you can now write to the agent: a note with **Complete review**, **Approve**, **Reject** or **Cancel decision**, or the answer itself when the agent asked for input. The agent gets it with the decision through `browser_human_waiting` `list`, along with when you answered. Hronaut keeps notes in memory only and never saves them, so after a restart a decision shows its state without the note.
- You can now answer most of an agent's decisions right in its card, without opening the workspace. When the agent asks you to look at a page, the card says so in your language and offers **Looks good, hand back**, or **Something wrong?** to send it back with a note on what to fix. When it asks for input, type your answer in the card and press **Send** or Ctrl+Enter (Cmd+Enter on macOS). When it wants approval for an action, the card shows what it would do, up to four steps with whether each can be undone and on which site, and lets you reject it with a reason; approving still happens in the workspace with **Review and approve**, where the exact action is shown. Before you hand back or send an answer, Hronaut checks the page and lists what it found, such as an earlier action whose outcome is unknown, and asks you to tick that you looked at the page as it is now, the same confirmation as in the workspace. If the page changes after you tick, or more than 30 seconds pass before you send, nothing is sent and the card shows the page as it is now for you to confirm again. The card always has a way into the workspace (**Open in workspace**, **Review and approve** or **Review the decision**), and a page Hronaut cannot check from the card, such as one still loading, is answered in the workspace. What you typed stays in the card if sending fails, and is gone when the card closes; an answer already on its way still reaches the agent if you close the card.
- **Follow agent activity** now says whom it follows and stays put long enough to read. It shows the page where an agent is working in any workspace, as before, and with the tab rail the workspace it brought into view now shows **Following** and the agent's name, such as "Following Claude Code", under its header, with **Stay here** to turn Follow off and keep the page in view. When several agents work at once, Follow stays with the agent it showed until 4 seconds after that agent's last step, instead of jumping to whichever agent acted last; an agent's long step, such as waiting for a page, does not keep the others out. When you press a key, click, scroll or touch a page, Follow waits 3 seconds and then moves only with the agents' next steps, so the page does not change under you while you read or type; an agent's own scrolling does not count. The mark goes away when you pick a tab yourself, even the same one again, until an agent's next step, and when the agent disconnects. The tab strip above the page and a folded rail do not show it; the Follow button in the toolbar still shows whether Follow is on.
- You can now keep an agent's live status in view in a strip below the toolbar. Turn on **Pin live status below the toolbar** in Appearance settings, or with the new switch in an agent's card, and every page in a workspace shows the agent working there, what it is doing now, such as "Clicking “Review order”", and **Pause** and **Take over** for its tab. When the agent needs you, the strip turns amber with its reason and a **Hand back** button, or, for a decision, says it is waiting for your decision and offers **Answer**, which opens its card. With several agents the strip shows the one that needs you first, then +N. The strip keeps its place even when no agent is working, so the page does not jump as agents come and go, and the page moves down to make room for it. The chevron at its end unpins it. It is off by default.
- A new **full-page view** gives the website the whole window. Press Ctrl+Shift+F (Cmd+Shift+F on macOS), or choose **Full-Page View** in the View menu or **Toggle full-page view** in the command palette, and the tabs, the tab rail, the toolbar and the pinned live strip step aside; the page grows to fill the window below a slim band that shows its title and leaves room for the window controls. Rest the pointer on that band, or with the tab rail on the window's left edge, and they come back while you use them; move back onto the page, or click it, and they step aside again. They also come back whenever an agent needs you, with its amber avatar, until you answer, and they stay while something you opened from them is open, such as an agent's card, downloads or the site controls, and while Find, Zoom or another bar sits under the toolbar. Keyboard focus still reaches them: Ctrl+L, for example, shows the toolbar and puts you in the address field. Home and Settings show everything as usual. The revealed toolbar has an **Exit full-page view** button; the same keys, pressed in Hronaut or in the website, turn the view off too. While the view is on, the tabs and toolbar don't move the window. The view lasts until you turn it off or close Hronaut. A website no longer receives Ctrl+Shift+F (Cmd+Shift+F) itself, as with Hronaut's other browser shortcuts.
- When an agent is working on a page and you click or type in it, the toolbar now offers **Take over from Claude Code?**, with the agent's name, never over the page. It takes only room the toolbar has to spare, at the start of the commands, so the address field never narrows and the toolbar keeps its height: with less room it shows only its buttons, and with none the agent's avatar gets a small hand badge instead. **Take over**, or Ctrl+Shift+O (Cmd+Shift+O on macOS) whenever an agent is working on the page in view, pauses that agent on the tab (pressed in a page, the tab you pressed it in) and tells it you have control; its next step there fails with that message instead of a general pause. The toolbar then shows **You have control** with **Hand back to Claude Code** (or just **Hand back**, or the badge, as room allows), which resumes the agent and leaves it a short note of what changed: how long you had the tab, whether the page moved to another address or reloaded, and whether you clicked or typed, never what you typed or read. Addresses in the note leave out sign-in details, secret-looking query values and the part after #. Agents read the note in `browser_tabs` as the tab's `handedBack`. The offer lasts 8 seconds after your last click or key press, and only while the agent is still working on that tab; scrolling does not offer it, and × keeps that agent's offers away while it goes on working on the tab. **Take over** in the agent's card and the live strip now works the same way, and any resume of a tab you took over hands it back with the note, as does telling the agent you are done with what it asked (**Done, hand back**, **Hand back** in the strip, or **Mark as resolved**). A website keeps Ctrl+Shift+O for itself while no agent is working on it, and an agent's own Ctrl+Shift+O always reaches the page. In the full-page view the band at the top shows the offer; rest the pointer on it for the button.
- A new workspace switcher gets you to any workspace from the keyboard. Press Ctrl+K (Cmd+K on macOS), choose the search icon in the tab rail's **Workspaces** heading, or run **Switch workspace** from Commands. Workspaces where an agent needs you come first, then those where an agent is working, then the rest by recent use, yours or an agent's, with archived workspaces at the bottom. Each row shows the tab count, up to two of its sites, and whether an agent needs you there or which agents are working. Type to find a workspace by its name, description, an agent's name or a site, then press Enter to go there: an archived workspace is restored, and a workspace without tabs gets a new one. With nothing typed, Enter goes to where an agent needs you or is working, or else to the workspace used most recently. **Search tabs** and **New workspace** sit at its bottom. A website keeps Ctrl/Cmd+K for itself, so its own search shortcut still works there.
- With the tab rail on the left, a long list of workspaces now ends after the first 10 in an **All N workspaces** row that opens the workspace switcher, instead of a rail you scroll through. The workspace you are working in and one where an agent needs you stay in the rail, in their usual place, whatever their position. The row also appears with an amber dot when a workspace you hid from the left sidebar needs you. Workspaces only fold away when there are more than 11, and the tab strip above the page still lists them all.
- An agent's card now has **All steps** under its recent steps. It opens that agent's last 20 steps in the workspace, newest first, grouped by the tab they acted on, each with the time and whether it failed, and **Show tab** takes you to a tab that is still open. A step on the tab you are looking at comes with a small picture of the page as it was right after the step, so you can see what the agent did without replaying it. Hronaut takes a picture only of a tab already on screen, once its page has settled, and keeps it in memory only: it is never saved, and agents never receive it. When an agent works in a tab you are not looking at, a step fails, or several steps follow each other quickly, those steps show without a picture. Closing a workspace drops its steps and pictures. The list follows new steps while it is open, keeps the last steps of an agent that disconnects, and closes with Esc.
- With the tab rail, each workspace's header now shows the coding agents seen there as small overlapping avatars after its name, in the same colors as the toolbar's: a ring while one works, amber while it needs you, dimmed while it is idle, and a +N count past three. Their names and states are in the header's tooltip. A folded workspace now opens by itself when a new agent starts working there or it starts waiting for you. Fold it again and it stays folded while the same agents carry on, even through their pauses; restarting Hronaut opens no folded workspace by itself.
- You can now pin workspaces to the top of the tab rail. Right-click a workspace's header and choose **Pin Workspace to Top**; it moves above the others with a small pin after its name, and workspaces you pin later go after it. **Unpin Workspace** in the same menu puts it back in its place. Pinned workspaces never fold away into the **All N workspaces** row, and the workspace switcher lists them, marked Pinned, after those where an agent needs you or is working and before the rest. Pins are saved with your workspaces; archiving a workspace unpins it. Agents see when a workspace was pinned as `pinnedAt` in `browser_workspaces`, but only you can pin or unpin one.
- When you answer an agent's request for you, the agent's card now shows your answer in its recent steps, with a person icon and when you gave it, such as "You handed it back · 02:15", "You sent it back to fix" or "You approved the action", in place of the request it answered. All steps lists it too. The agent's avatar stays for five minutes after you answer, even when it had waited longer than that, so the card does not turn to "Disconnected" as you answer. Answers are kept in memory only, like the agent's steps.
- New keys to move between workspaces. **Alt+1** to **Alt+9** (**Control+1** to **Control+9** on macOS) go to your first nine pinned workspaces, from the top, and a pinned workspace's tooltip shows its key. **Alt+0** (**Control+0** on macOS) goes back to the workspace you viewed before; press it again quickly to step further back. A key an agent sends stays with the page, so an agent cannot switch your workspace. They work from a website too, unless there is no workspace for the key, and they are listed in Keyboard shortcuts. On macOS, Control with a digit no longer selects a tab or resets zoom; Cmd with a digit still does. On Windows and Linux, Alt alone now shows the menu when you release it rather than when you press it, as other apps do, so Alt with a digit or a click shows no menu; AltGr, which types characters on many keyboard layouts, never shows it.
- Closing tabs, closing a workspace from its editor, archiving a workspace from its header and removing a bookmark now show a toast with **Undo** for 6 seconds instead of asking first. Undo reopens closed tabs in their places, brings a workspace back with its tabs, and puts a bookmark back in its collections; Ctrl+Z (Cmd+Z on macOS) outside a text field does the same. The toast stays while the pointer or keyboard focus is on it, for up to a minute. A closed workspace's sign-ins and site data are deleted only once Undo is gone, and agents cannot reopen or copy it meanwhile. With 50 archived workspaces, closing one still asks first and deletes it at once. Agents' actions never offer Undo.
- The command palette (Ctrl+Shift+P, Cmd+Shift+P on macOS) is redesigned. It is frosted over a blurred page and lists commands under headings: **Recent**, with the last five commands you ran, then **Navigation**, **Current website**, **Application** and **Agents**. When an agent works in the workspace you are looking at, **Agents** comes right after Recent, with **Show agent details**, and **Take over from the agent** while it is working on the page in view. Each command now has its own icon and shows its keys the way your platform writes them, such as ⌘⇧A on macOS and Ctrl Shift A elsewhere. Recent commands are kept on this computer, in your profile only. The workspace switcher and an agent's All steps share the new frosted frame, and the switcher shows Ctrl+K or ⌘K the way your platform writes it.

### Fixed

- When a coding agent quit without closing its MCP session, the toolbar and Home kept showing it as connected until something else changed. It now drops out once its 5 minutes without requests are up.
- When a long agent name is cut short in the toolbar's status button, its tooltip now shows the whole status, such as "Claude Code connected", before the MCP address, instead of only the address.
- Notifications such as **Tab closed** with its **Undo** button now appear at the bottom of the page, centered over it, instead of across the top of the window, so they no longer cover tabs, toolbar buttons or the address field while they are showing. The same goes for Home, Settings and full-page view. While one is up you can keep typing in the address field, and after you click the notification, keyboard focus goes back to the page or field you were using.
- Resizing Hronaut's window no longer makes the tab strip or the toolbar jump for a moment. The room kept for the window's own buttons, such as minimize, maximize and close, now stays the same while the window gets wider or narrower. Before, it briefly grew by the change in width, which could push the toolbar's commands onto a second row for a few frames.
- In Polish, Russian and Ukrainian, counts in Hronaut's window now use the right word form, such as "1 вкладка", "2 вкладки", "5 вкладок" and "21 вкладка", instead of "1 вкладки" and "2 вкладок". Panels, Settings, the workspace switcher, Commands and other dialogs were affected; Home already counted correctly.
- When an agent removed a page's viewport with `browser_resize` and `reset: true` right after setting a smaller one, it could get the old emulated size back, such as 600 × 360, on a busy computer. It now gets the size the page takes in its view, waiting up to a second for the page to catch up.

### Known issues

- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- While a notification such as **Tab closed** shows at the bottom of the page, the page does not get clicks or wheel scrolling in the area just around the notification, about 10 px on each side.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.50.0] - 2026-10-16

### Added

- A tab emulating a viewport smaller than the window now shows that viewport at its exact size, centered on a dotted backdrop with a thin frame, instead of the page sitting in the corner of an empty background. A caption above the page names the size, Desktop or Mobile, and the pixel ratio when it is not 1×, with buttons to rotate the viewport, fit it to the window and return the tab to the window size. When the window is only a little taller than the viewport, the page moves down just enough for the caption; without room above, the caption goes below the page, or into a card beside it when only the sides have room. In split view each pane frames its own tab. The page still gets the emulated viewport, and an agent's screenshots keep the emulated size. Removing the viewport, from the frame, Responsive preview or an agent, gives the page the whole space at once.
- When an agent asks for you, its workspace in the tab rail or tab strip now says so: the workspace's header shows **Needs you** in amber, and the whole group gets an amber border and glow. Before, only a requested tab was marked, so a request that named no tab showed nothing in the rail, and a folded workspace or one you were not looking at gave no sign. The header's tooltip and screen reader description give the agent's reason, and its name ends with "Needs you". As with the tab's mark, it clears when you click or press a key in Hronaut, or when the request's tab or workspace closes. In the top tab strip and in a folded rail, where a header has little room, an amber dot takes the label's place.

### Changed

- Hronaut's toolbar, tab rail, panels and dialogs now show their tooltips in the current theme, with the app's font, instead of the operating system's plain tooltip. A tooltip appears half a second after the pointer rests on a control, below it, or beside it in a vertical tab rail, and always above the website, since Hronaut draws it in its own layer over the page. Moving straight to the next control shows its tooltip at once, and clicking a control or pressing a key hides it. The text is unchanged, including shortcuts, though a very long one, such as a long workspace description, shows its first 12 lines. Screen readers still get it as the control's description, or as its name for icon buttons that had no other name. A panel in its own window keeps the system tooltips.
- Hronaut's interface now uses one type scale, one set of corners and three shadow levels across the shell, dialogs, panels, Settings and the address suggestions, and bundles the Geist Sans and Geist Mono fonts instead of relying on whichever system font was installed. Home uses Geist too. Text uses six sizes and three weights instead of thirteen sizes and ten weights, corners from 6 px up use four radii instead of fifteen, and floating surfaces use three neutral shadows. Some text moves by one step on the new scale, for example 18 to 24 px headings now share 20 px and the address bar text is 13 px, and lines are slightly taller in Geist. Theme colors are unchanged. This is the foundation of the redesign that follows; the fonts are licensed under the SIL Open Font License and listed in the third-party notices.
- Dialogs, menus, popovers and notifications now open and close with a short motion instead of appearing and vanishing at once. A dialog such as Commands, Search tabs or Settings grows in from slightly smaller over the dimmed page and fades out when it closes; menus and popovers grow from their button, and notifications slide in. With the system's reduce motion setting on, dialogs, menus and popovers only fade, and notifications appear without motion. The page stays dimmed under a closing dialog until it has faded out, and a tab picked in Search tabs takes keyboard focus as soon as the dialog is gone.
- Checkboxes, radio buttons and dropdowns across Hronaut, such as in Create workspace, the Page tools dock picker, the Tabs result filter, Settings and Wallets, now use the theme's colors and corners instead of the operating system's blue controls. A checked box or chosen option fills with the theme's accent, and dropdowns show a small chevron. They work the same with the keyboard and screen readers, and high-contrast modes keep the system's own controls.

### Fixed

- Opening Commands, Search tabs, a workspace editor, Settings or another Hronaut dialog no longer flashes the page area white. Before, Hronaut hid the website the moment a dialog opened, and the empty window showed for several frames until the dialog was drawn. Now a still picture of the page stays under the dialog, and the page is hidden only once that picture is on screen. The page also stays visible behind an open dialog, dimmed and softly blurred, instead of leaving an empty area. This also holds when a dialog opens just as Hronaut updates the page's preview for the tab overview, such as right after the page loads or the window is resized.
- On Windows and Linux, the minimize, maximize and close buttons in the top-right corner now dim with the rest of the window when Search tabs, Create workspace, Commands or another dialog with a backdrop opens, and return to their colors when it closes. Before, they stayed at full brightness above the backdrop, because they are drawn above the window's own content. A dialog opened over another dims them by both backdrops.

### Known issues

- An agent's request for you, and the **Needs you** mark on its workspace and tab, end at your next click or key press anywhere in Hronaut, even in another workspace or on a control unrelated to the request.
- A panel opened in its own window keeps the operating system's tooltips instead of the themed ones.
- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.49.0] - 2026-10-16

### Added

- dApps can now run more of viem's read actions through Hronaut's wallet provider: `createAccessList`, `getProof`, `getBlobBaseFee`, `getBlockTransactionCount`, `getTransaction` by block and index, and `simulateBlocks` or `simulateCalls`, which some dApps use to preview a swap's balance changes. Their methods (`eth_createAccessList`, `eth_getProof`, `eth_blobBaseFee`, the block transaction count and by-index methods, and `eth_simulateV1`) are forwarded to the active wallet network's RPC like the other reads, without an account permission or a prompt. Before, they failed with code 4200 in Hronaut, although MetaMask forwards them.
- dApps that sign EIP-712 typed data with the older `eth_signTypedData_v3` method now work in Hronaut. The request gets the same approval dialog, warnings and wallet policy checks as `eth_signTypedData_v4`, and is signed the way MetaMask signs it. Hronaut accepts it only when v3 and v4 produce the same signature: no array types, a declared `EIP712Domain` type and a value for every declared field. Other v3 requests fail with code 4200 and a message that names `eth_signTypedData_v4`, instead of a signature the dApp's contract would reject.
- dApps can now check who signed a message with `personal_ecRecover`, as MetaMask's test dapp does to verify a `personal_sign` signature. Hronaut returns the signing address in the same checksummed form as `eth_accounts`, without a connection or a prompt, since it uses no wallet key and reads no network. Before, the method failed with code 4200 in Hronaut. A signature that is not 65 bytes or cannot be recovered fails with code -32602.
- The local wallet QA fixture's **Sign in with Ethereum** button now checks the signature it gets back with `personal_ecRecover`, as a website's sign-in backend would, and logs `sign-in:verified` with `signerMatches`, so an agent can see that the connected account really signed the sign-in text. The log never shows the address, the text or the signature.
- An agent testing a dApp that batches calls with `wallet_sendCalls` can now see where each batch got to. `wallet_page_requests` lists the site's newest 20 batches as `callBatches`, with the network, how many calls each holds, whether Hronaut is still sending it, stopped before the last call or sent every call, each sent call's transaction hash and status, and the error that stopped it when Hronaut could not send its next call, such as one the account could not pay for. Before, the agent had to pick the batch's transactions out of the page's requests and could not tell a batch that stopped early from one still waiting for a call to be mined. A batch ID that is not a plain ID reads `not shown`, since the page chooses it.
- The local wallet QA fixture has a **Send 1 wei twice in one batch** button that sends two transfers as one EIP-5792 `wallet_sendCalls` batch, as wagmi's `useSendCalls` does, then reads `wallet_getCallsStatus` until the batch is done. It logs only the status code, receipt count and receipt outcomes, never the batch ID, account, recipient or hashes. The wallet QA quickstart shows how to check that Hronaut asks for each call in order and how an agent follows the batch under `callBatches`, including a batch stopped by a rejected call.

### Fixed

- When the network answers that it already has a transaction the person approved, for example after a hosted RPC retried the send itself, the dApp now gets the transaction hash and Hronaut waits for its receipt, as in MetaMask. Before, the request failed although the transaction could be mined, so a dApp could retry or show an error for a payment that went through. Hronaut first checks that the node still holds the transaction, since some nodes also say so for one they dropped. Two identical requests approved at the same nonce sign the same transaction, which the network runs once, so only the first counts as sent and the other fails with "Transaction was already sent by another wallet request".
- An EVM transaction that another transaction replaced, for example after a wallet elsewhere sped it up or cancelled it with the same key, now ends as failed instead of staying submitted forever. Hronaut counts it as replaced when the node no longer holds it and the account has already mined a transaction with its nonce, on at least three checks over a minute. A `wallet_sendCalls` batch stops at such a call instead of waiting 10 minutes, and `wallet_getCallsStatus` reports 400 (not included) when none of its calls reached the chain, or 600 when some did. Before, the batch stayed at 100 (pending). A dropped transaction whose nonce is still unused stays pending, since another node may still mine it.
- A dApp that changes its own route while a wallet request is open, such as a client-side router adding `?from=ETH` to the address while the approval dialog shows, no longer loses that request. Before, any route change in the same page, through `history.pushState`, `replaceState` or a fragment, cancelled the page's pending wallet approvals, so the dApp got "Wallet request was cancelled", and reset the network it had switched to with `wallet_switchEthereumChain` back to the default without a `chainChanged` event. Now only navigating to another document does that. An agent's `wallet_page_requests` also keeps listing the page's requests across such route changes.
- A dApp tab waiting on a wallet approval no longer goes to sleep under it. Before, Memory Saver or **Sleep eligible tabs now** could unload an inactive tab while its page waited on a connection, signature or transaction request, or while its `wallet_sendCalls` batch waited to send the next call; the request stayed open, so a person could still approve and send it although the page that should get the result was gone. Such a tab now stays awake from the moment its page asks, while Hronaut is still preparing the request, until the request is answered or the batch is done, like a tab with an open dialog. An agent's open wallet request for the tab keeps it awake the same way until it is answered or expires.

### Known issues

- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network dropped while its nonce is still unused stays pending, and `wallet_showCallsStatus` is not supported.
- An EVM node that lags behind for more than a minute, or has pruned old transactions, can make a mined transaction look replaced, so Hronaut reports it as failed.
- A link or form on a dApp that starts a download, or that the server answers with no content, counts as leaving the page for wallet requests: Hronaut cancels the page's open wallet requests and returns it to its default network without a `chainChanged` event, although the page stays.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.48.0] - 2026-10-15

### Added

- An agent testing a dApp can now see the wallet calls the page made that failed. `wallet_page_requests` lists the newest 20 as `failedCalls`, with the method and the error the page received, such as a method Hronaut does not support (`eth_signTypedData` gets code 4200), a network it cannot switch to, or a refused token offer. Before, a dApp button that silently caught such an error left the agent with nothing to go on. Reads forwarded to the node, such as `eth_call`, are left out, the page's parameters are never listed, and the wallet's address stays hidden until the agent has account permission.
- dApps that batch calls with EIP-5792, such as wagmi's `useSendCalls` approving a token and then swapping it, now work in Hronaut. `wallet_sendCalls` runs the calls one at a time, in order, each as an ordinary transaction with its own approval dialog or wallet policy check, waits for each call to be mined before preparing the next, and stops at the first call that is rejected, fails, or reverts. `wallet_getCallsStatus` reports the batch's status and receipts to the site that sent it, and `wallet_getCapabilities` tells the dApp that calls are not atomic, so a dApp that requires an atomic batch gets the standard error code 5760 instead.
- "Add token to wallet" buttons in dApps and faucets now work in Hronaut. `wallet_watchAsset` (EIP-747) accepts a valid ERC-20, ERC-721 or ERC-1155 suggestion without a prompt, since Hronaut keeps no token list and accepting moves no funds. Like MetaMask, it refuses with code -32602 an ERC-20 offer whose symbol or decimals disagree with the token contract, so a button with wrong details fails in Hronaut as it would for real users. An agent testing the page sees every offer in `wallet_page_requests` under `suggestedAssets`, with the contract's own symbol and decimals and why an offer was refused.
- `wallet_balance` takes an optional `spender` with `token` on EVM and TRON wallets and also returns that spender's remaining allowance, formatted and raw, marked `unlimited` for an unlimited approval, so an agent testing a dApp can check that its approve step asked for the expected amount or that a revoke cleared it. It uses the same account permission as the token balance.
- The local wallet QA fixture has an **Add token to wallet** button that offers its test token with `wallet_watchAsset`, with editable symbol and decimals, logging only whether the offer was accepted or its error code. The wallet QA quickstart shows how to install a stand-in token on Anvil so a wrong decimals value is refused, and how an agent reads the offers under `suggestedAssets`.
- When a transaction's simulation reverts on an EVM network, the approval dialog now says why under **Revert reason**: the contract's message, such as "Too little received", a Solidity panic such as an arithmetic overflow, a named or unnamed custom error such as `ERC20InsufficientAllowance`, or that it reverted without a reason. Before, it only said the simulation failed, and a transaction without a gas limit whose gas estimate reverted, such as a swap whose price moved, failed before any dialog opened. Like other wallets, Hronaut now prepares such a transaction with a fallback gas limit (95% of the latest block's, at most 16,777,216) so the dialog can show why. An agent testing a dApp sees the same reason as `simulationRevert` in `wallet_page_requests`, and `wallet_prepare_transaction` returns it for the agent's own transactions. Hronaut reads it from the revert data, never from the RPC's error text, and the request still needs a person.

### Fixed

- When the network refuses a transaction a person approved, the dApp and an agent now learn why: for example "the node refused the transaction: nonce too low, the account already used this nonce", or that the account cannot pay for gas and value, the replacement or gas price is too low, the max fee is below the block base fee, the gas limit is out of range, the node already has the transaction, or the transaction is for another chain. Before, they only got "Wallet request failed validation or processing". Hronaut matches the wordings of common EVM nodes and reports them in its own words with the node's JSON-RPC server error code, never the node's text, which can name the RPC endpoint.
- Hronaut no longer follows CCIP-Read (EIP-3668) offchain lookups in its own wallet reads and simulations. Before, a contract could answer the token checks behind a page's `wallet_watchAsset`, an agent's `wallet_balance`, or a transaction simulation with an `OffchainLookup` revert naming any URL, including addresses on the local network, and Hronaut's main process fetched it without asking anyone. Those reads now fail like any other revert. A dApp's own `eth_call` through the provider still returns the revert data, so the page can do the lookup itself in the browser.
- An agent that asks for wallet account access again while the person is approving its first request, such as one polling `wallet_balance`, no longer opens a second **Connect account** prompt. The repeat reuses the request being approved.
- Contract event listeners in dApps built on ethers v6, such as `contract.on('Transfer', …)`, now fire in Hronaut. ethers listens through node filters, which the wallet provider rejected, so the listener retried forever without delivering events. The provider now forwards `eth_newFilter`, `eth_newBlockFilter`, `eth_getFilterChanges`, `eth_getFilterLogs` and `eth_uninstallFilter` to the active wallet network's RPC. A filter belongs to the tab and site that created it and survives the dApp's route changes, so one site cannot read or remove another's filter by guessing its ID. A tab keeps at most 32 filters per site; past that, ethers and viem fall back to polling logs.

### Known issues

- `wallet_sendCalls` batches are not atomic: when a later call is rejected, fails or reverts, the earlier calls stay on chain, as separate transactions would. A dApp that requires an atomic batch gets error code 5760. A batch whose transaction the network drops stays pending, and `wallet_showCallsStatus` is not supported.
- `wallet_balance` marks an allowance `unlimited` only at 2^160 − 1 or more, so a token that stores allowances in 96 bits, such as UNI, shows its maximum approval as a large amount.
- When the node answers that it already has a transaction the person approved, Hronaut still reports the request as failed, although that transaction may be mined.
- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.47.0] - 2026-10-15

### Added

- Wallet approvals for EIP-712 typed data warn when the request looks like a meta-transaction or a delegation: a recognized ERC-2771, GSN, Gelato, Biconomy, 0x, ERC-4337 or Safe 4337 request, a MetaMask delegation, or any type that signs call data in a `data`, `callData` or `functionSignature` field. Someone else submits the signed call and the contract treats it as coming from this account, so it can transfer tokens like a transaction. On mainnet, the typed-data switch keeps these with a person, like Safe transactions.

- Wallet approvals for a typed-data token permit or transfer authorization show **Valid until**, the time until which it can be used: an ERC-20 permit's deadline, a DAI permit's expiry, a Permit2 allowance's expiration or an EIP-3009 authorization's `validBefore`. A permit that never expires, such as a DAI permit with expiry 0 or a deadline set to the maximum integer, or whose end Hronaut cannot read, reads **Never expires** with a warning that it can still be used long after you sign it.

- A `browser_click` result now lists the tabs the clicked page opened while the click ran, through a `target="_blank"` link or `window.open`, under `tabsOpenedDuringClick`, so an agent can go straight to a popup instead of rescanning its tabs. It lists up to five tabs still open in the same workspace and counts further, closed, blocked and failed requests. A page timer that opens a tab during the click is listed too, and a popup that opens after the click returns is not. Clicks that open nothing return the same result as before.

### Fixed

- A TRON contract call that also sends TRX now shows that TRX as its native amount in the approval dialog. Before, a TRC-20 `transfer`, `approve` or `transferFrom` that also sent TRX showed only the token amount, and its simulation left the TRX out. A call that also sends a TRC-10 token is now shown as an unknown contract call, and a TRON amount above 2^53 − 1 sun is refused instead of being signed rounded.
- Adding a bounded wallet policy no longer erases a new draft you started typing while the previous policy was still saving. The form now clears only when it still holds the policy that was saved.

### Known issues

- Typed-data meta-transactions are recognized by type name, by a `bytes` call-data field named `data`, `callData`, `calldata` or `functionSignature`, or as a MetaMask delegation. One that uses another name and another field name is still signed on mainnet when **Also sign typed data on mainnet** is on, so that switch is not a general spending limit.
- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) do not sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.46.0] - 2026-10-15

### Added

- A dedicated agent wallet can sign a website's EIP-712 typed data without a click when you opt in. A new, default-off **Also sign typed data without asking** switch on a website sign-in policy signs `eth_signTypedData_v4` requests from that policy's exact origin on EVM testnets and loopback local chains, only when the typed data is valid, quick to hash, at most 32 KiB and signs this wallet's chain ID, so an agent can test permit and order flows unattended. Managed wallets and imported keys that are not dedicated agent wallets still ask, and each signature counts toward the policy's operation limit. A second, separate **Also sign typed data on mainnet** switch with a warning extends this to a mainnet agent wallet under the mainnet sign-in limits: one origin, at most 100 operations and a seven-day expiry. On mainnet, permits with an unlimited or unreadable amount, and Safe transactions and messages, still ask.

- Wallet approvals for EIP-712 typed data warn when the request looks like a marketplace or exchange order (Seaport, Blur, 1inch, CoW Protocol, 0x or LooksRare), which anyone can fill to take the tokens or NFTs it offers, or a Safe multisig transaction or message, which can move the Safe's assets.

- Transaction approvals for token calls show the token contract, call an approval's destination the spender, and warn that a token approval lets the spender move the token later without asking. NFT `setApprovalForAll` calls are now recognized: granting access warns that the operator can move every NFT in the collection. ERC-20 `increaseAllowance` is recognized too, with a warning that it adds to any existing allowance.

### Changed

- An ERC-20 or TRC-20 approval of at least 2^160 − 1, not only the exact uint256 maximum, now counts as unlimited, so it always needs a person even when a bounded policy lists `erc20.approve`. A `setApprovalForAll` that grants access and every `increaseAllowance` also always need a person. A bounded policy that lists `nft.setApprovalForAll` can now sign a call that revokes an operator without a click.
- A bounded wallet policy signs a token call (`erc20.`, `trc20.` or `nft.` methods) without a click only when it also names the token contract in the new **Token contract** field. Before, a policy matched token calls by recipient or spender alone, so a policy meant for one token also covered any other token sent to the same address. A new policy for a token method must name its token contract, or turn the check off with a new default-off **Allow any token contract** switch, shown with a warning. Existing policies keep loading, but their token calls ask a person; remove such a policy and add it again with the token contract or the switch. Native transfers are unchanged. The destination field is now labelled **Recipient, spender or operator**.

### Fixed

- An agent reading a page's wallet requests with `wallet_page_requests` before it had account permission could see the wallet's address when a request named it, for example a transfer to the wallet itself. That source, destination or token contract now reads `this wallet (address hidden until account permission)` until the agent is granted access.

### Known issues

- Wallet policies saved by 2.45.0 or earlier that list a token method (`erc20.`, `trc20.` or `nft.`) no longer sign token calls without a click. Remove such a policy and add it again with its token contract, or with **Allow any token contract**.
- Websites' raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy, and typed data is signed without a click only by a dedicated agent wallet with the typed-data switch on.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.45.0] - 2026-10-15

### Added

- Websites can connect and sign in without a click when you opt in. A new, default-off **Let this site connect and sign in without asking** switch on a bounded wallet policy approves account connection and `personal_sign` sign-in messages from that policy's exact origin on EVM testnets and loopback local chains, so an agent can test a dApp's login flow unattended. A Sign-In with Ethereum message must name the requesting site, the wallet address and its chain; other plain text is signed without asking only by a dedicated agent wallet. Typed data, raw `eth_sign` and transactions still ask, each connection or signature counts toward the policy's operation limit, and granted access expires no later than the policy. A second, separate **Also allow on mainnet** switch with a warning extends this to a dedicated EVM mainnet agent wallet with one origin, at most 100 operations and a seven-day expiry.

- Wallet approvals show the text of a message to sign under **Message to sign** instead of only inside the raw request, and no longer call readable plain text undecodable. Hidden and direction-changing characters appear as visible `[U+XXXX]` codes with a warning, and a Sign-In with Ethereum or Solana message that names a different website, account or chain than the request gets a warning before you sign.

- Wallet approvals for EIP-712 typed data show the type, app, chain and contract under **Typed data to sign**. Token permits (ERC-20, DAI and Permit2) show the spender and each token and amount, and EIP-3009 transfer authorizations show the recipient and amount, with warnings that the signature lets your tokens be moved, when an amount is unlimited or cannot be read, and when the signature does not name the wallet's chain. The summary reads only the fields the signature covers, and reads amounts the way the signer does.

- The local wallet QA fixture has a **Sign in with Ethereum** button that signs an EIP-4361 message for the page's origin, connected account and chain, logging only whether a signature came back and its length. The wallet QA quickstart shows how to approve it by hand and how to let an agent sign in without a click.

- The local wallet QA fixture has a **Sign a token permit** button that asks the wallet to sign an EIP-2612 permit as typed data, so you can see the spender, amount and warnings Hronaut shows before approving. It logs only whether a signature came back and its length, and sends nothing on chain.

### Known issues

- Websites' EIP-712 typed data, raw `eth_sign`, Solana and TRON requests still need a person to approve, even under a website sign-in policy.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.44.0] - 2026-10-15

### Added

- `browser_emulate` can emulate mobile browser controls for viewport units (`smallViewportHeightDifference`, 0–1000 CSS px): `100lvh` becomes that much taller than `100svh` in one tab, for full-height mobile layout QA. Top-level frame only; `dvh` and address-bar animation are not emulated (#766).

- `wallet_balance` reads TRC-20 token balances on TRON wallets too, with decimals and symbol, alongside ERC-20 and SPL tokens.

- `browser_live_region` records the text of one selected status, loading or result region at each DOM mutation callback, so an agent can review transient updates that a later snapshot misses. Start it with a selector for exactly one region; form fields, editable content, frames, scripts and styles are never read, and reads, observations and duration are bounded. Selected text can be private, so it is never persisted, exported or logged, and navigation, element removal, pausing the agent or a workspace control change stops and releases it. If the region later becomes editable, recording stops before reading it. Results are DOM observations, not screen-reader announcements (#688).

- `browser_css_state_preview` forces `:hover` and/or `:active` styling on one selected element for up to a minute, so an agent can inspect or capture a component's hover or pressed look without moving the pointer. No input events are sent and focus does not change. The address bar shows `Forced :hover` while it is active and lets the person end it, and it also ends on expiry, navigation, removal of the element, pausing the agent or opening Developer Tools. Screenshots, element inspection and visual comparison taken meanwhile are marked with `cssStatePreview` (#478).

- `browser_new_tab` takes an optional `defaultFontSize` (9–72 CSS px) that sets the browser default text size for that tab only, so an agent can check a page at 24px or 32px the way a person with a larger browser font setting sees it. Text sized by the browser default and `em`/`rem` media queries follow it; authored pixel sizes do not. It survives navigation, reload, sleep, duplicating, reopening a closed tab and restart, and the zoom bar shows it (#771).

### Known issues

- Websites still need a person to approve every account connection and message signature, including Sign-In with Ethereum and Sign-In with Solana, even on testnets and local chains.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.43.0] - 2026-10-15

### Added

- `wallet_balance` takes an optional `token` and returns that ERC-20 (EVM) or SPL mint (Solana) balance with its decimals and symbol, so an agent testing a dApp can check that a swap, mint or faucet credited the wallet. It uses the same human-approved account permission as the native balance; RPC details stay out of errors.

- Sign-In with Solana: the Solana wallet supports the Wallet Standard `solana:signIn` feature. Hronaut writes the sign-in text for the requesting site's own domain, rejects another site's domain or address, and the person approves the exact text before it is signed.

- The Solana Wallet Standard wallet advertises version 0 transactions as well as legacy ones, so dApps that build versioned transactions (most current Solana apps) can ask Hronaut to sign them. Undecodable transactions still need human approval.

- The EVM wallet provider answers `wallet_addEthereumChain` (switching to a network already configured on a workspace wallet; websites still cannot add networks or RPC URLs), the EIP-2255 `wallet_getPermissions`, `wallet_requestPermissions` and `wallet_revokePermissions` methods for `eth_accounts`, and the legacy `enable()`, `isConnected()` and `off()` helpers, so more dApps connect without a fallback path.

- dApp pages can read chain state through Hronaut's EVM wallet provider: block number, balances, `eth_call`, gas estimates, receipts, blocks and logs are forwarded to the active wallet network's RPC, so wagmi, viem and ethers reads work without a separate RPC. Reads need no account permission and never sign; revert codes and data reach the page, the RPC URL does not.

- `wallet_page_requests` lets an agent that is testing a dApp see which wallet requests the page made (connect, sign message or typed data, sign or send transaction), with status and transaction hash, for the same tab and page only. It is read-only, and approval stays with a person in Hronaut.

### Known issues

- Websites still need a person to approve every account connection and message signature, including Sign-In with Ethereum and Sign-In with Solana, even on testnets and local chains.
- Token balances cover ERC-20 on EVM and SPL mints on Solana. TRON token balances are not supported yet.
- Hronaut does not inject `window.tronLink` or `window.tronWeb` as a full TronWeb instance; Tron dApps that require TronLink specifically will not detect it.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.42.0] - 2026-10-15

### Added

- `browser_emulate` can emulate the operating-system text-size preference (`osTextScale`, 85–200%) in one tab, for pages that opt in with the `text-scale` meta tag or `env(preferred-text-scale)`. It survives navigation, shows in the tab's emulation summary, and is cleared with `null` or `reset: true` (#715).

- `browser_emulate` can override a tab's safe-area insets (`env(safe-area-inset-*)` and the max variants) for notch and home-indicator layout QA. The override stays in that tab, survives navigation, and is cleared with `null` or `reset: true` (#745).

### Changed

- Show the tab's Lock input, Pause agents, Freeze and Mute toggles as icon buttons at every window width, with tooltips and pressed states. The toolbar stays on one row at 1440 px, the address gets that room, and page freeze has its own snowflake icon instead of sharing the pause icon. Every existing command is kept.

### Fixed

- Wait for workspace initialization before answering startup collection and layout reads, avoiding spurious startup warnings while retaining fail-closed mutation and sender checks.

- The page zoom button's accessible name now includes the visible percentage, and the workspace header's visible name and tab count are separated, so both pass the label-in-name check (WCAG 2.5.3) that axe-core 4.14 adds. Voice-control users can say what they see.

- Allow Close workspace in Edit workspace while all tabs are locked, matching Home’s Clear…. The button was disabled with only a tooltip, so the same workspace could be cleared from Home but not from its editor. The confirmation still applies, and deletion protection still blocks it.

- Vertically centre “MCP ready” with “Pause agents” in the MCP status pill; the status sat 4.5 px lower in the top-tab layout.

### Known issues

- OS text-scale emulation only affects pages that opt in with the `text-scale` meta tag or read `env(preferred-text-scale)`. Clearing was verified on Linux, where the native preference is 100%; restoring a different underlying OS preference has not been reproduced.
- Safe-area emulation sets `env()` values only. It draws no device frame or notch, and omitted fields are 0px, so `env()` fallbacks never apply while an override is active.
- jsdom is held at 30.1.1 because 30.1.2 breaks focus in 6 Home page tests. This affects the test environment only.

## [2.41.0] - 2026-10-15

### Added

- Create tabs whose page zoom is independent of other same-origin tabs with `browser_new_tab` `zoomIsolated: true`. Isolation is fixed at creation, kept across navigation, duplicate, reopen and restart, and shown in the zoom bar.

- Report HTTP Basic authentication challenges in `browser_issues` as `authChallenges`, with origin and request kind only. Hronaut still cancels the challenge and never prompts for or supplies credentials.

- Compare one rendered native text input or textarea with a caller-supplied `expectedValue` in `browser_element_inspect`. Only `match`, `mismatch` or `unavailable` is returned; neither value is echoed, and sensitive controls are excluded.

- Delete one non-HttpOnly cookie by its exact listed domain and path with `browser_storage`, leaving same-name cookies on other paths untouched. Partitioned, ambiguous and HttpOnly identities are rejected before deletion; name-only deletion is unchanged.

- Add opt-in selected-element computed sizing inputs to element inspection, without inferring flex participation or collecting parent context.

### Fixed

- Keep snapshot refs stable for surviving controls within a document, so inserting or removing an earlier control no longer makes every later control appear updated in snapshot deltas. Identity stays outside page JavaScript; replaced or cloned nodes receive new refs.

- Stop startup with recovery guidance when saved workspace metadata is unreadable, invalid, or from an unsupported version, preserving the metadata and workspace storage instead of replacing them with a fresh workspace.

- Preserve enforced, report-only, or unknown CSP disposition in browser issues, the Issues panel, and copied JSON without changing severity.

- Remove residual files for explicitly deleted workspaces on a later startup, after checking storage ownership and recovery metadata. Active and archived workspaces are preserved; ambiguous or unsafe profiles defer cleanup. This is file removal, not secure erasure.

- Keep Page tools search, results, and footer scrollable in short docks while close and dock controls remain available.

- Keep top and bottom diagnostic docks from collapsing in short windows. Constrained layouts give the panel more space while reserving at least one third of the available height for the native website; normal-height layouts and saved dock sizes are preserved. Network copy, footer and header actions remain reachable at the minimum window size and 125% interface scale.

### Known issues

- Stable snapshot refs apply within one document only. A new document restarts numbering at `e1`, a replaced or cloned node gets a new ref, and numbering restarts after one million refs in one document. A stable ref is comparison evidence, not permission to act or proof that an element's meaning is unchanged.
- Exact cookie deletion needs Chromium's debugging connection and is unavailable while Developer Tools is open for the tab. Partitioned and ambiguous identities are rejected rather than deleted.
- Expected value comparison returns a match bit that can confirm a guessed value. It is limited to non-sensitive text inputs and textareas and is a point-in-time observation, not proof of saving or server acceptance.
- HTTP Basic challenge observation records only Basic, non-proxy challenges. Subframe and subresource challenges during a pending top-level navigation are not attributed, and an empty list does not prove that no challenge occurred.
- Isolated page zoom is fixed at tab creation. Its propagation through restart, workspace restore, duplicate and reopen is covered by persistence unit tests and code review, not by an Electron restart test. Older versions reopen such tabs with shared zoom.

- Native image state is a sampled observation of one current top-level light-DOM HTML image, not a loaded, decoded, rendered or future-readiness verdict. Frames, shadow descendants and non-HTML image types are unsupported. Native source strings can be materialized before reduction to a boolean; selector limits do not bound selector CPU cost. Deadlines withhold late results without interrupting renderer work, and unsettled work retains capacity. Image or DOM state can change between the final renderer check and delivery; observations are not atomic compositor evidence. The full sampling, admission and resource limits remain documented in REFERENCE.md.
- Labeled MCP tab creation can create and navigate a tab even when its label save or final publication fails. A committed file replacement can settle after cancellation or authority loss; an unknown outcome does not imply rollback. The saved label can later be changed by a human. Cancellation retains admitted persistence ownership until actual filesystem settlement, potentially indefinitely. Inspect existing state rather than automatically repeating creation to retry a label; durability-unconfirmed and not-saved outcomes have distinct meanings.
- Retained emulation settings are not proof of native application after an interrupted operation. Explicit recovery restores the last committed settings without replaying the failed request or undoing effects already submitted. Unknown network application requires separate explicit condition clearing before emulation recovery. A later queued change can supersede an acknowledged operation before publication; inspect current health instead of automatically replaying it.

- Native right-click is supported only on Linux under the documented already-active, visible, awake, locked-tab and default-geometry restrictions. Opening a page menu and selecting an item are separate authorized actions. Unrestricted click capabilities grant both supported buttons; exact button constraints restrict them. Target sampling is not atomic routing or a handler-execution guarantee. One best-effort matching release can fail during preparation or acknowledgement, leaving physical button/compositor state uncertain; quarantine does not prove restoration. A release acknowledgement does not establish original press success. Cancellation or disconnect retains ownership until actual native settlement, possibly indefinitely. Never automatically replay. Alternate event ordering and unsupported-platform discrimination have controlled source tests, not native Windows/macOS support.
- File-source evaluation requires Linux procfs and a separately authorized exact source tuple; ordinary inline-evaluation permissions do not grant it. Captured source is strict UTF-8, at most 65,536 bytes, and submitted once to the original document context without fallback. Linux-mounted paths can include network, FUSE and pseudo filesystems: local-disk provenance is not established. Acquisition and execution deadlines cannot cancel native filesystem/CDP work or undo submitted effects; pending operations can retain two process-wide acquisition slots, separately two pending-evaluation slots, and workspace ownership indefinitely. Unconfirmed handle closure quarantines capacity. Intervening human-waiting service requests can invalidate review certificates. A byte hash is not a safety/authorship guarantee, expected origin is not a network-egress boundary, and a returned script result does not prove an application postcondition. No automatic replay is authorized after rejection, interruption or uncertain effects. The full admission, cancellation and publication limits remain documented in REFERENCE.md.
- Copy cURL continues to require POSIX-shell syntax. Sanitized copies intentionally omit sensitive and transport headers and do not promise original wire-byte fidelity or PowerShell compatibility.

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.40.0] - 2026-10-13

### Added

- Accept optional task labels during MCP tab creation, with exact created-tab identity and explicit saved, unconfirmed-durability or failed-label outcomes. Cancellation retains pending persistence ownership; late authority loss never implies creation or disk rollback.

- Add bounded, passive `browser_image_state` observations of one image’s native completion and density-corrected intrinsic dimensions without returning source URLs. Reports explicitly retain sampled-state and publication-gap limits.

### Fixed

- Keep Network request details and HAR actions reachable in short left and right docks at enlarged interface scale. The footer scrolls with the details when there is not enough height, while the header controls stay available.

- Identify the POSIX-shell requirement in the Network panel’s cURL copy action and copied feedback in every supported language.

- Reject sanitized cURL copies containing retained literal NUL characters instead of producing an unusable shell command. Show an explicit error without changing the clipboard; Copy fetch preserves the retained body, including NUL characters.

- Separate retained emulation settings from confirmed native application after interrupted changes. Show pending or unknown application instead of reporting retained settings as applied; explicit restoration preserves the last committed configuration without replaying the failed request. Network uncertainty requires its own recovery.

### Known issues

- Native image state is a sampled observation of one current top-level light-DOM HTML image, not a loaded, decoded, rendered or future-readiness verdict. Frames, shadow descendants and non-HTML image types are unsupported. Native source strings can be materialized before reduction to a boolean; selector limits do not bound selector CPU cost. Deadlines withhold late results without interrupting renderer work, and unsettled work retains capacity. Image or DOM state can change between the final renderer check and delivery; observations are not atomic compositor evidence. The full sampling, admission and resource limits remain documented in REFERENCE.md.
- Labeled MCP tab creation can create and navigate a tab even when its label save or final publication fails. A committed file replacement can settle after cancellation or authority loss; an unknown outcome does not imply rollback. The saved label can later be changed by a human. Cancellation retains admitted persistence ownership until actual filesystem settlement, potentially indefinitely. Inspect existing state rather than automatically repeating creation to retry a label; durability-unconfirmed and not-saved outcomes have distinct meanings.
- Retained emulation settings are not proof of native application after an interrupted operation. Explicit recovery restores the last committed settings without replaying the failed request or undoing effects already submitted. Unknown network application requires separate explicit condition clearing before emulation recovery. A later queued change can supersede an acknowledged operation before publication; inspect current health instead of automatically replaying it.
- The Network layout repair covers short left/right docks. Top/bottom diagnostic docks can still collapse at the minimum window size and enlarged interface scale because of shared space allocation; this remains unresolved in [#724](https://github.com/hronaut/hronaut/issues/724). The new footer regression establishes reachability and keyboard focus, not execution of Save HAR.

- Native right-click is supported only on Linux under the documented already-active, visible, awake, locked-tab and default-geometry restrictions. Opening a page menu and selecting an item are separate authorized actions. Unrestricted click capabilities grant both supported buttons; exact button constraints restrict them. Target sampling is not atomic routing or a handler-execution guarantee. One best-effort matching release can fail during preparation or acknowledgement, leaving physical button/compositor state uncertain; quarantine does not prove restoration. A release acknowledgement does not establish original press success. Cancellation or disconnect retains ownership until actual native settlement, possibly indefinitely. Never automatically replay. Alternate event ordering and unsupported-platform discrimination have controlled source tests, not native Windows/macOS support.
- File-source evaluation requires Linux procfs and a separately authorized exact source tuple; ordinary inline-evaluation permissions do not grant it. Captured source is strict UTF-8, at most 65,536 bytes, and submitted once to the original document context without fallback. Linux-mounted paths can include network, FUSE and pseudo filesystems: local-disk provenance is not established. Acquisition and execution deadlines cannot cancel native filesystem/CDP work or undo submitted effects; pending operations can retain two process-wide acquisition slots, separately two pending-evaluation slots, and workspace ownership indefinitely. Unconfirmed handle closure quarantines capacity. Intervening human-waiting service requests can invalidate review certificates. A byte hash is not a safety/authorship guarantee, expected origin is not a network-egress boundary, and a returned script result does not prove an application postcondition. No automatic replay is authorized after rejection, interruption or uncertain effects. The full admission, cancellation and publication limits remain documented in REFERENCE.md.
- Copy cURL continues to require POSIX-shell syntax. Sanitized copies intentionally omit sensitive and transport headers and do not promise original wire-byte fidelity or PowerShell compatibility.

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.39.0] - 2026-10-13

### Added

- Add explicit native right-click for page-authored menus on Linux, limited to an already active visible awake locked tab with default geometry. Menu selection remains a separate action; uncertain input owns one best-effort matching release and never replays automatically.

- Add Linux file-source JavaScript evaluation with a separate exact-tuple capability grant, bounded UTF-8 acquisition and document-bound dispatch. Cancellation retains pending native work and uncertain effects never permit automatic replay.

- Add independent task labels to website tabs from Search tabs. Labels are searchable, remain separate from page titles and addresses, survive navigation and session restoration, and carry through duplication and workspace archiving. Failed saves preserve the previous label; file replacement with an unconfirmed directory flush retains the new label with a durability warning.

### Fixed

- Preserve explicitly empty retained HTTP headers in sanitized cURL copies instead of silently omitting them during replay. Secret and transport headers remain omitted.

- Preserve keyboard focus on retained account-chooser controls when saved-account metadata updates. Removed accounts still return focus to search; updates never activate an account.

### Known issues

- Native right-click is supported only on Linux under the documented already-active, visible, awake, locked-tab and default-geometry restrictions. Opening a page menu and selecting an item are separate authorized actions. Unrestricted click capabilities grant both supported buttons; exact button constraints restrict them. Target sampling is not atomic routing or a handler-execution guarantee. One best-effort matching release can fail during preparation or acknowledgement, leaving physical button/compositor state uncertain; quarantine does not prove restoration. A release acknowledgement does not establish original press success. Cancellation or disconnect retains ownership until actual native settlement, possibly indefinitely. Never automatically replay. Alternate event ordering and unsupported-platform discrimination have controlled source tests, not native Windows/macOS support.
- File-source evaluation requires Linux procfs and a separately authorized exact source tuple; ordinary inline-evaluation permissions do not grant it. Captured source is strict UTF-8, at most 65,536 bytes, and submitted once to the original document context without fallback. Linux-mounted paths can include network, FUSE and pseudo filesystems: local-disk provenance is not established. Acquisition and execution deadlines cannot cancel native filesystem/CDP work or undo submitted effects; pending operations can retain two process-wide acquisition slots, separately two pending-evaluation slots, and workspace ownership indefinitely. Unconfirmed handle closure quarantines capacity. Intervening human-waiting service requests can invalidate review certificates. A byte hash is not a safety/authorship guarantee, expected origin is not a network-egress boundary, and a returned script result does not prove an application postcondition. No automatic replay is authorized after rejection, interruption or uncertain effects. The full admission, cancellation and publication limits remain documented in REFERENCE.md.
- Copy cURL continues to require POSIX-shell syntax. Sanitized copies intentionally omit sensitive and transport headers and do not promise original wire-byte fidelity or PowerShell compatibility.

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.38.2] - 2026-10-12

### Fixed

- Keep late bookmark title/address save errors from appearing after Escape or a collection change dismisses that editor. Successful in-flight edits remain saved; dismissal does not cancel persistence or roll back changes.

- Keep late bookmark-collection save errors from reappearing after the editor is cancelled. Cancel dismisses the editor; a successful in-flight save still updates the collection list and is not rolled back.

- Withhold storage-comparison results when page or agent authority changes through audit settlement and final publication. Interrupted captures preserve completed baselines; failures report whether this operation already changed the in-memory comparison, without rollback or automatic replay.

- Reject pending storage baseline and comparison captures when their document changes between reads or before saving. Completed same-origin baselines and comparisons remain available; storage reads are sequential, not atomic.

- Reject known covered or replaced semantic native-click targets before each press using the retained original element and isolated hit sampling. Partial clicks report attempted and acknowledged input separately, preserve cleanup uncertainty, and never replay automatically. Sampling is not atomic: later page changes can still redirect input. Only text/html documents are supported; embedded and shadow receivers are conservatively unsupported. Unconfirmed cleanup blocks further semantic native clicks on that tab.

### Known issues

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.38.1] - 2026-10-12

### Fixed

- Withhold IndexedDB and storage-usage observations if page, workspace access, control or cancellation changes before publication. Quota fallback stops after authority is revoked; interrupted reads report no mutation.

- Withhold local and session storage results when document, workspace, control or cancellation state changes before publication. Reads discard stale data; submitted mutations report possible effects with execution provenance and no automatic replay.

- Stop pending cookie edits when their document, workspace access, pause state or MCP control changes. Interrupted edits retain native-write counts and uncertain outcomes without replay; results are withheld if those checks fail during settlement. Concurrent cookie-session changes after initial admission remain outside these checks.
- Match the Downloads save-mode confirmation to the current authoritative setting when another change arrives before an earlier response completes.
- Keep a newer MCP port draft free of error feedback from an earlier failed Apply port request. Failures still appear when their submitted draft is unchanged; no listener change is retried automatically.

### Known issues

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.38.0] - 2026-10-12

### Added

- Enable or disable retained Network conditions without rebuilding private mocks, changing priority or resetting remaining matches. Toggles require confirmed native application; explicit clear remains the recovery path.

- Semantically replace or clear a bounded exact option set in one native multiple-select control using `browser_select.values`. Validate the full set before mutation, preserve disabled-control rules, and report uncertain handler or authority changes without replay. No native gesture fidelity is claimed.

### Fixed

- Distinguish retained Network conditions from confirmed native application. Interrupted or partially acknowledged changes stay visibly unconfirmed, including an empty list; explicit clear recovery preserves tab-wide emulation and warns that future requests may reach their normal destination. Do not retry uncertain native commands or paused-request dispositions automatically.

- Finish best-effort renderer input-flag cleanup when its original page is destroyed, so closing during cleanup cannot leave native input waiting on a vanished document. Preserve release acknowledgements, uncertain outcomes, and focus restoration without retrying input.
- Keep successful Network condition additions and removals committed when a later browser-state refresh fails. Clear only the submitted add draft, preserve newer edits, and report the refresh failure separately so a saved condition is not mistaken for a failed change.
- Verify an exact website release publication time against GitHub's published release record. An explicitly unknown fallback time remains unknown while every release identity, asset, and download redirect is still checked; an upload timestamp cannot pass as publication time.

### Known issues

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.37.0] - 2026-10-12

### Added

- Request an integer 1–5000 ms hold of one nonmodifier key with `browser_hold_key` in QA and complete MCP tool sets. The active visible, already awake page outside split view, without child frames, receives one raw down and matching release, without text or auto-repeat; native selections and Developer Tools must be closed. Authority or lock requests interrupt the timed wait. Human input guards stay active. Unconfirmed release blocks further holds until the tab is closed. Ordinary `browser_press` is unchanged.
- Send one bounded native wheel gesture with `browser_wheel` in the QA and complete MCP tool sets. Canvas wheel handlers and nested scrollers receive explicit viewport coordinates and signed CSS-pixel deltas. This first version requires the active visible, human-unlocked, already awake page outside split view and without child frames, default zoom, no emulation overrides and display scale 1. It never unlocks, focuses, moves the pointer or retries; uncertain dispatch requires fresh inspection. `browser_scroll` retains its CSSOM behavior.

### Fixed

- Preserve the selected browser-import destination when workspace transfer loading finishes after a newer editor opens or the destination changes.
- Reject semantic clicks when pause, navigation, or workspace authority changes during asynchronous click preparation, including dialog-handling clicks; uncertain actions are never replayed automatically.
- Withhold screenshots and page snapshots if workspace authority, agent control or cancellation changes while audit persistence is finishing.

### Known issues

- Native wheel and key-hold bounds do not establish a transport deadline. A pending CDP command can retain the debugger queue indefinitely; cancellation does not release it, and lock preparation can time out. No bounded cleanup or transport recovery is promised. Inspect fresh state after uncertain or missing responses; never automatically replay a potentially effective action.
- The earlier local key-hold fresh-call failure remains unclassified. Later controlled probes and green runs verify current guards, not that historical failure's cause or a repair.
- A controlled initial-load semantic-click probe reproduced a document commit during preparation. Readiness waits preserve the setup for human-takeover and dialog tests, but the original CI human-click response and dispatch timeline were not captured. The local probe and later green runs do not establish every earlier failure's cause.
- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.36.0] - 2026-10-11

### Added

- Opt in to compact MCP tab discovery with `browser_tabs`'s `search` argument. Match bounded title/address projections by literal words within one authorized workspace, with explicit counts and truncation, without waking or selecting tabs. URL-derived fallback titles are omitted; credentials, fragments and recognized secret query values are removed from addresses before matching. Explicit page-authored titles and paths may still contain private information. Existing calls retain full tab state.

### Fixed

- Keep Settings open when the first browser state arrives after an early gear click. Later tab switches and explicit Home/New Tab actions still close Settings.
- Recheck native hover, drag and key input authority after asynchronous preparation and before each dispatch. Stop later input when pause, workspace access, cancellation or navigation changes; release an already-pressed button or key once without replaying the action.
- Attempt one matching native button/key release when the down event succeeds but restoring the input lock fails. Keep the outcome uncertain and prevent automatic replay, including when that cleanup release also fails.

- Recheck file-upload authority and captured tab/document context immediately before assigning files. Pause, access revocation, cancellation or context changes during asynchronous preparation now prevent the commit and retain conservative no-retry outcome reporting.

### Known issues

- Historical native input observations during pending lock requests do not establish input origin. Tests now retain observations from compositor lock acknowledgement through terminal server activity; later passing runs do not prove the original cause or a product repair. Identical event shapes remain ambiguous, and the concurrent mouse-input gap remains; use Pause agents for explicit takeover.
- Historical endpoint-startup and first-video-preview pixel failures remain unexplained. Restart ownership and first-presented-frame checks strengthen test evidence; controlled reproductions and later green runs do not establish the original event sequence or a product repair.
- The historical cross-origin-frame immediate parent click-count miss, native screenshot UnknownVizError, resize/evaluate stalls, destroyed-context failures and superseded-navigation ERR_ABORTED success-state behavior remain unresolved. No native-click routing or capture repair is claimed.

## [2.35.0] - 2026-10-11

### Added

- Filter Network requests and sanitized HAR exports by exact observed response source with `response-source:network`, `response-source:disk-cache`, `response-source:prefetch-cache`, `response-source:service-worker`, or `response-source:other-cache`. Negation and existing AND filters are supported without guessing unavailable sources or generating traffic.

### Fixed

- Closing Debug report, Quality audit, Issues, Repro recorder, or DOM changes now retires pending text-copy feedback and clears prior copy success. Late clipboard replies cannot restore success or show an obsolete error after close/reopen; retained reports and recorder state remain available.

- Retire pending Network copies when closing the panel: unfinished HAR exports no longer start a clipboard write after close, and late clipboard replies cannot revive old success or error feedback. Retained requests, selection and filters remain available; already-dispatched clipboard writes and pending file saves are not undone.

- Retire Console copy feedback when closing the panel, so a delayed clipboard result cannot restore an old “Copied” indicator or display an obsolete error after closing or reopening. Clipboard writes already dispatched are not undone; retained messages and filters are preserved.

- Keep Network condition controls busy and retain their displayed list while a condition edit is pending. Overlapping refreshes coalesce into one read after settlement, so uncommitted conditions stay hidden and rules consumed or changed during state synchronization are reconciled without clearing a mutation error or newer draft.

### Known issues

- A cross-origin-frame native-click test failed its immediate parent-page click-count assertion on the first attempt in main CI 38115599919. The instrumented baseline/barrier comparison did not reproduce that failure; its cause remains unresolved. Later passing candidates do not establish a repair.
- An intermittent native screenshot UnknownVizError remains unexplained. Controlled and original-order diagnostics did not reproduce it; no capture fix is claimed.
- Historical resize/evaluate stalls, destroyed-context and endpoint-startup failures remain unexplained; later passing checks do not establish their cause or a repair. Superseded-navigation ERR_ABORTED success-state behavior is also unresolved.
- Native keyboard event-shape matching does not prove input origin; identical shapes remain ambiguous and the concurrent mouse-input gap remains. Use Pause agents for explicit takeover. This release does not change native-click admission or capture behavior.

## [2.34.0] - 2026-10-11

### Added

- Show Chromium’s initial and latest observed request priority in selected Network details, `browser_network_request`, and sanitized JSON copy. Missing observations stay unavailable; scheduling priority does not establish transfer order, server handling or an LCP cause.

### Fixed

- Retire pending Copy HAR results and feedback when clearing the Network list, so an older export cannot copy cleared records or restore obsolete success/error messages. Clipboard writes already dispatched are not undone.

- Count unmatched, unblocked key-down input during agent operations so native-click authority checks can stop later presses. Expected keyboard events are admitted once. Identical event shapes remain indistinguishable; event matching does not prove input origin. Concurrent mouse input retains its existing gap; use Pause agents for explicit takeover.

- Recheck MCP native-click authority before movements and presses across pause/access round-trips, cancellation, navigation/document commits, and compositor unlock. A successful press still receives its matching release. Earlier scroll, hover, or click effects are not rolled back; late invalidation reports `OUTCOME_UNKNOWN` with `retrySafe: false`, so inspect fresh state before retrying. This does not repair hit testing, establish semantic target identity after arbitrary DOM replacement, or guarantee delivery after a CDP transport failure.

- Clear Network content-search matches and errors when the query or Match case setting changes, and ignore replies from searches started before those edits. Submit Search to inspect the edited query.

### Known issues

- An intermittent native screenshot UnknownVizError remains unexplained. Controlled and original-order diagnostics did not reproduce it; no capture fix is claimed.
- Historical resize/evaluate stalls, destroyed-context and endpoint-startup failures remain unexplained; later passing checks do not establish their cause or a repair. Superseded-navigation ERR_ABORTED success-state behavior is also unresolved.

## [2.33.0] - 2026-10-10

### Added

- Inspect passive, value-free native form constraint flags with `browser_element_inspect`'s opt-in `includeValidity`. The validity data includes no field values or validation messages; collecting it invokes no validation UI and does not submit a form or establish submission acceptance.
- Record reviewed URL-path outcomes in Repro and export matching Playwright assertions. Matching compares the serialized pathname and ignores origin, query and fragment; it does not inspect page content or establish business success. Review pathnames before sharing because they may contain private data.

### Fixed

- Recheck agent authority and cancellation before committing MCP PDF exports and before publishing their results after audit settlement. Native rendering is not interrupted immediately. Pre-commit cleanup is best-effort; late rejection may retain an already committed PDF. Inspect the destination before retrying.
- A failed Network request-condition reorder no longer restores a condition removed while its native update was pending or overwrites newer condition-list edits.
- Preserve Network request-condition draft edits made while an earlier condition is being added, including edits during the following state refresh.

### Known issue

- An intermittent native screenshot UnknownVizError remains unexplained. Controlled and original-order diagnostics did not reproduce it; no capture fix is claimed.

## [2.32.0] - 2026-10-10

### Added

- Resolve an agent’s tab attention request explicitly from the tab context menu, and inspect or await that exact human resolution through the read-only `browser_user_attention` MCP tool. Notification acknowledgement remains separate from task completion.

- Search the Home tool reference using multiple words across each tool’s name, category and description.

### Fixed

- Wait for an unresponsive renderer to exit before loading its replacement, and keep later crashes, navigation and tab closure visible during recovery.

- Suppress obsolete MCP endpoint clipboard errors after a newer copy or endpoint change, while keeping current failures visible.
- Suppress obsolete diagnostic text-export clipboard errors after a newer copy, report refresh, recorder mutation or tab context change, while keeping current failures visible.
- Keep Site Storage clipboard errors scoped to the current report and clear copy feedback when the panel closes.
- Suppress obsolete Network request-detail clipboard failure toasts after selecting or refreshing a request, making a newer copy or resetting the tab context, while keeping current failures visible.

### Known issue

- An intermittent native screenshot UnknownVizError remains unexplained. Controlled and original-order diagnostics did not reproduce it; no capture fix is claimed.

### Notes

- Includes the improvements prepared for the unpublished 2.31.0 candidate.

## [2.31.0] - 2026-10-10

### Added

- Search the Home tool reference using multiple words across each tool’s name, category and description.

### Fixed

- Suppress obsolete MCP endpoint clipboard errors after a newer copy or endpoint change, while keeping current failures visible.
- Suppress obsolete diagnostic text-export clipboard errors after a newer copy, report refresh, recorder mutation or tab context change, while keeping current failures visible.
- Keep Site Storage clipboard errors scoped to the current report and clear copy feedback when the panel closes.
- Suppress obsolete Network request-detail clipboard failure toasts after selecting or refreshing a request, making a newer copy or resetting the tab context, while keeping current failures visible.

## [2.30.0] - 2026-10-10

### Added

- Search retained Console messages using multiple words across message text, source and stack frames, with every word matching the same entry.

### Fixed

- Suppress obsolete Console clipboard failure toasts after a newer copy, filtered-view change or tab context reset, while keeping current failures visible.

- Clear Network HAR copy feedback when export filters change, discard obsolete pending exports, and suppress late clipboard failure toasts after newer HAR actions.

- Keep saved-password list focus recovery from overriding another native window or a newer focus action while an account removal or inventory update completes.

- Restore “What's new” pagination focus after loading older releases or a failed request, including the final-page action, only while Hronaut is natively focused and without overriding newer focus or a closed dialog.

## [2.29.0] - 2026-10-10

### Added

- Filter loaded IndexedDB records using multiple words across keys, primary keys, value types and retained previews, without reading additional records or values.

### Fixed

- Restore Home copy-button labels while a new clipboard write is pending instead of leaving an earlier success or failure visible.

- Clear earlier MCP endpoint copy success while another clipboard write is pending or fails, preserving feedback only for the latest successful attempt.

- Label IndexedDB copying as “Copy filtered” when a record filter is active, so the button accurately describes the existing filtered-copy scope in every supported language.

- Clear IndexedDB copy feedback when the record filter changes, including clipboard operations that finish after a filter change.

## [2.28.0] - 2026-10-10

### Added

- Filter retained site-storage entries using multiple words across keys, value previews and cookie domains, without loading additional data.

- Search the current website’s account chooser using multiple words across account names and origins, with locale-aware matching and existing keyboard selection.

- Search saved passwords using multiple words across displayed account names and website origins, with matching and total counts.

### Fixed

- Keep keyboard focus while removing a saved password, then move to a neighboring password or the Saved passwords heading without overriding newer focus.

- Keep keyboard focus while clearing a website's history, then move to a neighboring retained website or the Global history heading without overriding newer focus.

## [2.27.0] - 2026-10-10

### Added

- Search visited websites in Workspaces & data using multiple words across each site's hostname, origin and retained title.

- Search saved site permissions using multiple words across each decision's origin, internal permission name and translated label.

- Search Downloads using multiple words across filenames and displayed origins, combined with status and filename sorting, without searching hidden URL details or saved paths.

- Search browsing history using multiple words across a saved title and address, combined with date, origin and visit-order filters.

- Search bookmarks using multiple words across a saved title and address, within the selected collection and sort order.

## [2.26.0] - 2026-10-09

### Added

- Search tabs using multiple words across titles, addresses, and workspace names, together with the existing result-type filter.

### Fixed

- Clear stale Visual Compare image-copy success feedback while another clipboard attempt is pending or refused.

- Give keyboard-reopened address suggestions a fresh session so delayed events from a closed popup cannot dismiss them or trigger stale navigation.

- Keep recently closed tab labels current while Tab Search stays open, and catch up when the overview regains focus.

- Clear stale diagnostic text-report copy feedback during another attempt and prevent older writes from restoring success while a newer copy is pending or refused.

## [2.25.0] - 2026-10-09

### Added

- Sort Downloads by filename in natural numeric order, combined with existing search and status filters, while retaining newest-first as the default.

- Copy a selected Network request’s displayed sanitized URL directly, preserving redaction markers without reacquiring details or replaying traffic.

### Fixed

- Clear stale Site Storage report copy-success indicators during another clipboard attempt, including refused writes, without changing report contents.

- Clear stale Console copy-success indicators when another clipboard attempt starts, including attempts that fail, while keeping late results from replacing newer feedback.

- Preserve the latest detached-panel request while the renderer loads its startup settings, so a newer panel does not revert to the window’s initial panel.

## [2.24.0] - 2026-10-09

### Added

- Search Downloads by the displayed HTTP(S) origin as well as filename, combined with the existing status filter, without searching hidden URL fields.

- Filter retained Network requests by HTTP status families such as `4xx` or `5xx`, including exclusions, consistently across the human panel, MCP and HAR exports.

- Refresh a selected Network request’s sanitized details after completion without replaying its traffic or changing the list filters.

- Reuse a recorded Repro step’s selector in the checkpoint form, with fresh review required before recording the intended result.

### Fixed

- Keep keyboard focus on Console’s pause/resume control while resumed updates are loading, without accepting duplicate toggles or stealing focus moved elsewhere.

## [2.23.0] - 2026-10-09

### Added

- Search saved site-permission decisions by site origin, permission name, or translated label, with visible/total counts and unchanged hidden decisions.

- Copy the displayed sanitized Network response body directly, retaining redaction and truncation markers without fetching or replaying the request.

- Identify HTTP(S) downloads by their retained download origin directly in the Downloads list, without displaying URL credentials, paths, query strings, or fragments.

### Fixed

- Keep keyboard position in Site permissions settings after forgetting a saved decision or receiving a live removal, with a neighboring control or the section heading as the fallback.

- Keep keyboard focus on Find’s Next/Previous match controls during asynchronous searches, while preventing unavailable or duplicate match requests.

### Documentation

- Clarify when a final Repro checkpoint replaces the exported assertion TODO, with a short workflow for turning an intended result into a regression test.

## [2.22.0] - 2026-10-09

### Added

- Copy a completed download’s saved path without opening its file or folder, with keyboard access and clipboard feedback that clears when the target or panel context changes.

- Pause displayed updates in the human Console while bounded log collection continues, with filters and copying on the displayed rows, one-shot refresh, and explicit unknown pending/missed counts.

- Filter the human Downloads list by Completed, Cancelled, or Interrupted alongside filename search. Interrupted includes both resumable and terminal interruptions, while existing Active and Finished filters keep their lifecycle meaning.

### Fixed

- Remove cleared Network requests from the displayed list immediately, including any request selected while Clear was pending.

- Keep keyboard focus in the bookmark collection filter when a live update removes the selected collection or its open editor, without overriding newer focus or a reopened panel.

## [2.21.0] - 2026-10-09

### Fixed

- Keep keyboard focus on the neighboring finished download after removing a record, including live updates that arrive before the action completes.

- Reject PDF exports when the source tab closes or navigates while printing or writing the file, including a navigation already pending when export starts. Keep tabs awake while a page capture or PDF is rendering.

- Remove a cancelled video export if its authorization changes while the output file is closing, while preserving an observed replacement file.

### Added

- Sort human browsing history by most visited within search, date and origin filters, with keyboard focus retained through live visit updates.

- Sort human Bookmarks by title within search and collections, while retaining the default recently updated order and keyboard focus through live renames.

- Filter Search tabs by open tabs, recently closed tabs, or archived workspaces while searching titles and addresses.

- Filter human browsing history by an exact HTTP(S) origin, together with title/address search and date filters.

- Remove an individual finished download from the human Downloads list while keeping its file and other transfers.

- Copy saved bookmark addresses without opening a tab, with keyboard access and feedback that clears when the panel context changes.

- Inspect bounded native audio/video element state with selector-only `browser_media_state`, including hidden audio (snapshot refs are explicitly unsupported), without exposing source URLs or changing playback, focus or tab lifecycle.

## [2.20.0] - 2026-10-08

### Added

- Add opt-in password-field occupancy to element inspection: report only empty/nonempty/unknown without exporting values or lengths, waking tabs, or changing selection.
- Copy a stored History address without leaving the current page, with accessible confirmation and retryable failure feedback.
- Open a History result in a background tab while keeping the current page, History panel, search and date filter.

### Fixed

- Preserve Downloads keyboard focus when a native pause/resume update arrives after its action reply.
- Reject stale element-inspection responses when workspace access, tab context or cancellation changes while audit results are being persisted.
- Preserve next-row keyboard focus when a bookmark removal publishes its live update before the removal request finishes.
- Keep Bookmarks keyboard focus reachable when an external bookmark or collection update removes the focused row, while preserving newer focus, search and collection selection.

## [2.19.0] - 2026-10-07

### Fixed

- Keep History keyboard focus reachable when a live date or history update removes the focused row, without overriding newer focus or a reopened panel.

### Added

- Filter browsing history by Today or Last 7 days in the computer's local calendar, together with title or address search.

- Organize saved bookmarks into single-level collections, with scoped search and collection removal that keeps every bookmark.

- Hide noisy Console messages with a literal text exclusion filter while preserving retained logs and unfiltered copying.

- Inspect opt-in physical scroll geometry for a selected element without scrolling it or invoking page-authored getters.

## [2.18.0] - 2026-10-07

### Added

- Open a saved bookmark in a background tab while keeping the current page, Bookmarks panel, search and keyboard focus.

- Save pages from browsing history to bookmarks without opening them. Existing bookmarks keep their saved name and dates.

- Filter the Downloads panel by filename and active or finished state, with visible/total counts, keyboard focus recovery, and explicit collection-wide finished cleanup.

- Edit a saved bookmark’s destination from the human Bookmarks panel while preserving its identity and title, with duplicate-address validation and keyboard focus recovery.

- Exclude matching requests with negative Network property filters such as `-domain:metrics.example` and `-url:poll`, consistently across the human panel, MCP, and sanitized HAR exports.

## [2.17.0] - 2026-10-06

### Fixed

- Keep keyboard focus on the current download control after pausing or resuming a transfer.

- Retire video previews when the recording or revision changes, including an externally re-rendered recording between polls, and discard stale preview downloads.

- Preserve keyboard focus when removing browsing-history entries, including the last visible search result and the final entry.

### Added

- Inspect stopped video recordings through MCP as bounded, numbered contact sheets of retained source frames, with explicit recording/revision binding, current origin access checks and sampling omissions.

- Omit one exact object property from a selected incident-package artifact using a reviewed literal path, while preserving other fields and array positions. Editing or rejecting a review retires its previous export approval.

## [2.16.0] - 2026-10-06

### Changed

- Update the bundled Electron runtime to 44.5.1 (Chromium 152.0.7977.130 and Node.js 24.21.0).

### Added

- Bounded same-origin iframe observations through `browser_snapshot frameSelector`, including headings, authored control labels/states and sanitized links while preserving parent context and references and reporting unsupported history and viewport omissions.

- Explicit per-tab ReactDOM 19.2.4 production topology inspection through `browser_react` and the native tab menu, with bounded observations, stale-ID rejection and no automatic reload or restart opt-in.

### Fixed

- Authorize retained worker lifecycle evidence against its captured origin before reading, stopping or clearing it, and recheck authority before returning asynchronous results.

- Update MCP SDK to 1.31.0 for upstream OAuth issuer binding; legacy stored credentials without an issuer still need migration when integrating OAuth clients.

- Reject Solana transaction counters that are truncated, exceed three bytes, or exceed the u16 range with Solana Kit 8.4.0.

- Form typing, selection and batch filling reject native disabled and applicable readonly controls, including state changes during focus, while preserving earlier successful batch writes.

- Update transitive proxy-addr and source-map-js dependencies for upstream IP trust and source-map denial-of-service advisories.

- Keep a final expected-result TODO in Repro exports when actions follow the last checkpoint, so an earlier passing check cannot silently stand in for a later outcome.

- Forked workspaces appear in the workspace tab bar as soon as Home can see them, while their stored data is still being copied.

- Removing a bookmark keeps keyboard focus on a neighboring removal control, the search field, or the panel close button when the collection is empty, without overriding a newer focus choice.

- Docked panels now save the final pointer release position when it differs from the last resize move, for both width and height adjustments.

- Bookmark renaming returns focus to search when the new title no longer matches the current filter, preserving keyboard access to the saved bookmark.

- Workspace-rail resizing now saves the pointer release position even when it differs from the last move event.

- Wallet workspace-scope choices now form native radio groups, so Tab leaves the group without stopping on its unchecked option; arrow-key selection remains available.

### Added

- Add reviewed Repro element-count checkpoints, including zero and hidden matches, with bounded structural selectors and Playwright count assertions.

- Observe bounded service-worker update history from MCP or Site storage → Offline, with version identities, explicit stop controls and retained interruption evidence. Observations always report incomplete history and never invoke worker lifecycle actions.
- Opt-in rendered-font inspection for ordinary leaf elements, with bounded font usage metadata and explicit exclusions for form controls, editors, containers and shadow content.

## [2.15.0] - 2026-10-04

### Added

- Opt-in viewport screenshot labels for selected semantic refs, with bounded image-space geometry and explicit changed, missing, offscreen and overlapping-target outcomes.

- Opt in to bounded CSS declaration candidates and generated stylesheet locations with `browser_element_inspect`’s `cssProperties` option. Computed-only inspection remains the default, and ambiguous cascade winners are not inferred.

- Show Web Vitals for the two latest browser-observed SPA routes in performance reports and Page tools, with distinct navigation identities, explicit collection coverage, and sanitized URLs. Document metrics and baseline comparisons keep their existing meaning.

### Fixed

- Reject Repro text checkpoints containing open shadow roots, preventing a recorded match from disagreeing with exported Playwright assertions while keeping shadow content outside recording scope.

- Show browser profile display names in the import picker, including Chromium account names and a Preferences fallback, while retaining directory disambiguation and safe fallback labels.

## [2.14.0] - 2026-10-04

### Added

- Explain observed LCP with bounded loading and rendering phases in performance reports and Page tools, explicitly marking missing timing evidence and unsupported navigation contexts.

### Fixed

- Repro text checkpoints exclude embedded script and style content, matching exported text assertions, and reject oversized observations with guidance to choose a smaller target.

- Reject performance measurements when the browser environment changes during collection, preserving existing baselines instead of labeling mixed observations with the final settings.

- Reject mixed checkbox/radio states in exported Repro expectations, matching the recorder's checked/unchecked contract.

- Highlight the Settings gear while its page is open so its active state remains visible after the pointer moves away.

## [2.13.6] - 2026-10-04

### Fixed

- Only reference the Settings panel from the gear when the panel exists, correcting the accessibility violation that blocked 2.13.5 publication. Includes the gear toggle and header search redesign from that unpublished candidate.

## [2.13.5] - 2026-10-04

### Changed

- Keep the Settings gear visible as an open/close toggle, remove the separate Settings rail entry, and replace the redundant page heading with section search beside Reset and Close.

### Fixed

- Preserve slow scrolling in Repro recordings by accumulating small movements before applying the scroll threshold.

## [2.13.4] - 2026-10-04

### Changed

- Deliver the redesigned Settings utility tab from the unpublished 2.13.3 candidate, with bottom-of-rail placement, the correct title, fewer duplicate controls, and readable content width.

### Fixed

- Verify the translated active Settings tab instead of the intentionally hidden duplicate gear button. This outdated localization assertion prevented 2.13.3 publication.

- Preserve small CLS changes in performance baseline comparisons so rounding does not hide layout-shift regressions.

## [2.13.3] - 2026-10-04

### Changed

- Place the Settings tab after workspace navigation, at the bottom of the vertical rail. Show the correct Settings title, remove duplicate active-page controls and the modal footer, keep Reset beside the page heading, and constrain settings content to a readable width.

### Fixed

- Ignore late Settings reset completions after the controller is disposed, preventing stale error notifications and new work during teardown.

## [2.13.2] - 2026-10-04

### Changed

- Deliver Settings as a reusable application tab beside Home, including the accessibility, keyboard focus, and responsive Wallets fixes from the unpublished 2.13.1 candidate.

### Fixed

- Use the immutable release commit timestamp for generated Linux update feeds and release history so publication retries retain the same checksums. Version 2.13.1 remains unpublished after its retry correctly rejected changed metadata.

- Retry transient GitHub release readback failures with bounded delays and report a privacy-safe failure cause, while retaining all draft and artifact verification checks.

## [2.13.1] - 2026-10-04

### Fixed

- Keep the Settings tab accessible, restore focus after closing What’s new, and fit Wallets forms beside the visible browser tab rail. Version 2.13.0 was not published because release integration checks found these regressions.

- Update integration coverage for Settings tab navigation and responsive chrome without weakening layout or accessibility assertions.

- Honor line and page mouse-wheel units when scrolling overflowing horizontal or vertical browser tabs.

## [2.13.0] - 2026-10-04

### Changed

- Open Settings in a reusable application tab beside Home. Switch between Settings and browser tabs, retain the selected settings section, and close the Settings tab without closing the underlying page.

### Fixed

- Preserve browser precision for CLS and individual layout-shift scores so small shifts remain visible and contribute accurately to diagnostic totals.

- Retry transient container-registry metadata failures before CI integration tests start, with at most two retries. Test failures still fail the gate immediately.

## [2.12.4] - 2026-10-03

### Changed

- Open Settings as a full-window page with its existing section navigation and independently scrolling content, giving controls the available screen space.

### Fixed

- Prevent delayed Settings permission lists from undoing newer displayed changes, removals, or resets.

- Generate full-window Settings screenshot baselines in the pinned Linux release environment to preserve consistent font rendering. Version 2.12.3 was not published because host-generated baselines differed from CI.

- Refresh Settings visual expectations for the full-window layout. Version 2.12.2 was not published because its old dialog snapshots failed validation.

- Match Repro text checkpoints consistently with exported Playwright assertions when result text contains zero-width spaces or soft hyphens.

- Require an existing target when replaying hidden Repro checkpoints, preventing missing result elements from silently passing as hidden.

- Honor line and page wheel units when scrolling the Settings section rail in narrow windows.

- Keep explicitly visible controls inside hidden containers reachable in modal keyboard wrapping, while excluding inherited hidden and collapsed controls.

## [2.12.1] - 2026-10-03

### Added

- Compare component-scoped snapshot baselines and deltas using the same private root selector, with explicit scope-change rejection and no whole-page fallback.

### Fixed

- Repair release validation after the switch to manual CI, retaining all release publication gates. Version 2.12.0 was not published.

- Preserve checked state alongside disabled state in page and component snapshots, so selected read-only checkboxes and radios remain distinguishable.

- Report native disabled state inherited from fieldsets in page and component snapshots, while preserving the first-legend exception.

- Keep modal keyboard wrapping on visible controls when disclosures are collapsed, while retaining access to their summaries and expanded contents.

- Publish license expiry promptly when a deadline passes during a state update, so the automation-lock notice does not wait for the next minute's refresh.

## [2.11.9] - 2026-10-03

### Fixed

- Reject semantic clicks on native-disabled controls using live page state, including disabled fieldset descendants, instead of reporting success when no click is dispatched.

- Measure semantic drag endpoints together after scrolling, so bringing the destination into view does not move the source away from the drag start.

- Preserve each workspace's remembered tab across restart so Home and agent commands without a tab ID return to the selected tab, while restoring the global active tab independently.

- Preserve native User-Agent Client Hints during locale-only emulation while still overriding browser language; explicit custom User-Agent behavior remains unchanged.

- Record Space activation on native buttons, submit/reset controls, and image buttons as a key action so Repro exports replay activation instead of trying to fill a non-editable control.

## [2.11.8] - 2026-10-02

### Fixed

- Require manual review of Repro actions whose target capture fails, including failures that settle before navigation, instead of silently omitting the action from exported tests.

- Keep an explicit manual-review step when navigation interrupts Repro click or keyboard capture, so a destination checkpoint cannot hide the missing action in an exported test.

- Replay redacted native-select type-ahead using explicitly supplied safe text and keyboard events instead of an invalid fill action; selected values remain unrecorded.

- Render supported primitive Console substitutions as readable plain text and omit CSS styling arguments, while preserving raw capture matching and redacting the assembled presentation.

- Record Space activation on native checkboxes and radio buttons as a key action so exported Repro tests replay it without trying to fill the control.

## [2.11.7] - 2026-10-02

### Fixed

- Preserve complete visual-comparison edge pixels when native zoom introduces floating-point rounding near integer bitmap boundaries, including 400% zoom.

### Added

- Expose recording-scoped video timing observations with source time, capture-attempt bounds and revision changes, while explicitly leaving pixel timing unknown.

- Compare an explicit viewport region with a retained visual baseline, cropped diff and clear coverage labels; reject incompatible region captures while preserving the whole-viewport default.

- Extend real page zoom through 400% in the toolbar, keyboard controls and MCP for reflow QA; existing zoom levels and reset remain available.
- Report point-in-time `focused` and `focusWithin` state in element inspection and copied element reports for keyboard and dialog-restoration checks, with explicit frame/shadow limits. Reject inspection results invalidated by navigation or observation-context changes.

## [2.11.6] - 2026-10-02

### Fixed

- Ignore hidden background CAPTCHA controls during observation-quality checks; add a persisted human-controlled “Detect visible challenges” setting, off by default, with the effective state in assessments. Other quality and permission checks remain active.

- Exclude editable drafts from Repro target labels and descriptions before they enter the timeline, MCP output or reviewed incident packages, while retaining public labels and structural selectors.

### Documentation

- Add an incident handoff checklist and companion-note example for reviewed setup, safe replacement inputs and bounded observation conditions.

## [2.11.4] - 2026-10-01

### Fixed

- Wrap incident-package JSON lines and long tokens in preview and offline exports without changing artifact text or hashes.

- Stop truncated Repro exports before replay so retained checkpoints cannot hide steps omitted at the recording limit.

- Fail a stalled Repro startup page read after five seconds, leave the recording inactive, and allow retry without accepting the late result.

- Keep page URL waits pending when only an iframe changes its route; match the main frame for both full-document and same-document navigation.

- Reset live screenshot and element-picker feedback when the current tab navigates or reloads, ignoring late results from the previous page while preserving frozen area selections.

## [2.11.3] - 2026-10-01

### Fixed

- Mark Network searches as bounded when request or response bodies, stream messages, or retained stream history were truncated, including searches with no matches.

- Stop generated Repro tests at unresolved manual steps instead of allowing another passing checkpoint to hide a skipped action.

- Clear MCP endpoint copy feedback when the address changes, so a newly configured endpoint is not shown as already copied.

- Show a pending state in Find in page instead of stale match counts, and disable match navigation until the current search completes.

- Preserve replacement CPU and code-coverage recordings when an older Clear operation finishes after debugger detachment.

## [2.11.2] - 2026-10-01

### Fixed

- Keep Network search snippets aligned with matching Unicode text instead of slicing at offsets shifted by lowercasing.

- Clear previous Network content-search matches when starting a new search, so pending or failed searches cannot display stale results.

- Recheck generated CSS locator uniqueness for deeply nested elements, reuse a unique supplied target when needed, and reject selectors that cannot be preserved within bounds.

- Keep generated Playwright locators in the inspected light DOM when open shadow roots could introduce additional matches.

- Keep editable values out of element inspection, live picker copies and generated locator names, while preserving public text and layout evidence.

## [2.11.1] - 2026-10-01

### Added

- Review up to ten ordered text replacements in incident packages, with bounded accessible rows, a scrollable review editor and explicit order before approving the exact export.

- Review up to ten exact field omissions in the incident-package editor, with bounded add/remove controls, keyboard focus and fresh approval after edits.

### Fixed

- Capture and search visible `display: contents` components without mistaking their boxless roots for hidden content; keep visibility checks bounded and explicit.

- Align Repro visibility checkpoint observations with rendered visibility, including suppressed content and bounded display-contents descendants.

- Clear rejected incident-package save previews and require fresh review on recovery, while preserving approval when the file dialog is cancelled.

## [2.11.0] - 2026-10-01

### Added

- Search a selected component with `browser_find.rootSelector`, preserving bounded snippets, scope metadata and existing privacy/workspace checks.

- Omit exact JSON field names from reviewed incident text artifacts before export, with bounded rules, omission counts and fresh preview approval.

### Fixed

- Distinguish failed find-in-page searches from zero matches and offer a retry that preserves the query.

- Reject stalled Repro checkpoint page reads after five seconds so Stop and retry can recover; ignore late results without recording an expectation.

- Clear stale incident-package previews and approval when a replacement capture or review fails; recovery requires reviewing the new package.

## [2.10.0] - 2026-10-01

### Added

- Add explicit checked/unchecked Repro checkpoints for native checkboxes and radios, exporting Playwright assertions without capturing form values.

- Record up to three independent tab videos while the human uses another tab, with fixed source/workspace authority, existing memory limits, and explicit pause behavior for unavailable rendering or suspend.

### Fixed

- Exclude nested rich-text editor values from semantic snapshots, search, deltas and WebMCP observations while retaining public text and authored control labels.

- Reject incident-package text replacements that merge JSON field names, preserving evidence instead of silently overwriting a field.

- Prevent global input unlock from waiting indefinitely behind an already-busy debugger queue. Failed preflight keeps locks unchanged and reports how to retry without applying a late unlock.

## [2.9.0] - 2026-10-01

### Added

- Add human-reviewed local incident HTML packages with bounded text evidence, artifact omission, exact-text replacement, frozen previews and integrity hashes.

- Add opt-in component-scoped MCP snapshots with unique CSS roots, explicit outside-scope omission and fresh capture identities.

- Add reviewed visibility and exact-text checkpoints to Repro recordings, with intended outcomes separate from observed matches and Playwright assertion exports.

### Fixed

- Restore arrow-key selection within workspace starting-data, site-access and data-transfer radio groups.

- Keep native disclosure controls in the modal keyboard focus loop, so wallet approval raw details can be reached and expanded before choosing an action.

## [2.8.8] - 2026-10-01

### Fixed

- Keep replacement element and area selections cancellable when an earlier selection’s page cleanup completes late.

- Release pending find-in-page requests immediately when superseded or cancelled, preventing accumulated listeners during rapid searches.

- Preserve a newer page navigation when it interrupts Memory Saver’s fallback wake, instead of incorrectly marking the live page as sleeping.

- Recheck agent licensing before delayed dispatch and show a non-modal expiry notice with license settings and purchase/renewal actions. Update elapsed expiry promptly while preserving manual controls, saved data, and existing trial/offline-grace terms.

- Keep audio composition controls within cue and imported-asset capacity, showing usage and preserving edits and removals when full.

- Flush the containing directory after replacing persisted state on supported POSIX filesystems, strengthening rename durability while preserving Windows, unsupported filesystems and writable directories without read permission.

### Changed

- Update Mediabunny to 1.60.0 and Viem to 2.56.9.

## [2.8.7] - 2026-09-30

### Added

- Compose complete browser clips with original music and sound effects, authorized WAV imports, timed volume/fades and Opus audio, camera zoom/pan and smooth cut transitions, with readable screen-anchored captions.

### Fixed

- Update TronWeb’s HTTP dependency to patched Axios while retaining the existing TronWeb API and production dependency audit gate.

- Settle canceled video exports immediately even when Electron leaves a destroyed export window’s page-load or encoder promise pending.

- Reject obsolete CPU and code-coverage start completions without clearing newer recordings or reloading a detached coverage tab.

- Reject obsolete CPU and code-coverage stop results after debugger detachment or tab replacement, preserving a newer recording instead of restoring or clearing stale profiling state.

- Bound agent-follow activity to the latest 40 dispatches so abandoned older calls cannot accumulate or select an obsolete tab after recent work finishes.

- Update build and lint brace parsers to patched versions that bound deeply nested glob expansion and address published recursion and rewrite advisories.

- Update transitive URI and IP parsers to patched versions addressing published host-normalization, cross-family subnet, and oversized-input advisories.

- Settle MCP activity history when saving a reviewed action outcome fails, preserving the reported storage error and allowing subsequent calls to be tracked.

- Flush persisted state file contents before replacing the prior file, preserving the prior state if the storage flush fails.

- Bound unfinished MCP activity metadata to the latest 40 dispatches so abandoned activities cannot accumulate throughout a long browser session.

## [2.8.6] - 2026-09-30

### Fixed

- Sign hex-looking Solana and Tron message strings as their UTF-8 text, preserving EVM hex decoding and explicit binary message inputs.

- Keep a live page selected when concurrent tab closing removes an already-destroyed active tab before its earlier close completes.

- Show capability-profile validation errors for argument constraint keys that collide with JavaScript prototype names, allowing the form to be corrected and resubmitted.

- Release workspace cookie listeners after the last tab closes, including when its native WebContents has already been destroyed.

- Cancel docked-panel resizing when the panel closes or Escape is pressed, releasing the pointer and restoring the prior size preference without saving a partial drag.

## [2.8.5] - 2026-09-30

### Fixed

- Restore workspace quick-setting checkboxes to their saved values after a rejected preference change, keeping open and archived cards accurate without rebuilding their controls.

- Suppress errors from obsolete workspace editor lookups after a newer action, dismissal, or competing modal takes over, while retaining current lookup failures and the newer browser import destination.

- Discard pending related network request selections when the panel context or selected request changes, preventing stale lookups and feedback in another tab.

- Give recorded arrows and callout pointers rounded chevron heads, a matching contrast outline, and proportional heads for short arrows and drawing entrances.

- Read navigation history through the retained tab handle so a native view being torn down cannot interrupt browser state snapshots.

- Keep older HAR export completions from overwriting a newer clipboard copy or replacing its feedback with stale errors.

- Track compressed response body bytes separately from decoded content bytes for accurate HAR sizes, without counting headers or sanitized text characters as body bytes.

- Export HAR request body sizes from byte metadata, marking unavailable sizes as unknown instead of reporting character counts as bytes.

- Copy HEAD requests with cURL header-only handling so valid responses do not hang or fail while waiting for a body.

- Report file-upload selector errors directly and release their debugger handles instead of attempting to upload into an exception object.

- Release remote debugger objects after script evaluation, including exception handles, so repeated failed evaluations do not retain extra references until navigation.

- Preserve explicit null results from background and dialog-handled JavaScript evaluation instead of changing them to undefined.

- Preserve thrown primitive values in console exception diagnostics instead of reporting only “Uncaught”, while retaining redaction and message limits.

- Serialize native tab and global input-lock changes through rollback so a failed request cannot undo a newer successful lock.

- Preserve regular-expression patterns and flags in IndexedDB previews, marking oversized patterns as truncated instead of displaying empty objects.

- Keep keyboard focus moving between available modal controls when a fieldset or explicitly focusable button is disabled.

- Show a waiting spinner while input-lock, mute, agent pause, or page lifecycle changes are queued or applying, and prevent duplicate clicks until they finish.

- Do not restore an outdated window focus owner when an agent action finishes after the human has moved away from Hronaut.

- Keep background tab replacement and page popups from requesting keyboard focus, and avoid raising an already visible window when an agent asks to show Hronaut.

- Read only the bounded set of object property values needed for IndexedDB previews, avoiding full-record entry allocation for large objects.

- Omit oversized IndexedDB field names with an explicit truncation marker instead of shortening them and overwriting another field in the preview.

- Distinguish NaN and positive/negative infinity from null in IndexedDB record previews, including nested arrays and floating-point typed arrays.

- Preserve complete empty storage values when diagnostic preview budgets are exhausted, instead of omitting them or marking them truncated.

- Patch vulnerable undici dependencies used by Electron downloads and native-build tooling, including preservation of custom connection policies.

- Preserve storage-change truncation markers when the snapshot preview budget omits a value completely.

## [2.8.4] - 2026-09-29

### Fixed

- Read individual local/session storage keys directly instead of enumerating every entry on large sites.

- Keep local/session storage results tied to the page where they ran, and reject operations if navigation changes the URL before execution.

- Report complete single-key storage lookups accurately even when the site has more than 200 entries; retain truncation flags for capped lists and values.

- Keep truncated storage previews out of the editor to prevent accidental replacement of complete values with partial text; explain how to enter a complete replacement.

- Allow reading, editing, and deleting valid empty or whitespace-only local/session storage keys through MCP and the Site storage editor.

- Preserve complete Unicode characters and byte limits in storage-change baselines and comparison values, sharing the storage preview decoder.

- Preserve complete Unicode characters in bounded storage previews and keep multilingual values within per-value and total byte limits.

- Keep cookie operations and their results scoped to the original page and browser session when the tab navigates during a storage request.

- Reject IndexedDB and storage-usage reports collected across page changes, including the StorageManager fallback, using a shared inspection guard.

- Reject offline-app inspections when the tab navigates or closes during collection, preventing reports that mix different pages.

- Mark Cache Storage listings as incomplete when oversized cache names are omitted, instead of reporting only the remaining caches as a complete list.

- Redact Cache Storage header values using complete header names before display limits, and preserve prototype-named headers as ordinary diagnostic data.

- Resolve offline-app manifest URLs before redaction and truncation, protecting credentials in long protocol-relative URLs and preserving the correct base directory for relative fields.

- Omit oversized page-metadata URLs explicitly instead of truncating credentials into misleading hostnames; keep relative links resolvable when the page URL is omitted.

- Redact credentials in long console and network source URLs before truncating their display, preventing partial credentials from surviving a cut-off URL authority.

- Avoid starting a stale memory measurement when allocation clearing finishes after switching tabs, reloading, or starting a newer diagnostic action.

- Keep CPU-profile and code-coverage Stop results and errors visible when a background recording-state refresh arrives before the action completes.

- Report offline-app diagnostic truncation accurately at the service-worker registration limit and when installability error arguments are omitted.

- Identify omitted repeated references in IndexedDB previews without incorrectly calling shared objects circular, and mark these previews as truncated.

- Limit IndexedDB Map and Set preview iteration to the displayed entries, avoiding a full temporary copy of large collections.

- Preserve prototype-named fields in IndexedDB record previews instead of silently omitting them.

- Report JSON-LD types independently for each metadata block, including types already present in other blocks or a full page summary.

- Associate Open Graph image dimensions and alt text with the correct image when pages declare multiple images with optional metadata.

- Avoid repeated full parameter rewrites when redacting duplicate secret fields in network URLs and form bodies.

- Preserve prototype-named JSON fields and headers in network diagnostics as ordinary data keys while retaining secret redaction.

- Omit deeply nested JSON network bodies when they cannot be safely redacted, preventing raw secret fields from appearing after a sanitizer failure.

- Show IndexedDB BigInt typed-array previews without dropping the enclosing record, and limit array conversion to the previewed elements.

- Preserve literal bracketed URL paths in copied cURL commands instead of rejecting them or expanding them into multiple requests.

- Prevent repeated wildcards in Network domain filters from freezing the interface or blocking network diagnostics.

- Keep Server-Timing diagnostics faithful to incomplete first parameters and preserve finite durations when rounding very large values.

- Preserve the last successful license validation when the service returns malformed or incomplete data instead of incorrectly marking the license inactive.

- Support arrow, Home, and End keys in the workspace color picker, with a single Tab stop and focus following the selected color.

- Make the search-engine radio group navigable with arrow, Home, and End keys, with one Tab stop and stable focus while saving.

- Release unused response streams when release-history requests fail, including rate limits that fall back to cached history.

## [2.8.3] - 2026-09-29

### Fixed

- Cancel pending Memory Saver sweeps when its settings change, so disabling it during a form-safety check cannot put a tab to sleep afterward.

- Clean up temporary MCP token files when startup persistence fails, preserving owner-only permissions and allowing a clean retry.

- Remove partial PDF, HAR, and video export files after a failed write, allowing retries to reuse the filename without overwriting existing files or deleting files that replaced a moved export.

- Close the hidden video export window and release its timeout and abort listener if renderer setup fails.

- Support Up and Down as well as Left and Right in the preview scale selector, moving keyboard focus and selection together without scrolling the page.

- Keep zoom controls usable after switching tabs while an earlier zoom request is pending, and prevent its late result from changing the new tab’s feedback or busy state.

- Keep superseded address-navigation errors from replacing or suppressing the latest error after an intervening navigation completes.

## [2.8.2] - 2026-09-29

### Fixed

- Preserve long download filenames when saving duplicates by making room for the numbered suffix without splitting Unicode characters or overwriting existing files.

- Keep PDF and HAR export filenames within filesystem byte limits for long non-ASCII page titles, preserving whole Unicode characters and room for duplicate-file suffixes.

- Keep an older Home copy failure from replacing shared feedback or selecting stale text after another copy action starts, and preserve selected text when status polling leaves its content unchanged.

- Correct the browser-mute documentation to explain temporary per-tab exceptions and when saved mute preferences are restored.

- Bound hostname title fallbacks so blank-title bookmarks and history entries on long hostnames survive restart.

- Allow address suggestions to retry after native popup setup fails, closing the failed popup instead of retaining an unusable cached load.

- Close workspace storage probes after setup failures and continue restoring cookies when a local-storage rollback probe cannot be created.

- Discard delayed reproduction scroll captures after navigation so input from the previous document cannot create a scroll step on the new page.

- Keep the MCP port field and confirmation aligned with newer settings events when an older port-change or reset response finishes.

- Preserve newer settings events when a delayed download-folder or download-preference response arrives, preventing stale responses from reverting other preferences.

- Update the rate limiter's transitive IP address dependency to 10.5.1, incorporating upstream IPv6 classification security fixes.

- Bound MCP JSON-RPC batches to 100 messages with the SDK 1.30.1 patch, preventing one HTTP request from dispatching an oversized batch.

- Preserve wallet request outcomes when late approval or signing attempts arrive after expiry instead of overwriting them as expired.

- Enforce managed-vault and watch-only wallet storage limits before saving, so adding wallets cannot create a file that fails to reopen.

- Reject allocation Stop results invalidated by tab changes or Clear while the final memory measurement is pending.

- Recheck tab context and profiler exclusivity after allocation sampling measurements, preventing stale or overlapping recording starts.

- Stop partially started coverage, CPU, and allocation instrumentation when setup fails, preserving rendering overlays and allowing a clean retry.

- Clear filtered-console copy feedback when the search or level filter changes, including delayed clipboard completions.

- Keep interrupted downloads cancellable and protected from history clearing until Electron reports completion, even when resuming is temporarily unavailable.

- Prevent pending console clipboard writes from restoring stale copy feedback after Clear.

- Remove stale video previews when polling observes that an agent edited or cleared the recording.

- Report workspace-opening failures from Settings through the standard error notification, and consistently wait for Settings to close before opening an editor.

- Keep one-time MCP credentials cleared when a pending create or rotate operation finishes after the credential panel closes or dismisses the secret.

- Keep completed MCP credential changes and newer profile refreshes authoritative over delayed profile-list responses, without duplicating newly created profiles already observed by a refresh.

- Verify the published Windows executable in release-triggered Scoop installation checks instead of rebuilding a different artifact.

- Prevent delayed clipboard writes from marking refreshed debug reports, quality audits, or inspector issues as copied.

## [2.8.1] - 2026-09-28

### Fixed

- Preserve successful wallet operation results when a follow-up refresh fails, so completed imports are not left awaiting confirmation with an already-consumed token.

- Preserve Settings search text and the selected section when an input method uses legacy composition key events.

- Discard delayed DOM recording export feedback after starting, stopping, or clearing its recording, using the same mutation guard as interaction recordings.

- Keep storage report copy feedback tied to the current report, discarding stale clipboard completions after refresh and disabling copy while reports reload.

- Keep notifications visible after keyboard focus enters them, including message replacements, until explicitly dismissed so their focused control does not disappear.

- Wait for committed input-method text before searching a page, avoiding repeated searches for an outdated query during composition.

- Preserve newer capture and cancel choices when an older capture-mode switch is still waiting for native picker cancellation.

- Keep pending HAR exports busy during Network refreshes, preventing duplicate save operations until the current export finishes.

- Keep the latest agent-status refresh authoritative when reopening its summary, so older responses or failures cannot suppress current connection evidence.

- Cancel pending capture-mode transitions when switching tabs or closing their controller, preventing capture from starting on an unintended page after native picker cancellation.

- Discard delayed recording export feedback after starting, stopping, or clearing the recorder, while preserving it during read-only refreshes.

- Discard pending Network details and copy feedback when the selected request is cleared or leaves the retained history.

- Wait for pending Console reads before polling again so slow responses remain visible instead of being repeatedly discarded.

- Resume live tab previews when a timed-out native capture later fails, while preventing overlapping captures.

- Keep wallet name and RPC edits open when Escape is used by an input method to cancel text composition.

- Preserve approved and in-progress human reviews at waiting-history capacity so their actions can retain outcome receipts.

- Prevent delayed release-history requests from replacing refreshed data or restoring invalidated older pages; use the latest valid cache for offline fallback.

- Preserve the highlighted address suggestion when live history updates reorder results, and clear it when its destination disappears or changes.

- Keep tab-overview preview captures paused during background navigation and hidden startup; refresh when the window becomes visible and focused again.

- Restore keyboard focus to the bookmark Rename button after saving or cancelling an edit, without interrupting focus moved elsewhere during a save.

- Recheck queued Developer Tools against completed input-lock changes and preserve shell panels when the tab is closed or locked.

### Changed

- Give independent tab controls separate buttons and consistent action labels: Pause/Resume agents, Lock/Unlock input, and Mute/Unmute.

## [2.8.0] - 2026-09-28

### Fixed

- Allow Developer Tools commands for a tab temporarily unlocked during global input lock, while respecting effective locks on protected pages.
- Keep rapid global and per-tab input-lock clicks ordered so a tab exception reflects the completed global lock.
- Preserve rapid Live/Frozen toggles by waiting for authoritative tab state between clicks; share tab-action queuing and cleanup with the separate agent control.

### Changed

- Add a separate per-tab agent pause/resume control with scoped exceptions to global pause; keep Live/Frozen page execution independent.
- Allow per-tab mute overrides while global mute is enabled; reapplying global mute resets exceptions and disabling it restores each tab’s saved mute preference.

## [2.7.4] - 2026-09-28

### Fixed

- Keep modified keyboard shortcuts and IME composition from switching Home workspace collections.
- Hide Home onboarding immediately when the first workspace is created or discovered by background refresh.
- Preserve keyboard focus on Home workspace controls and Preferences when background updates reorder cards.
- Restore Home tool-catalog order after clearing search or refreshing the catalog, preserving expanded cards and keyboard focus.
- Keep password CSV import reads bounded when files grow and reject named pipes without waiting for a writer.
- Prevent retrying a consumed browser-import preview after a failed write; use Back to choose a fresh preview.
- Enforce browser import byte limits for multibyte text and embedded NUL characters before loading cookie rows.
- Import usable Chromium cookies without requiring an OS key for partitioned, expired, or invalid encrypted cookies that are excluded from import.
- Enforce the browser import byte limit before reading malformed cookie rows with missing fields or oversized partition metadata.
- Avoid a false recovery warning when a destination cookie read fails before import writes anything.
- Skip destination storage verification when a browser import has no cookie writes, avoiding false recovery warnings.

## [2.7.3] - 2026-09-27

### Fixed

- Import browser sign-ins directly into active workspaces while keeping tabs and unsaved forms open. Workspaces with stored service workers no longer fail the archive-only import check, and a failed cookie no longer discards other successful imports.
- Keep bulk cookie imports responsive by batching workspace UI updates.
- Give the browser import site picker a larger, scrollable list and keep import controls visible on small windows and enlarged interface scales.
- Allow empty workspaces to be archived while preserving their browser data, including when page input is locked.

## [2.7.2] - 2026-09-27

### Added

- Import selected browser cookies into a specific workspace from the human-only workspace menu or Browser data controls. Linux Chrome/Chromium and Firefox profiles have a native read-consent prompt, searchable site selection, and verified writes into archived workspaces. Existing site data is preserved, agents stay paused, and browser profiles and cookie values are never exposed through the import API to MCP.
- Import encrypted Linux Chromium cookies through Secret Service with `libsecret-tools`. KWallet, macOS, and Windows browser import are not supported in this release.

### Fixed

- Continue video recording across same-origin navigation when Chromium temporarily cannot capture the loading page.
- Render Home status labels as text and escape other Home labels directly, including apostrophes in quoted attributes.

### Improved

- Style tutorial videos with readable caption/title/label presets, positioned text cards, numbered callouts, spotlights, curved arrows, and optional animation. Captions wrap at words, align consistently on the left, center or right, and support safe-margin anchors or exact normalized coordinates through both Page tools and `browser_video`.

## [2.6.0] - 2026-09-27

### Fixed

- Redact credentials and sensitive query values from download history before it reaches the UI or agent download tools.
- Keep Home workspace archive controls in sync when the global page-input lock changes.
- Let agents fork workspaces with stored service workers and duplicate cookie identities, including after a human renames the source workspace.
- Keep the human's selected tab visible when Follow agents is off, including agent tab creation, tab selection, and agent-triggered popups.
- Fix password observation for JavaScript-driven login buttons that live inside a form, so common SPA login patterns with `<button type="button">` are captured instead of relying on native form submission alone.

### Added

- Record a visible tab through Page tools or `browser_video`, pause/resume, add timed text, arrows, highlights and click markers, trim kept ranges, preview locally, and export WebM/VP9 tutorials without an external encoder. Recordings are silent, bounded and retained only while the tab remains open.

- Allow a temporary per-tab page-input unlock while the global input lock is on; the next global lock cycle restores the lock on every tab.

## [2.5.30] - 2026-09-26

### Fixed

- Discard page-metadata results after closing the panel, switching tabs, or reloading the document, including late responses in detached panels.
- Preserve Home setup input, focus, and copy feedback as the MCP listener finishes starting.
- Keep credential observation in an isolated JavaScript world so website hooks cannot intercept browser-owned account checks.
- Preserve account usernames through multi-step password capture, including two-step logins within one page.

### Changed

- Give page-metadata inspection its own runtime service and renderer feature, with a shared docked/detached panel and explicit request cleanup.
- Run Home interactions in a typed, isolated renderer with shared theme tokens, stable workspace controls during polling, and an inline first-connection journey.
- Open connection evidence from the MCP status control, with a separate Copy URL action and explicit Pause agents and page-input controls.
- Clarify that workspaces with direct agent access disabled still allow sign-in copying into a new workspace.
- Separate workspace archive/restore ownership and the Home protocol from the browser runtime and startup composition. Publish versioned public setup and tool metadata with tagged releases.

## [2.5.29] - 2026-09-25

### Fixed

- Preserve usernames through two-step logins within one page, so saved passwords for different accounts on the same website remain distinguishable. Recognize sectioned username fields and observe subsequent logins without requiring a reload.

## [2.5.28] - 2026-09-25

### Added

- Opt into MCP connections from other computers under Settings → MCP security. Remote access defaults off, applies after restart, and keeps local client setup working. Token authentication is optional and can be changed independently.

## [2.5.27] - 2026-09-25

### Fixed

- Start the MCPB adapter correctly when launched through a filesystem alias.
- Prevent concurrent update checks from scheduling duplicate restarts after a Linux package replacement.
- Keep iframe connection and certificate details out of the main document's security report.
- Keep recorded iframe and open-shadow interactions as manual steps instead of exporting selectors for their outer containers.
- Avoid overlapping native thumbnail captures when the overview opens after an earlier capture times out.

## [2.5.25] - 2026-09-24

### Fixed

- Handle deferred Home refresh failures without allowing an event-handler exception to interrupt the application.
- Keep exported reproduction targets scoped to the recorded document when pages contain shadow-DOM components.

- Preserve overlapping emulation changes and finish failed updates before applying newer settings.
- Generate complete MCPB metadata when the output directory is accessed through a filesystem alias.
- Defer automatic Home refreshes until an in-flight navigation finishes, and discard refreshes for closed or replaced pages.
- Reject queued page-lifecycle commands when their target document changes before dispatch.

## [2.5.23] - 2026-09-24

### Fixed

- Reject unsupported rendering-overlay names before applying emulation settings.
- Keep performance comparisons consistent when identical emulation settings are reapplied in a different order.

## [2.5.22] - 2026-09-24

### Fixed

- Keep reproduction selectors unique on deeply nested layouts and retain unresolvable actions as explicit manual export steps.
- Show the recovery message and retry action when the Home renderer crashes.
- Keep reported network wait durations accurate when the system clock changes.
- Keep reproduction step durations and typing groups stable when the system clock changes.

## [2.5.21] - 2026-09-24

### Fixed

- Wait for an already running scroll capture before stopping a reproduction recording, preserving its final scroll step.
- Keep DOM recording state current when delayed responses arrive after navigation, tab closure, clear, stop, or restart.
- Preserve newer DOM mutation counts when an older refresh response arrives late.

## [2.5.20] - 2026-09-24

### Fixed

- Keep delayed recorder stops tied to their original recording, and preserve the final scroll when Stop is requested concurrently.
- Preserve pending reproduction and DOM recorder actions, their busy state, and their errors during automatic refreshes.
- Keep the user's newer keyboard focus choice when delayed dialog-close cleanup finishes.
- Report download destination setup failures cleanly and release reserved filenames for later downloads.
- Reject malformed diagnostic actions and modes before they can change recording state.

## [2.5.19] - 2026-09-24

### Added

- Pause and resume downloads in the current session from the Downloads panel or workspace-scoped MCP controls.

### Fixed

- Preserve the `__proto__` mock response header when adding request conditions through the UI or MCP.

## [2.5.18] - 2026-09-24

### Fixed

- Reject delayed reproduction recording starts after a newer clear, stop, restart, navigation, or tab closure.
- Release native download listeners when their controller closes or a transfer finishes.
- Reject new website and agent wallet requests once application shutdown begins.
- Cancel waiting wallet approvals during shutdown and reject transaction preparation that finishes after shutdown.

## [2.5.17] - 2026-09-24

### Fixed

- Keep resumable interrupted downloads cancellable and retain them when clearing finished downloads.
- Remove embedded HTTP credentials from history and bookmark titles even when the title's URL exceeds the storage length limits.
- Do not count an iframe's in-page navigation as another visit to its parent website.
- Expire browsing-history visits during long-running sessions and reset repeat-visit counts after the 90-day retention window.

## [2.5.16] - 2026-09-24

### Fixed

- Show the exact fork action on metadata-only workspace entries so agents can copy workspaces with direct access disabled.
- Discard cached tab overview previews as soon as a tab goes to sleep.
- Hide the release history Load more action at the supported page limit instead of leading to an invalid page.
- Close stale site controls and page panels when same-document navigation keeps the website address unchanged.

## [2.5.15] - 2026-09-24

### Added

- Show archived workspaces as metadata-only fork sources in the agent's saved workspace list, even when direct agent access is disabled.

### Fixed

- Ignore delayed native address suggestions after another browser control closes the popup.

## [2.5.14] - 2026-09-24

### Fixed

- Keep browsing-history visit counts within JavaScript's safe integer range when restoring older data and recording another visit.
- Search invalid scheme-less IP addresses and ports instead of navigating to malformed URLs.

## [2.5.13] - 2026-09-23

### Fixed

- Remove partial HTTP credentials from older bookmark fallback titles even when their saved address was already sanitized.
- Restore the newest bookmarked page when saved duplicates or an oversized bookmark file are out of order.
- Keep bookmarks to different page sections visible as distinct address suggestions, including beside a visit to the same page.

## [2.5.12] - 2026-09-23

### Added

- Show workspaces with direct agent access disabled as metadata-only fork sources in the normal agent workspace list.

### Fixed

- Preserve visit totals when older browsing-history records resolve to the same page during restoration.
- Stop reading oversized live release history responses at the size limit and cancel responses that advertise an excessive `Content-Length`.
- Keep script and style text out of generated release notes when a longer closing tag name appears, and preserve safe text after Unicode characters.
- Keep a reopened address suggestion popup visible when a delayed dismissal from an earlier native popup arrives.
- Ignore delayed clicks from an earlier suggestion popup after the same visited page or bookmark appears again.

## [2.5.11] - 2026-09-23

### Fixed

- Reject bookmark addresses whose encoded URL exceeds the storage limit instead of saving a bookmark that disappears after restart, while allowing long discarded HTTP credentials when the safe address fits.
- Ignore delayed address suggestion selections after cancelling, dismissing, or reopening the suggestion popup.

## [2.5.10] - 2026-09-23

### Added

- Let agents provide a short system notification message when requesting human attention, and mark the requested tab with a visible, accessible attention badge until the request ends.

### Fixed

- Repair older browsing-history titles truncated inside HTTP credentials after their saved URL was sanitized, keeping those credentials out of address suggestions.
- Keep visits with long discarded HTTP credentials in browsing history when the sanitized address fits its storage limit.
- Repair older browsing-history titles that still contain a URL fragment even when the saved address is already clean, so private fragments do not reappear in address suggestions.

## [2.5.9] - 2026-09-23

### Fixed

- Keep matching visited pages ahead of bookmarks in address suggestions even when a bookmark hostname matches the typed text more closely.
- Record visited pages with long discarded URL fragments in browsing history, while keeping the stored URL within its length limit after encoding. Remove fragments from URL fallback titles, including those saved by older versions.

## [2.5.8] - 2026-09-23

### Fixed

- Restore saved bookmarks in actual time order when their timestamps use different timezone offsets, keeping address suggestions correctly ordered after restart.
- Remove embedded HTTP credentials from tab titles truncated from URL fallbacks when saving or restoring active and archived tabs.

## [2.5.7] - 2026-09-23

### Changed

- Show matching previously visited pages before saved bookmarks in address-bar suggestions while typing, with the existing history and bookmark filters still available.

### Fixed

- Restore browsing-history visits in their actual time order when saved timestamps use different timezone offsets, so address suggestions stay recent-first.
- Recognize Hronaut Home by its actual internal host across browser and shell controls so lookalike addresses cannot be routed to or hidden as Home.
- Use explicit page bounds for full-page screenshots so a minimized capture cannot silently return only the viewport.

## [2.5.6] - 2026-09-22

### Fixed

- Keep bookmark and history titles from splitting a Unicode character at their length limit, and repair titles previously stored with an incomplete trailing character.
- Restore address suggestions on fresh input after their renderer exits, including when the popup was hidden, without restarting the browser or losing the typed address.
- Apply the selected interface size when address suggestions first open, keeping their text and controls consistent with the address bar.

### Changed

- Include Electron page snapshots in failed integration-test traces, initialize capture after the shell is ready, retain evidence across manual app restarts, and bound trace export so diagnostics cannot prevent application cleanup.
- Run updater compatibility checks in one isolated helper process to reduce test startup overhead without relaxing assertions or time limits.

## [2.5.5] - 2026-09-22

### Changed

- Make the vertical tab rail wait for deliberate hovering before opening, allow a short grace period before closing, and reveal immediately for keyboard focus. Keep it steady during clicks and tab drags.
- Keep Home, the labeled pin control, workspace headings, and tabs at consistent vertical positions when the rail expands or collapses, with a denser header in short windows.

### Fixed

- Prevent a direct click on a collapsed tab from selecting a different tab as the rail opens.
- Keep the rail open while either the pointer or keyboard focus is still using it.
- Preserve a deliberately scrolled tab list when the rail changes width, while still revealing newly selected or keyboard-focused tabs.
- Reserve a complete neighboring tab row when scrolling a focused vertical tab into view, preserving three readable rows in small windows at enlarged interface scales.

## [2.5.4] - 2026-09-22

### Changed

- Split the broad MCP capability test into 13 independently initialized cases, preserving its assertions while improving failure isolation and parallel test scheduling.
- Separate coverage, CPU profiling, and memory diagnostics from the browser manager while preserving debugger ownership, recording limits, and navigation checks.

### Fixed

- Preserve typed address-bar drafts when focus moves to the page or other controls, and prevent an earlier navigation completion from erasing a newer draft. Escape still restores the current address.
- Show local address suggestions without waiting for animation frames in the hidden native popup, preventing matching history or bookmarks from remaining invisible when frame delivery is suspended.
- Prioritize matching website hostnames in local address suggestions so a visited site such as Google cannot be crowded out by bookmarks or other pages mentioning its name.
- Clear Find in Page matches when the active tab navigates or reloads, discard delayed results from the previous page, and retain the query for a fresh search when reopened.
- Release Find in Page listeners and its timeout immediately when Electron rejects starting a native search.
- Show EVM and TRON token `transferFrom` source accounts in approval details, and require manual review when the source differs from the selected signer.
- Treat only exact, canonically encoded TRC20 transfers, approvals, and delegated transfers as understood operations.
- Prevent delayed Repro timeline keyboard focus from overriding a newer pointer-selected step.
- Prevent delayed Site Controls, Command Palette, and bookmark-rename completions from reopening obsolete UI or stealing focus from newer actions.
- Separate Solana legacy-provider routing from Wallet Standard payloads so website-supplied fields cannot change standard response shapes.
- Preflight every Solana batch transaction and message signer before creating approvals, preventing later invalid inputs from following earlier signing side effects.
- Route full-page captures through a temporary rendering host whenever the main window is minimized, even if the platform still reports it as visible.
- Require Solana Wallet Standard sign-and-send requests to declare the active wallet chain before transaction normalization or approval.
- Preserve wallet policy usage counters when encrypted policy removal cannot be saved, keep policy attachment changes transactional, and reject moving an existing policy identity between wallets.
- Bound wallet policy amounts and accumulated spend before arbitrary-size decimal arithmetic can stall the main process.
- Show Hronaut after a minimized sign-in launch when the system tray cannot be created, avoiding an inaccessible hidden process.
- Stop reporting a drifted Linux autostart entry as enabled when its `TryExec` points at a different application.
- Preserve empty binary fields while serializing wallet requests instead of rejecting their canonical empty base64 representation.
- Open scheme-less loopback development URLs containing a query or fragment over HTTP instead of treating them as a custom scheme or web search.
- Preserve explicit custom-protocol addresses whose payload contains a dotted name instead of rewriting them as HTTPS URLs.

## [2.5.3] - 2026-09-22

### Fixed

- Keep bounded website tab titles well-formed when the length limit lands inside a Unicode surrogate pair.
- Emit the legacy Solana `accountChanged` event with current PublicKey-compatible state so direct provider integrations cannot retain a stale account after connection or permission loss.
- Guarantee caller-initiated Solana disconnects emit `accountChanged(null)` even when their response arrives before the provider lifecycle events, without duplicating the notification when those events follow.
- Return usable copied bytes for serialized legacy Solana transaction inputs and reject malformed batch-signing responses instead of exposing invalid or proxy-wrapped typed arrays.
- Match EIP-1193 event delivery semantics for callback receivers and validation, including when wallet listeners add, remove, or register the same callback more than once during provider events.
- Keep Solana and TRON dapps bound to their previously authorized account and network even when another attached wallet sorts ahead of it, and expose only TRON's active account when other wallets are also permitted.
- Provide both Base58 and standard `41…` hex forms for the connected TRON account through the injected `tronWeb.defaultAddress` compatibility surface.
- Add configured custom Solana networks to the Wallet Standard chain metadata before exposing their accounts, preserving the required account-to-wallet chain relationship for adapters.
- Reconcile active website wallet sessions when their account permission expires, so stale EVM accounts are removed and Solana/TRON providers disconnect without waiting for another wallet mutation.
- Saturate browser-reported storage byte counts before aggregation so malformed or extreme quota data cannot leak `Infinity` or unsafe integers into Site Storage reports.
- Omit impossible completion-derived network phases and saturate extreme timing and response-byte values so out-of-order or malformed Chromium events cannot appear as valid zero-duration evidence, render as zero bytes, or expose non-finite diagnostics.
- Keep macOS startup visible when the native login-item service cannot report whether Hronaut was opened at sign-in, instead of aborting application startup.
- Reset launch-at-sign-in and minimized-launch preferences with the rest of Appearance, including removal and transactional rollback of an active packaged startup registration.
- Make Solana provider disconnects revoke the actually permitted account before session tracking and remain idempotent after every Solana wallet is removed.

## [2.5.2] - 2026-09-21

### Fixed

- Prevent delayed semantic snapshot and memory measurements from restoring or advancing obsolete baselines, and reject memory results captured across navigation.
- Keep delayed accessibility and performance baseline measurements from recreating or overwriting state after a newer clear or replacement request, and reject performance results captured across navigation.
- Keep delayed Site Storage baseline and comparison snapshots from overwriting a newer clear or request.
- Keep a delayed visual-comparison capture from recreating or overwriting state after a newer clear, baseline, or comparison request.
- Prevent delayed Repro recorder page measurements from leaking across a clear, stop, restart, or later page navigation into the wrong timeline context.
- Stop reporting malformed Linux autostart files as enabled when they omit the required application type or name.
- Advertise the injected wallet icon as a base64 image data URI so strict Solana Wallet Standard clients accept Hronaut discovery metadata.
- Treat `about:blank`, `view-source:`, and `blob:` schemes case-insensitively when enforcing restricted workspace navigation policies.

## [2.5.1] - 2026-09-21

### Changed

- Run renderer unit tests in a memory-bounded VM worker pool, preserving per-file isolation while substantially reducing repeated jsdom startup time.

### Fixed

- Avoid recording unchanged or cross-document scroll positions after reproduction-timeline clicks, removing timing-dependent phantom steps.
- Align the injected Tron provider with TIP-1193 by using official hexadecimal chain IDs, typed provider errors and disconnect payloads, ordered account state updates, and connect events.
- Disconnect active Solana and Tron provider sessions immediately when their account permission or backing wallet is removed, preventing dApps from retaining stale connected state.
- Reject an explicitly empty `HRONAUT_MCP_TOKEN` in both the desktop runtime and packaged MCPB adapter instead of silently generating a different profile token or starting an unauthenticated adapter.
- Notify Solana Wallet Standard apps when an account's chain, signing features, public key, or display metadata changes without an address change, and return a numeric EIP-1193 error for malformed request arguments.
- Explicitly terminate packaged MCP smoke-test sessions before closing their local clients so workspace write leases are released immediately during Scoop reinstall verification.
- Terminate MCPB adapter and native-dialog QA sessions before closing their HTTP transports so host disconnects release workspace write leases immediately.
- Treat Linux autostart entries with duplicate keys or repeated Desktop Entry groups as invalid instead of reporting an ambiguous launch-at-sign-in registration as enabled.
- Restore the previous runtime setting after a partially failed apply and retain both persistence and rollback failures when a transactional setting change cannot recover cleanly.

## [2.5.0] - 2026-09-21

### Added

- Add reusable browser-task definitions with redacted runtime inputs, pre-execution previews, explicit capabilities and human gates, read-only-only retry limits, exact tab/origin/control-generation bindings, typed drift outcomes, and privacy-safe task receipts.
- Add process-local, transport-bound workspace write leases with privacy-safe ownership inspection, explicit handoff, deterministic `BUSY`/`LEASE_LOST` outcomes, pause and disconnect revocation, and two-client regression coverage.
- Include privacy-safe write-lease mode, holder state, expiry, and current-owner generation in version 4 action audit receipts so handoffs and reconnects are reviewable without exposing foreign generations or MCP transport identities.
- Add a native MCP-to-WebMCP consumer bridge for QA and Complete profiles, with top-level-only discovery, bounded untrusted metadata and results, origin/navigation/runtime-bound descriptor digests, stale-tool rejection, typed unknown outcomes, and fresh page evidence after calls.
- Add an explicit external-wallet and mobile dApp QA boundary matrix with a safe local-provider handoff recipe, stage-based evidence, and negative controls that avoid credentials, funded accounts, production dApps, and compatibility overclaims.
- Add a deterministic watch-only public-address QA recipe that verifies scoped balance observation and below-UI signing rejection without importing recovery material, using real funds, or implying WalletConnect support.

### Fixed

- Bound WebMCP tool enumeration by the same operation deadline as execution and report synchronous page-callback failures as possibly effectful dispatches instead of claiming that nothing ran.
- Preserve authored reference files when rebuilding the documentation website while still removing stale generated HTML and asset bundles.
- Return the EIP-1193 disconnected error when no EVM wallet is available, keep Solana Wallet Standard account data immutable to untrusted pages, and avoid advertising signing features on watch-only Solana accounts.

## [2.4.31] - 2026-09-20

### Added

- Add privacy-bounded public-outcome receipts that compare an exact writer-context target with a distinct clean read-only observer workspace and distinguish independently visible, absent, unknown, and stale or contradictory results without enabling blind retry.

### Fixed

- Advertise Solana Wallet Standard transaction-version support so standard adapters can initialize reliably, reject non-canonical EVM chain-switch requests, and return interoperable provider errors for unsupported methods and unconfigured chains.

## [2.4.30] - 2026-09-20

### Added

- Add explicit per-tab page freeze/resume controls for deterministic QA, with observable unknown outcomes, preserved animation rates, a trusted-shell indicator, a narrowly scoped MCP tool, and a measured Electron 44 / Chromium 152 support contract.

### Fixed

- Complete EIP-1193 connect/disconnect notifications, reconcile account approval across every live same-origin provider session, and keep Solana Wallet Standard account-change events synchronized with fully resolved account state.
- Generate valid freedesktop autostart entries for unusual Linux executable paths and recognize valid registrations that use whitespace around desktop-entry separators.

## [2.4.29] - 2026-09-20

### Added

- Add cross-platform options to launch Hronaut at sign-in and keep automatic launches minimized in the system tray.
- Publish the verified official MCP Registry identity in the canonical public facts and explain that its MCPB adapter still requires a locally running Hronaut desktop app.

### Fixed

- Avoid treating a commented or unrelated Linux desktop-entry command as an active Hronaut sign-in registration.
- Derive the MCP Registry public-readback URL from the verified release metadata so identity drift cannot break an otherwise valid publication.
- Bound wallet-agent session expiry by monotonic elapsed time so an operating-system clock correction cannot extend authorization beyond its intended lifetime.

## [2.4.28] - 2026-09-20

### Added

- Publish verified MCPB release metadata to the official MCP Registry only after the GitHub release, checksums, provenance, and public website readback succeed.
- Document client network topology and loopback reachability across native, WSL, container, VM, Remote SSH, and cloud runtimes, with copy-safe failure reasons and a same-host health-to-browser preflight.

### Fixed

- Preserve task-run history and heartbeat deadlines across system-clock corrections without weakening monotonic expiry checks.
- Keep human-approval receipt timelines ordered across system-clock corrections and reject an invalid clock before changing a live review.
- Hold the Electron 44.4.x line after both released patches shifted trusted controls during compact Home navigation.

## [2.4.27] - 2026-09-19

### Fixed

- Let the release publisher find authenticated draft releases during asset reconciliation instead of stopping on GitHub's public-only tag lookup.
- Hold Electron 44.4.1 after Docker QA exposed a renderer crash and compact-navigation layout regression.
- Keep Dependabot's Playwright queue limit on its multi-ecosystem group so GitHub accepts the configuration.
- Keep Settings navigation icons out of Vue's deep reactivity path, removing avoidable render overhead and repeated development warnings.

## [2.4.26] - 2026-09-19

### Fixed

- Recover release publication safely from partial or ambiguous GitHub asset uploads by preserving verified files, bounding transient retries, and reconciling every checksum before making the draft public.
- Route MCPB users to its specific setup guide and let protected profiles pass the owner-only token file to the local adapter without exposing the raw token in Home or bundle configuration.

## [2.4.25] - 2026-09-17

### Fixed

- Preserve readable regular-file permissions when standard Linux ZIP tools extract the MCPB adapter.

## [2.4.24] - 2026-09-17

### Changed

- Correlate local wallet QA attempts across provider selection, JavaScript invocation, rejection, and independent receipt reads while keeping accounts, hashes, signing payloads, raw receipts, provider messages, and RPC URLs out of the fixture log.

## [2.4.23] - 2026-09-17

### Added

- Add copy-safe MCP readiness diagnostics to Home and the authenticated health response, separating listener health, client initialization, advertised tools, active-client visibility, and benign read-only probe evidence.

### Changed

- Make active agent work easier to notice with a faster, brighter, thicker pulse around the whole tab in horizontal, vertical, pinned, and collapsed layouts.

## [2.4.22] - 2026-09-17

### Added

- Add clean, origin-scoped `public-observer` workspaces that block page mutation tools for independent logged-out checks.
- Add an opt-in observation-quality assessment to `browser_snapshot` that stops on empty shells, login walls, human-verification challenges, soft 404s, wrong origins, missing task evidence, and structurally noisy pages before agents reason from misleading content.

### Changed

- Publish a reproducible local EVM wallet QA quickstart and clarify that the local-wallet preview has been available since Hronaut 2.4.21.
- Make agent activity easier to spot with a softly blinking outline that follows the tab shape, including pinned tabs and the collapsed sidebar, without taking space from the title. Keep the signal steady with reduced motion and describe it to screen readers.

### Fixed

- Avoid treating a meaningful article as an automated challenge solely because its title contains challenge-like wording.
- Repair clock-skewed saved-credential timestamps and keep a future-dated stale duplicate from replacing the current password.

## [2.4.21] - 2026-09-16

### Changed

- Generate bounded release-history notes in linear time so validation and release preparation stay responsive with large multibyte changelogs.
- Split hosted Electron integration coverage across five isolated runners to shorten pull-request and release feedback while retaining the complete suite.

### Fixed

- Repair malformed, future, and inverted workspace timestamps so damaged profiles or clock changes cannot keep stale workspaces incorrectly ordered on Home.
- Repair future and inverted bookmark timestamps so clock skew cannot keep stale pages permanently ahead of genuine address-bar suggestions.
- Persist repaired active and archived tab titles so oversized or control-character page metadata cannot remain in the local profile after recovery.
- Persist sanitized workspace origin metadata and malformed workspace description repairs so private URL details and invalid context cannot remain in the local profile after recovery.
- Keep Memory Saver tabs recoverable when a failed sleep transition cannot restore the page or a wake aborts before replacement navigation, instead of leaving an internal sleeping page marked awake.
- Move native focus into trusted browser chrome when Ctrl/Cmd+L is pressed from a website so typing reaches the address bar.
- Clear failed renderer-recovery markers and restore the visible page problem when Electron cannot start an unresponsive-page reload.
- Verify workspace cookie rollback and restore overwritten destination cookies even when Electron silently ignores an expiration write.
- Retry Linux page-visibility recovery when a renderer probe stalls instead of leaving that page permanently excluded from repair checks.
- Ignore native view teardown races during Linux page-visibility recovery so a destroyed view cannot stop later repair checks.
- Remove malformed HTML delimiters from published release-history notes so nested markup cannot survive the plain-text boundary.
- Fail URL waits promptly when the website renderer becomes unavailable.
- Keep partitioned cookies isolated during workspace data copies instead of widening them into unpartitioned destination cookies.
- Warn when a workspace data transfer omits partitioned cookies that Electron cannot recreate safely instead of reporting a complete transfer.

## [2.4.20] - 2026-09-16

### Fixed

- Preserve cookie and local storage changes made by destination pages while a failed workspace data copy rolls back.
- Keep page readiness waits pending when an embedded frame fails while the main document is still loading.
- Fail page readiness waits promptly when the website renderer becomes unavailable.
- Clear a previous page's favicon when a tab navigates to another page on the same website without a valid icon.
- Clear a previous page's favicon when navigation to a different main document fails.

## [2.4.19] - 2026-09-16

### Changed

- Split hosted Electron integration coverage across four isolated runners to shorten pull-request and release feedback as the suite grows.
- Show the bound browser-session generation during consequential action review and require a separate trusted confirmation that the signed-in account and visible target were verified before approving tab-bound browser actions.

### Fixed

- Repair future-dated browsing-history visits caused by clock skew so they cannot remain ahead of genuine recent visits indefinitely.

## [2.4.18] - 2026-09-16

### Fixed

- Invalidate pending browser approvals when a saved-password fill changes the username or account state but the page disables or replaces the password field before the fill can finish.

## [2.4.17] - 2026-09-16

### Fixed

- Re-read consequential-action review authority immediately before and after durable dispatch admission, closing a race where a login-session change during asynchronous validation could leave a stale approval usable.

## [2.4.16] - 2026-09-16

### Fixed

- Invalidate pending consequential browser-action reviews when an isolated workspace's cookies change, preventing an approval from surviving a silent login-session rotation or revocation.

## [2.4.15] - 2026-09-15

### Fixed

- Invalidate pending consequential browser-action reviews after a person fills a saved password, so a review cannot survive an account or login-authority change.

## [2.4.14] - 2026-09-15

### Fixed

- Preserve structured stale-observation details when a tab closes during MCP wait dispatch, including the narrow gap before the wait handler starts.

## [2.4.13] - 2026-09-15

### Fixed

- Keep Home dashboard refresh scheduling deterministic across window teardown, preventing delayed polling work from outliving its page lifecycle.

## [2.4.12] - 2026-09-15

### Fixed

- Let saved-password filling follow a newly selected or reloaded page immediately without waiting for a stale fill request, while suppressing feedback from the superseded page.

## [2.4.11] - 2026-09-15

### Fixed

- Apply a server-wide MCP tool-set change before its persisted setting becomes visible, preventing a newly connecting client from briefly receiving the previous catalog.
- Expire unattempted consequential-action reviews when their MCP session reconnects, while blocking new mutations behind an unresolved attempted review.

## [2.4.10] - 2026-09-15

### Added

- Add one versioned support, recovery, and exit guide covering supported setups, workspace backup and reset boundaries, client reconnection checks, local data recovery, and product scope.
- Compare accessibility audits against a volatile per-tab baseline, with explicit new, remaining, and resolved rule/target findings in Page tools and MCP responses.
- Review recorded reproduction steps through a keyboard-navigable timeline with a focused action, target, page, and relative-time detail view.

### Fixed

- Persist a human-decision expiry before returning it when the deadline passes during a status read, preventing restart from briefly restoring an already expired decision.
- Invalidate existing full-access MCP sessions and pending browser dispatches when the authentication mode or token changes, so approvals cannot survive credential rotation.
- Keep workspace descriptions available from workspace-header hover text without permanently taking space in the tab navigation.
- Reject accessibility and quality-audit results when their tab navigates before collection finishes, preventing stale findings from being reported for a newer page.

## [2.4.9] - 2026-09-15

### Fixed

- Align workspace name and description fields with the app's form design, keep description help below the input, and improve editor spacing and scrolling in narrow windows and at larger interface sizes.
- Show workspace descriptions beneath their names in the left navigation panel, with compact two-line previews and the full description on hover.
- Keep address-history suggestions aligned with final client-rendered page titles without counting title changes as extra visits.
- Resume live tab previews after a timed-out native capture eventually settles, without allowing unresolved captures to accumulate.
- Make workspace colors easier to distinguish in dark themes with persistent color markers, stronger container tinting and borders, and larger indicators.

## [2.4.8] - 2026-09-14

### Fixed

- Keep tab close controls available while website input is locked, including for unavailable pages being reloaded by an agent.

## [2.4.7] - 2026-09-14

### Fixed

- Load advertised favicon candidates concurrently so a stalled icon URL cannot leave a valid website icon waiting behind repeated network timeouts.

### Added

- Add provider-neutral browser reconciliation that classifies authoritative visible records before writes, binds stable item/target/source fingerprints, blocks changed or ambiguous preconditions, skips already-satisfied clicks, and preserves independent post-write verification.
- Add bounded approval groups for two to four exact, ordered browser clicks, with per-step postconditions, fresh continuation revisions, drift invalidation, and explicit review of the whole sequence.
- Add durable workspace descriptions so people and agents can record and recover each workspace's purpose, current work, and stored browser context.
- Add a runnable Docker reference for externally scheduled browser tasks, including explicit ownership, stable trigger/session identities, cancellation before dispatch, and reconciliation-safe retry rules.

## [2.4.6] - 2026-09-14

### Fixed

- Align MCPB release metadata with Hronaut's current Subscription and Trial License instead of the superseded PolyForm identifier.

### Documentation

- Add reviewed local-only directory metadata, a schema-valid Glama maintainer file, and an owner workflow for correcting misleading hosted-deployment instructions.

## [2.4.5] - 2026-09-14

### Added

- Add bounded semantic snapshot baselines and deltas for repeated agent inspection, with explicit unchanged results, complete change counts, output truncation, and stable invalidation reasons across navigation, tab, format, and workspace-control drift.
- Add an opt-in Docker browser-evaluation runner with pinned local failure scenarios and a deterministic privacy-safe evidence report.

### Changed

- Speed up repeated focused Docker integration tests by reusing content-verified Electron build output when its inputs are unchanged.
- Fan release Electron integration tests across three isolated hosted runners, preserving full coverage while reducing the release gate from one sequential suite to three concurrent partitions.

### Fixed

- Run cross-platform package candidates for actual `release/` pull requests without triggering them for unrelated branch names that happen to contain `release-`.

## [2.4.4] - 2026-09-14

### Added

- Publish a version-matched, informational operator manifest with each release so agent clients can discover supported tool sets, local prerequisites, authority boundaries, result states, and independent read-back requirements.

### Changed

- Run four local Docker integration shards by default to reduce CPU contention and avoid slower, flaky renderer startup on six-CPU Docker hosts.

### Fixed

- Verify network timing sort order without assuming a fixed-delay request must remain the slowest under heavy host load.

## [2.4.3] - 2026-09-14

### Added

- Add privacy-safe review metrics to bounded task runs, including interruptions, approvals, rejections, decision time, system-caught errors, completed tasks, and ambiguous outcomes.

### Fixed

- Move native focus from the website to the Find field when `Ctrl/Cmd+F` opens Find in page, so immediate typing enters the query.

## [2.4.1] - 2026-09-13

### Changed

- Show the bound authority generation in consequential action reviews so people can distinguish approvals created under different MCP sessions.
- Place access, workspace assignment, and automation controls in each wallet's details instead of a separate wallet settings tab.
- Keep the Wallets heading visible together with its sticky tab bar while scrolling long wallet settings.

### Fixed

- Persist website favicons even when their fetch finishes after the navigation state save, so delayed icons survive crashes and forced restarts.
- Reject a saved-password fill when that credential is updated, removed, or cleared while its secret is being decrypted.

## [2.4.0] - 2026-09-13

### Added

- Add a trusted Home action to clear an open workspace, including its tabs and isolated website data, even when website input is locked.
- Add a compact Match case option to Find in page and keep Ctrl/Cmd+F focused on the selected search text.
- Add reviewable consequential browser handoffs with privacy-safe exact-action hashes, visible workspace and capability context, cheap reject and cancel controls, single-use approval bindings, drift and reconnect invalidation, and durable attempted, verified, and unknown receipts.
- Let capability profiles restrict exact tool argument paths for tabs, wallets, recipients, targets, and payloads while persisting only canonical value hashes; delegated children can only narrow inherited constraints.

### Changed

- Organize Web3 wallet settings into Your wallets, Add wallet, Access & automation, and Activity tabs, with a selectable wallet list, focused onboarding, and explicit empty states in all seven interface languages.

### Fixed

- Restore authenticated website favicons with workspace cookies, retain them across reloads and app restarts, and recover history suggestions after their native popup is recreated.
- Coalesce repeated website wallet-connection calls into one approval so checkout flows do not fail while the first request is still active.

## [2.3.1] - 2026-09-13

### Fixed

- Show history and bookmark address suggestions reliably when typing while the suggestion popup starts.
- Display website SVG and ICO favicons across platforms, and keep tab icons when embedded frames load or navigate.
- Keep Home content width and alignment stable when switching between tabs with and without a vertical scrollbar.

## [2.3.0] - 2026-09-13

### Changed

- Home is now the workspace hub, with searchable Open and Archived views, creation, settings, templates, archive undo, and restoration. Removed the separate Workspaces button from navigation; Home returns directly to workspace management.
- Added options to hide individual workspaces from the left sidebar and protect them from permanent deletion by people or agents. Hidden workspaces remain accessible from Home; archiving, restoration, and restart retain both choices.
- Browser mute can be enabled before any website tabs exist. It persists across restart, applies to future tabs, and preserves individual tab mute preferences when switched off.
- Kept agent connection setup, activity, and the tool catalog accessible from Home, with workspace controls translated into all seven supported languages.

## [2.2.0] - 2026-09-13

### Added

- Open the new Workspaces library directly from the browser sidebar or top bar. Search workspace names and page titles, see the current workspace and access settings, and switch between Open and Archived collections.
- Open, manage, archive, restore, and delete workspaces with visible controls. Undo a workspace archive immediately; archived tabs and sign-ins stay available for later.

### Changed

- Simplify workspace creation with compact color choices and side-by-side choices for a fresh profile or copied sign-ins. Keep website restrictions, data transfers, and continuity reviews in clearly labeled expandable sections.
- Keep library search and creation controls visible while scrolling. Adapt the workspace library and editor to small windows, light and dark themes, and all seven interface languages.

## [2.1.3] - 2026-09-13

### Fixed

- Align the workspace-header divider with the navigation and Home header dividers. Keep the same border placement, thickness, and color at every interface scale.

## [2.1.2] - 2026-09-12

### Fixed

- Restore consistent buttons in What's new, Help, workspace editing, and wallet approval. Give release notes clearer headings, full-sized retry and pagination actions, readable download tables, and accessible warning colors.
- Keep docked tool headers, close buttons, and footer actions reachable in narrow panels. Reflow Network filters, Site Storage categories and editors, and tool summary cards to fit the available space.
- Improve dark-mode contrast for active page actions, storage actions, update and download indicators, and browser-tool warning and error feedback.

## [2.1.1] - 2026-09-12

### Changed

- Keep Commands, Tabs, Downloads, History, input blocking, mute all tabs, and agent following in one row of named utility icons. Place Settings directly after MCP status and retain access to every utility in narrow and short workspace rails. Give utilities their own row in smaller top-tab windows so workspace tabs remain usable.
- Use consistent button sizes, borders, icons, keyboard focus, and primary or destructive states throughout Settings, including workspace data, MCP credentials, downloads, wallets, and updates.

### Fixed

- Open the workspace editor reliably when Create workspace is selected in Settings.

## [2.1.0] - 2026-09-12

### Added

- Mute or unmute the current page directly beside the tab input lock in the navigation bar, including silent tabs. The control follows the active tab and reflects mute changes from other controls.

### Changed

- Redesign the desktop window around persistent workspaces: new profiles start with the resizable left tab rail, labeled everyday actions, and explicit new-tab actions within workspaces. Saved tab-layout choices remain available and unchanged.
- Refresh light and dark surfaces across the shell, native title bar, tabs, address bar, dialogs, and developer tools with calmer colors, clearer selection, and lighter overlays.
- Make Settings easier to navigate with a compact section list and localized search. Select a result with Enter, clear a search with Escape, and find sections by their descriptions.
- Rebuild Home into dedicated Connect an agent, Overview, and Tool library views, with a remembered selection and keyboard navigation. Keep setup and verification together; give live clients, session metrics, and recent activity their own overview; provide a searchable tool catalog with expandable descriptions.

## [2.0.0] - 2026-09-12

### Breaking changes

- Remove legacy persisted-data support: discard old base-profile browser data, active and archived workspaces without isolated storage, and tab snapshots older than version 3. Current isolated workspaces retain their identities and storage.
- Delete version-0 and version-1 wallet vaults, their pending requests, and obsolete plaintext authority files without migration. Version-2 encrypted wallets remain supported.
- Remove `fork-default`, `import-default`, `save-default`, Default-profile workspace fields, and old transfer payloads. Use `fork-workspace` with an explicit source, and human workspace-to-workspace Copy or Move controls.
- Replace legacy data management with global history clearing and workspace-scoped site storage. Ignore obsolete update settings and use Browser Essentials when no tool set is saved.

### Added

- Explain capability rejections with a bounded, privacy-safe precedence trace and stable first-denying-rule reason, keep permission separate from dispatch and postcondition state, and require every non-read MCP tool to declare its operation class explicitly.

- Distinguish successful, failed, cancelled, blocked, interrupted, verifier-rejected, timed-out, and unknown agent outcomes in the activity dashboard and task-run summaries, with privacy-safe reason provenance, dispatch state, and conservative effect certainty.

## [1.28.0] - 2026-09-12

### Added

- Allow trusted Settings to derive a narrower MCP capability credential from an active parent, with persistent parent/revision lineage, shared use limits, and immediate descendant invalidation when ancestor authority changes.
- Record bounded root-to-leaf capability profile lineage in action audit decisions without retaining bearer credentials, credential identifiers, private scope values, or tool arguments.

### Fixed

- Publish the trial and subscription distinction consistently in landing-page metadata, visible pricing FAQ content, and machine-readable product data so directories cannot infer an ongoing free plan.
- Preserve parent authorization when a derived MCP capability is edited so an update cannot silently turn it into an independent root credential.

## [1.27.0] - 2026-09-11

### Added

- Add named MCP capability profiles with one-time credential display, digest-only storage, tool and action restrictions, workspace and origin scopes, expiry and use limits, immediate revocation, and trusted Settings controls.

### Changed

- Clarify Hronaut's boundary as a local, visible MCP execution layer alongside agent frameworks in the landing page and quick start, with current trial and subscription terms.
- Add an explicit native mode for agent element clicks so custom controls can receive trusted pointer and mouse events while the virtual agent pointer remains visible.

### Fixed

- Correct the Hronaut initial in the static landing-page header mark and keep anchored section headings below its sticky navigation.
- Ignore Electron child views whose native `webContents` getter is invalidated during teardown so the Linux page-presentation recovery timer cannot raise an uncaught main-process exception.

## [1.26.1] - 2026-09-11

### Added

- Show a temporary virtual pointer for agent clicks, hovers, and drags so people can follow MCP-controlled interactions without moving the operating-system cursor.

### Fixed

- Return a stable stale-observation result when a tab closes during an MCP wait, including the brief interval before Chromium finishes removing the tab from workspace state.

## [1.26.0] - 2026-09-11

### Changed

- Replace the broad Privacy & data Settings panel with workspace-first management that lists active and archived profiles, opens per-workspace controls, and exposes the existing selective copy or archive-only move workflow; application-wide history and legacy Default-profile cleanup remain in a clearly scoped secondary section.

### Added

- Add a registry-ready MCPB adapter that connects stdio clients to the running desktop application's loopback Streamable HTTP endpoint, preserves JSON-RPC messages and session isolation, rejects remote destinations and redirects, and keeps optional bearer tokens in sensitive local configuration.

## [1.25.0] - 2026-09-11

### Added

- Extend opt-in action audit receipts with bounded diagnostic, network, DOM-change, storage-change, reproduction, and postcondition coverage metadata; available artifacts use opaque run-scoped references that reject changed control or navigation generations without copying report contents into the journal.

### Fixed

- Include the canonical public license and trial facts in clean Docker validation so release checks exercise the same tracked facts as local validation.
- Expire live audit evidence references across application restarts and report whether missing evidence came from capacity, observation, or persistence failure.

## [1.24.0] - 2026-09-11

### Security

- Bind consequential browser actions to trusted runtime origin, navigation, workspace, permission, policy, human-interaction, observation, and target facts, rejecting stale or replaced pages before dispatch with explicit retry guidance.
- Record bounded provenance rejections in private audit receipts without retaining selectors, refs, scripts, page text, entered values, credentials, paths, or raw origins.

### Documentation

- Explain why page content is untrusted input, how browser action authority is derived, and why workspace site-access policy does not provide network isolation.

## [1.23.0] - 2026-09-10

### Added

- Add a versioned canonical public-facts file, publishing checklist, and copy validator to keep pricing, licensing, platform, setup, and supported-client claims synchronized.
- Add `browser_task_runs` for durable, bounded workflow deadlines and heartbeats, with runtime-checked page, origin, and audit evidence before success and explicit blocked, timed-out, restart, or unknown outcomes.
- Let `browser_click` opt into bounded post-write verification with delayed read-back, explicit account and state predicates, durable receipt events, and conservative unknown outcomes without replaying the click.
- Add a global tab-audio control that mutes or unmutes every open website tab while preserving the existing per-tab speaker, context-menu, keyboard, and `browser_audio` controls.

### Fixed

- Pin the complete MCP tool catalog and server instructions for each live connection, so a Settings change applies only after reconnect and cannot silently alter model-facing metadata mid-session.
- Fence retained Console, Network, and in-progress download evidence by an opaque observation generation that advances on pause, reconnect, and workspace resume, preventing delayed requests, redirects, and downloads from becoming actionable after a handoff while recording the boundary in tab state and audit receipts.

## [1.22.0] - 2026-09-09

### Added

- Durable workspace human-decision records with responsible and fallback owners, bounded deadlines and notification attempts, reconnect discovery, and trusted local review controls. Acknowledgement does not resolve an unknown action outcome, replay work, or unpause agents.

### Fixed

- Keep the temporary PDF print host hidden so exporting from a tray-hidden browser does not interrupt foreground focus on Wayland.

## [1.21.0] - 2026-09-09

### Added

- Add explicit agent workspace continuity checkpoints and fresh review after pause, reconnect, or restart, with localized workspace-editor controls, continuity reports on guarded workspace resume, guarded dispatch, and separate reporting for stale observations and unknown prior outcomes.

### Changed

- Clarify full and partial refund effects on access and renewals, and default support-assisted cancellations to the end of the paid period.

### Fixed

- Avoid duplicate suggested workspace names when adding template entries after removing or renaming entries.

## [1.20.0] - 2026-09-09

### Added

- Preview, edit, import, and export portable workspace setup templates with fresh isolated profiles, explicit review, collision checks, and partial-failure cleanup. Browser sign-ins and credentials are excluded.

### Fixed

- Report retained workspace identity and cleanup guidance when initial tab creation and workspace cleanup both fail.

### Documentation

- Clarify browser versus native desktop testing scope and distinguish browser approval from downstream authorization, with disposable-fixture and synthetic policy examples.

## [1.19.1] - 2026-09-09

### Fixed

- Update Electron to 44.3.0 with upstream crash, permission-handling, and Linux sandbox tray fixes.

- Recover visible Linux pages whose compositor stops presenting frames without requiring a window resize.
- Invalidate delayed MCP results after direct human keyboard or mouse input in the target page, without requiring a pause.
- Capture background tabs outside the viewport of the existing visible browser window, avoiding a temporary window that can interrupt foreground focus on Wayland.

### Documentation

- Explain when a dedicated persistent browser profile is sufficient and when Hronaut workspaces help, with first-run persistence and visible-handoff checks.

## [1.19.0] - 2026-09-09

### Changed

- Require a paid subscription for all ongoing use after a 10-day trial starting with the first agent tool call. Enforce expiry before agent tools run, preserve manual data recovery, and limit offline paid access to seven days since validation.
- Align licensing and pricing at $4/month or $24/year per user (the annual price already includes 50% off $48), with three devices per seat. Earlier releases retain their original terms.

### Security

- Update js-yaml and Hono to patched versions identified by the production dependency audit.

## [1.18.0] - 2026-09-09

### Fixed

- Preserve uncertain write and stale observation outcomes in audit receipts after a human-agent handoff.

- Preserve bounded MCP activity history and metrics across endpoint replacement, including commands that finish after their client disconnects.

### Added

- Include active command counts and explicit unknown prior outcomes in paused MCP responses, including after client disconnects.

## [1.17.0] - 2026-09-08

### Added

- Show the number of MCP commands still settling during a pause, with guidance to inspect fresh page state before resuming.

### Fixed

- Discard workspace tool results when pause or ownership changes invalidate them while the handler runs, reporting stale observations or unknown write outcomes without returning the obsolete result.

## [1.16.0] - 2026-09-08

### Added

- Report structured snapshot completeness and search-source limits, and use measured truncation for clipboard copies, while preserving snapshot text, redaction, and workspace isolation.

### Fixed

- Recheck pause state, workspace access, and target membership after asynchronous audit admission and tab wake so stale requests cannot dispatch after control or ownership changes.

## [1.15.0] - 2026-09-08

### Added

- Add `browser_preflight` to the QA and Complete MCP tool sets for bounded workspace, origin, site-policy, and human-attention readiness checks, with explicit unverified session evidence and no automatic retries.

### Fixed

- Keep credential filling and browsing-data cleanup blocked while an MCP command is still running after its client disconnects or the endpoint is replaced.
- Suppress credential-fill success and error notifications from the previous document after a same-URL reload.

## [1.14.0] - 2026-09-08

### Added

- Opt-in workspace action audit receipts using `browser_audit_receipts` in the QA and Complete MCP tool sets, with bounded private journals, correlated site decisions, explicit partial outcomes, and sanitized JSON reports that survive reconnects.

### Fixed

- Clear stale diagnostics after same-URL reloads and prevent new DOM reads from reusing requests for the previous document, while preserving active recorders and baselines.

## [1.13.2] - 2026-09-08

### Fixed

- Ignore snapshot and PDF export feedback from a previous document after reloading the same URL, and allow a new export immediately without waiting for the older request.

## [1.13.1] - 2026-09-08

### Added

- Fork any active or archived workspace into an independent profile with copied cookies and local storage and a blank tab. Agents can discover fork sources without receiving access to the original tabs.
- Allow users to disable direct agent access per workspace while still permitting forks. The choice survives archiving and restart and blocks existing agent ownership and resume keys.
- Copy browser data between selected workspaces, or Move between archived workspaces after verifying the destination. Move checks for live pages and background site workers before starting and reports any incomplete cleanup without removing the verified destination copy.

### Changed

- Start on Home without automatically creating Default. Existing Default profiles retain their data and can be renamed, archived, restored, or deleted. Deleting the last workspace returns to Home.
- Clarify workspace creation and data transfer with explicit source, destination, data types, and Copy/Move controls.

### Fixed

- Prevent agent site-data cleanup from racing workspace copies, archiving, or deletion. Conflicting operations report that the workspace is busy before modifying data.
- Keep archived workspace metadata recoverable if creating its replacement Home view fails.
- Bound hidden storage-view initialization and scripts so a stalled renderer cannot hang a workspace transfer indefinitely.

## [1.12.3] - 2026-09-07

### Fixed

- Recover Linux pages whose native view is visible but Chromium remains hidden after presentation changes in Electron 44, without reloading the page or stealing focus.

## [1.12.2] - 2026-09-07

### Fixed

- Preserve website viewports while Settings and other full-screen dialogs are open, and restore page geometry before revealing content. This prevents one-pixel page layouts and addresses a cause of blank content requiring a window resize, including in split view.

## [1.12.0] - 2026-09-07

### Changed

- Upgrade the browser runtime to Electron 44.2.0. macOS builds now require macOS 13 Ventura or later on both Apple Silicon and Intel.

### Fixed

- Restore the browser on Linux tray left-click, including desktops where activation does not display a menu. Right-click still opens tray actions.
- Keep the selected tab visible after a resize when an older tab retains DOM focus or the browser window is unfocused.
- Prevent macOS updates from offering the new runtime to systems older than macOS 13.
- Keep active tabs clear of the trailing scroll control in narrow horizontal workspace strips while preserving separation from their sticky workspace label.
- Preserve verified text and image copying with Electron 44’s asynchronous system clipboard API, including failure reporting and recovery after rejected writes.

## [1.11.59] - 2026-09-06

### Added

- Resize split panes by dragging their divider, with keyboard adjustment and an equal-size reset. Canceled gestures restore the previous size; committed sizes survive restarts.

### Fixed

- Preserve the completed split resize when another drag starts before its acknowledgement, including cancellation of the next drag.
- Keep split pages usable when opening docked Page tools by closing the competing Split view menu.

## [1.11.57] - 2026-09-06

### Fixed

- Keep revealed workspace controls above the page in narrow windows by reserving their actual width, with a readable address row and correctly anchored suggestions.
- Keep Split view menus inside short windows, with scrollable candidates and reachable Close and Exit controls.
- Finish toolbar clicks before collapsing a focused workspace rail, so moving focus cannot shift the clicked control before mouse release.

## [1.11.56] - 2026-09-05

### Improved

- Add a quick collapse animation to the unpinned workspace panel, respecting reduced motion and keeping manual resizing immediate.

### Fixed

- Keep inactive page tools neutral so only enabled tools and capture feedback use status colors.
- Use the normal cursor over tabs, a pointer over Close, and a dragging cursor only during an actual drag.
- Show the canonical Hronaut app icon beside its title-bar name instead of a generic dashboard grid.
- Keep Settings and workspace Create/Edit dialogs open when clicking their backdrop, so outside clicks and text-selection drags do not discard unfinished workspace drafts.

## [1.11.55] - 2026-09-05

### Fixed

- Keep the Home label visible in expanded vertical rails and preserve keyboard focus when the pointer leaves the rail.
- Open detached Page Tools without a false startup failure from primary-window wallet initialization.
- Keep the software-update loading indicator visible during checks, downloads, and installation across themes.

### Improved

- Resize the workspace panel by dragging its page boundary or using the keyboard. Remember the preferred width across restarts while preserving room for the page in smaller windows.
- Suggest playful, editable names for new human-created workspaces, avoiding open and archived workspace names.
- Keep workspace names visible while scrolling vertical tabs and recover tab-list space with a compact Home/pin row and paired scroll controls. In short windows, reach tab search, history, and downloads through Commands while Settings, input lock, agent follow, and server status remain visible.
- Include bounded recent published release history in checksummed and attested release assets so the website can recover when the GitHub API is unavailable.

## [1.11.54] - 2026-09-05

### Fixed

- Keep the keyboard-focused tab or workspace control visible when the tab rail expands or resizes.
- Keep workspace tabs and page actions visible at larger interface sizes in narrow windows.
- Preserve the full selected element or rectangle in screenshots at non-default page zoom, and honor image size limits on high-DPI displays and emulated viewports.
- Detect version bumps across the complete Git push so a later commit in the same push cannot silently skip the release.
- Keep Settings actions visible in short windows at larger interface sizes, and give narrow forms enough room for their explanations and controls.

### Improved

- Add Cyberpunk Turbo with readable off-white text, selective cyan accents, magenta controls, yellow highlights, and matching Home and address suggestions.
- Sharpen the enlarged single-tab overview preview while keeping normal thumbnails compact and retaining the existing image-size limit for visually complex pages.
- Group tabs inside their workspace with a New tab action after the last tab, persistent workspace names during horizontal scrolling, and clear selection in horizontal and vertical layouts.
- Bring Home setup into view sooner with compact live status and endpoint controls, clearer client instructions, and secondary connection verification and first-task sections.
- Simplify Settings and Page Tools with quieter navigation, readable rows, and clearer actions.

## [1.11.51] - 2026-09-05

### Fixed

- Preserve the complete viewport in tab thumbnails and keep overview navigation controls at the bottom of the window.
- Keep keyboard tab activation disabled while another overview action is pending.
- Keep selected segmented controls readable when hovered.
- Preserve keyboard focus when navigation replaces a full-page preview or retry message.
- Include every page edge in bounded full-page screenshots at non-default zoom.
- Capture awake background tabs without selecting them, handle very long pages at the preview size limit, and discard captures made stale by a viewport change.
- Show unavailable status on Home when local status requests fail, and restore the current MCP status automatically after a successful refresh.
- Restore the standard button size and styling for clearing an empty Page tools search.
- Show visible, accessible retry feedback when Home cannot open an agent guide, troubleshooting, or setup feedback.

### Improved

- Inspect a tab's full page from the overview with Fit page, Fit width, refresh, and an explicit Open tab action, while preserving the live tab's viewport, scroll, and selection.
- Give small tab collections larger, centered previews and keep larger collections searchable in a stable layout.
- Guide Home setup through connecting an agent, verifying observed activity, and trying a first task, with searchable client guides, remembered guide selection, and collapsible setup and tool reference sections.

## [1.11.50] - 2026-09-04

### Fixed

- Preserve the newly selected page when a delayed tab-close request finishes or is canceled by unsaved-change protection.
- Keep newly selected network requests visible when older replays finish, and discard stale replay or content-search feedback after selection changes or clearing the log.
- Honor page beforeunload protection for human tab-close actions with a trusted, cancel-safe confirmation while keeping agent closes non-blocking.
- Redact token-like query values from IndexedDB, storage-change, cookie, code-coverage, CPU-profile, and memory diagnostic report URLs.

### Improved

- Find Page tools by name, task, or category with keyboard-friendly search, readable descriptions, and cards that adapt to the available panel width.
- Keep the public setup directory, reference, and setup-feedback client list aligned with every built-in coding-agent guide.

## [1.11.49] - 2026-09-04

### Fixed

- Keep Memory Saver from unloading unsaved drafts in valid `contenteditable` modes such as plaintext-only editing regions.
- Fill saved passwords only into visible login fields and keep username selection inside the password field's form.
- Open uppercase, mixed-case, and trailing-dot `localhost` development addresses over HTTP when their scheme is omitted.
- Rate-limit repeated failed local MCP authentication attempts without throttling authenticated agents.
- Encode dynamic page-script values defensively across credential filling, text waits, and reproduction exports.

### Improved

- Keep native interaction-lock rollback verification deterministic when page lifecycle synchronization is queued, preserving the strict no-flake release gate.

## [1.11.47] - 2026-09-04

### Improved

- Migrate the complete renderer and address-overlay styling surface to Tailwind CSS 4 composition, expose the existing theme tokens as semantic utilities, and enable the same pipeline in Storybook without applying global Preflight to Electron controls.

## [1.11.46] - 2026-09-04

### Added

- Expand the renderer UI library with semantic inputs, textareas, selects, checkboxes, switches, dialogs, menus, popovers, tabs, segmented controls, toggle buttons, tooltips, spinners, and empty states, including keyboard and accessibility contracts in Storybook and component tests.

### Improved

- Replace the temporary native button compatibility mode with an explicit application appearance, so every renderer action receives shared button state and focus behavior while established compact controls retain their intentional dimensions.
- Automatically connect shared form controls to field labels, validation messages, hints, required state, and disabled state, and adopt the form contracts in commercial-license and core settings panels.

## [1.11.45] - 2026-09-04

### Added

- Add a renderer UI component library with shared buttons, icon buttons, fields, notices, and settings rows, backed by Storybook theme/a11y coverage, CSS-token validation, and light/dark visual regression tests.
- Add first-class Zoo Code setup to Hronaut Home with global Streamable HTTP configuration, conservative approval defaults, and environment-backed authentication that keeps the owner token out of JSON.
- Add first-class Goose setup to Hronaut Home with persistent Streamable HTTP configuration, cross-platform config locations, and environment-backed authentication that keeps the owner token out of YAML.

### Improved

- Route every renderer action button through the shared UI component boundary while retaining the established behavior and styling of specialized browser controls.
- Organize the commercial-license settings slice by feature and enforce layered renderer CSS tokens with Stylelint.

## [1.11.44] - 2026-09-04

### Fixed

- Keep **Follow agents** from switching tabs while the user is editing the address bar, preserving the draft and resuming passive following after keyboard focus leaves the field.

## [1.11.43] - 2026-09-04

### Fixed

- Make **Follow agents** reveal freshly created background tabs even when their short MCP activity starts and finishes back-to-back, without waking completed sleeping-tab work or taking input focus.
- Return promptly when a workspace site-access policy blocks a redirect instead of occasionally leaving the navigation request waiting indefinitely under load.
- Refresh the packaging-only XML parser to its patched MIT-licensed release, removing the known fragment-injection advisory from the release toolchain.

### Improved

- Show **Following agents** with an explicit stop action while the mode is active, so its current state and next click are clear without relying on color alone.

## [1.11.42] - 2026-09-03

### Fixed

- Roll back in-memory wallet request creation, transitions, approvals, and cancellations when their durable atomic write fails, preventing ghost requests or unpersisted signing authority from surviving in the live process.
- Contain and visibly report wallet-request cancellation persistence failures during navigation, tab closure, and workspace closure instead of leaking an unhandled main-process rejection.
- Keep disabled or temporarily deferred **Follow agents** activity from redundantly waking sleeping tabs; the MCP operation remains the sole owner of its required page wake-up.
- Preserve every rapid **Follow agents** toggle while earlier settings writes are still pending, so a quick on-then-off gesture cannot leave following enabled.

## [1.11.41] - 2026-09-03

### Added

- Add first-class Qwen Code setup to Hronaut Home with safe authenticated and authentication-disabled HTTP MCP configurations.
- Add an independent, persisted **Follow agents** mode that passively shows the tab an agent is using, defers behind trusted Hronaut dialogs, and never takes keyboard or mouse focus.

### Fixed

- Keep local Solana and TRON transaction policies behind human approval until their RPC networks can be independently authenticated.
- Restrict public wallet approvals to requests that have reached the human-review state.
- Match Solana and TRON policy destinations case-sensitively while preserving normalized EVM address matching.
- Cancel pending wallet requests when signing keys are locked, and invalidate an in-flight signature before it can be returned or broadcast.
- Reject lossy wallet-provider payload types instead of allowing serialization to silently change an approved request.
- Focus the selected website after direct tab or Mission Control selection so immediate keyboard input reaches the page, while locked tabs keep focus in trusted chrome and agent-created tabs never steal native window focus.

## [1.11.40] - 2026-09-03

### Fixed

- Dismiss website-owned JavaScript dialogs whenever trusted Hronaut chrome covers the page, preventing a hidden site from blocking or imitating wallet approvals and other modal decisions.

### Improved

- Move active-tab cleanup and detached-panel presentation ownership out of `App.vue` into the focused active-tab feature controller.

## [1.11.39] - 2026-09-03

### Added

- Add first-class Grok Build setup to Hronaut Home, using its native local HTTP MCP transport with authentication referenced through the environment instead of copied into configuration.

### Fixed

- Ignore a delayed native address-suggestion click after the user switches tabs, preventing the stale result from navigating the newly active page and discarding its state.
- Bootstrap a live Mission Control preview when the active page's first screenshot finishes after the overview opens, without waking sleeping or never-presented background tabs.

### Improved

- Keep the authoritative sharded Docker suite deterministic under CPU contention by allowing first-instance shutdown startup enough time while still detecting an accidentally launched persistent app.

## [1.11.38] - 2026-09-03

### Improved

- Expand the visual tab overview into a near-full-window Mission Control surface and refresh last-good previews while it remains open, with bounded capture work that pauses outside the focused window and never wakes sleeping tabs.

## [1.11.37] - 2026-09-03

### Added

- Turn **Search tabs** into a searchable visual overview with workspace-grouped thumbnails, clear current-tab highlighting, keyboard navigation, and responsive layouts for crowded sessions.

### Fixed

- Keep focus and unrelated browser shortcuts behind the modal tab overview, preserve search-field caret movement and shortcut toggling, bound sparse layouts, reject malformed preview requests, and retain lock-safe tab selection.

## [1.11.36] - 2026-09-03

### Fixed

- Remove legacy **Start here** onboarding and licensing boilerplate when regenerating an existing GitHub release, keeping every release changelog focused on that version's changes.
- Move keyboard focus into a trusted modal when a background-open wallet approval, Settings window, or other Hronaut dialog becomes active, preventing hidden shell fields from retaining input.
- Restore wallet-provider access after an isolated workspace deletion rolls back, while keeping requests from the closed tab lifecycle cancelled.
- Keep a submitted address visible while a slow destination is still connecting instead of briefly clearing the address bar.
- Keep unrelated human mouse and keyboard events blocked while an agent sends an exact authorized input sequence to a locked website tab.
- Replace an existing application notification in place so rapid sequential failures never expose duplicate live alerts.
- Reject stale context-menu download actions as soon as their tab closes, even while Electron is still tearing down its page renderer.

## [1.11.35] - 2026-09-03

### Added

- Add a client-specific setup guide action to Hronaut Home for every supported coding agent, opened through a trusted Hronaut-only URL allowlist in the system browser.

### Fixed

- Require fresh trusted-dialog focus for every queued wallet approval so a repeated Enter or Space cannot approve the next request without a new review.
- Keep GitHub release-note reruns idempotent so the generated comparison section never accumulates duplicate separators.
- Recheck native window focus immediately before focusing an automatic trusted dialog so a wallet approval, Settings, or What's new prompt cannot reactivate Hronaut after the user switches to another application.
- Keep leaked commercial-license listeners inert when failed initialization cleanup also throws, preserving the real setup error and a clean retry path.
- Keep an in-flight update check or MCP Pause action authoritative and usable when automatic startup recovery retries its status subscription.
- Ignore leaked wallet listeners after failed startup cleanup so obsolete wallet state cannot repopulate Settings while the service reconnects.
- Suppress delayed credential-fill success or failure feedback after the human switches tabs or the original page navigates.
- Use the current interface language for delayed saved-password fill and removal errors instead of retaining the language active when Hronaut started.
- Cancel wallet import tokens that finish validation after the Wallets panel closes so abandoned recovery material is released from signer memory immediately.
- Show the human-readable workspace name in trusted wallet approvals, with the immutable workspace ID retained as a fallback when that workspace was removed.

### Improved

- Give the checksum manifest and every public Windows, macOS, and Linux installer a human-readable GitHub Release label while keeping updater metadata machine-readable and unchanged.
- Make installed Linux packages discoverable in GNOME and KDE launcher searches for browsers, MCP, coding agents, automation, QA, and testing.
- Reuse ESLint's content cache across hosted CI runs so small follow-up changes receive substantially faster static feedback without skipping any validation gate.

## [1.11.34] - 2026-09-02

### Fixed

- Stop a human tab close from completing after **Block input** engages while Hronaut is waking the replacement tab; agent-driven closes remain available.
- Keep leaked browser, settings, and MCP status listeners inert when failed startup cleanup also throws, preserve the original initialization error, and allow a clean retry.

### Improved

- Add a GitHub support resource that routes setup, product defects, security reports, and licensing questions to focused privacy-safe channels.

## [1.11.33] - 2026-09-02

### Added

- Add copy-ready starter workflows for authenticated handoff, localhost defect triage, and responsive review with explicit workspace and privacy boundaries.

### Fixed

- Keep trusted modal cleanup from restoring stale Hronaut focus while another application owns input, and fail closed if the native focus query is unavailable.
- Invalidate later cached changelog pages after a successful refresh so newly shifted releases cannot disappear at a page boundary.
- Ignore a leaked native update listener after failed startup cleanup so stale release state cannot overwrite a successful retry.
- Refresh transitive URI and query-string parsing dependencies to patched BSD-licensed releases after newly published host-confusion, SSRF, and denial-of-service advisories.
- Close active Chromium connections when tearing down integration HTTP fixtures so otherwise-passing Docker cases cannot spend their timeout waiting on idle sockets.
- Stop panel-dock watchers, queued layout IPC, and active resize listeners when the shell layout controller is disposed.
- Roll back page capture, export, and diagnostics resources when page-tools panel composition fails during application startup.
- Let focused static validation accept intentionally ignored documentation files without turning ESLint's ignored-file notice into a false failure.

### Improved

- Make Hronaut's published Agent Skill discoverable for authenticated browser QA, localhost and responsive testing, accessibility checks, and performance diagnosis.
- Add copyable GitHub attestation and SHA-256 verification steps for unsigned release downloads to the README.
- Serialize focused Docker dependency-cache initialization so concurrent cold starts cannot observe a partially populated cache.
- Split hosted Electron integration coverage across three balanced shards to shorten feedback while retaining all scenarios.
- Keep `App.vue` composition-focused by grouping page-tools and panel wiring, owned surface handles, and lifecycle cleanup in a dedicated controller.

## [1.11.32] - 2026-09-02

### Fixed

- Stop delayed address-navigation errors and site-summary responses from updating the shell after its navigation controller has been disposed.
- Show trusted wallet approval requests immediately for MCP agent signing and transaction operations instead of waiting for an unrelated UI refresh or window resize.
- Make the What's new Refresh action bypass its short-lived GitHub cache while retaining cached release history as an offline fallback.
- Keep generated GitHub release notes focused on version changes instead of repeating the product demo, downloads, setup clients, and license introduction.
- Prevent concurrent DOM-changes panel refreshes from leaving the trusted diagnostics UI stuck in a loading state.
- Keep release reruns from treating retained Playwright diagnostics as downloadable application assets.

## [1.11.31] - 2026-09-02

### Added

- Add a guided Home troubleshooting path that opens the MCP connection check in the system browser and offers a privacy-safe way to report unresolved setup trouble.

### Fixed

- Keep troubleshooting visible when an agent's first tool call fails, and only enable setup referrals after at least one successful agent action.
- Keep the Home success card aligned with its available feedback and recommendation actions instead of showing stale connection and licensing guidance.
- Prevent agent-driven scrolling from reclaiming keyboard or mouse focus on Linux while Hronaut is in the background, including when page input is blocked.

### Improved

- Publish human-readable titles and conservative MCP safety annotations for every tool so compatible clients can distinguish pure inspection from browser, storage, file, and wallet actions without weakening Hronaut's enforced boundaries.
- Keep `App.vue` composition-focused by moving shell interaction routing, keyboard precedence, and shortcut lifecycle handling into a dedicated controller.
- Reuse focused Docker dependency images and volumes across release-only version bumps while still invalidating the cache when dependencies, the dependency lock graph, or the test image changes.

## [1.11.30] - 2026-09-02

### Added

- After its first successful agent action, Hronaut Home can copy a privacy-safe recommendation with an attributable public link, without including browser, workspace, or agent data.

### Fixed

- Keep Hronaut from reclaiming keyboard or mouse focus when the user leaves the app during an already-running agent action, including after **Block input** is enabled.
- Prevent automatically opened trusted dialogs, including wallet approvals, from taking keyboard focus when Hronaut is in the background.
- Prevent an obsolete detached-panel open failure from redocking a newer panel selection.
- Keep the enabled workspace New Tab button, keyboard shortcut, and context-menu action usable while global page input is blocked; newly opened pages remain protected by the same lock.
- Keep trusted element and screenshot-area selection responsive on locked pages when an agent click, key press, or other input finishes while the human selection is still active.

## [1.11.29] - 2026-09-02

### Added

- After Hronaut completes its first agent tool call, Home offers a privacy-safe **Share your setup result** action that opens the existing structured GitHub feedback form in the system browser without attaching runtime data.

### Improved

- Rename the global tab-lock control to **Block input** and clarify across all supported languages that it blocks human website input and tab closing while Hronaut controls and agents keep working; foreground-focus protection remains automatic regardless of this setting.

## [1.11.28] - 2026-09-02

### Added

- Add first-class Windsurf Cascade setup on Hronaut Home, including Streamable HTTP configuration, connection verification, and owner-token file interpolation that avoids copying authentication secrets into JSON.

### Fixed

- Prevent background agent input from activating Hronaut when Electron restores the main window's focusability, including while tabs are locked on Linux desktop environments that focus a window during that transition.

## [1.11.27] - 2026-09-02

### Fixed

- Prevent background MCP JavaScript evaluations from taking keyboard or mouse focus from the application a person is using; unexpected dialogs are safely dismissed on isolated evaluations, while DevTools-open tabs retain compatible guarded evaluation.

## [1.11.26] - 2026-09-02

### Fixed

- Keep MCP `browser_evaluate` alert and confirm handling from activating Hronaut while a person works in another application, and preserve explicit accept/dismiss behavior on pages whose Content Security Policy blocks page-level `eval`.

## [1.11.25] - 2026-09-02

### Fixed

- Prevent trusted agent clicks from activating the Hronaut window while the person is working elsewhere, including when Lock Tabs temporarily permits agent input to a locked page.

## [1.11.24] - 2026-09-02

### Fixed

- Agent presentation and attention requests no longer steal keyboard or mouse focus when their target is already visible in split view.

## [1.11.23] - 2026-09-01

### Fixed

- Keep MCP `browser_show` non-activating even when Lock Tabs is off, so an agent can reveal Hronaut for observation without taking keyboard or mouse focus from the application a person is using.

## [1.11.22] - 2026-09-01

### Added

- Add trusted per-workspace Site access policies with exact origins, boundary-safe subdomain wildcards, and loopback port wildcards. Restricted policies cover direct and MCP navigation, redirects, page links and forms, popups, and back/forward history; they persist across restart and archive/restore while agents remain unable to change them.
- Add a bounded, trusted blocked-navigation log that records only origin, reason, source, and time without persisting denied paths, queries, fragments, or embedded credentials.

### Fixed

- Treat a policy-blocked redirect as an intentional cancellation instead of surfacing a generic Chromium load failure.
- Check back and forward targets before Chromium changes history so a disallowed origin cannot bypass a workspace policy.

## [1.11.21] - 2026-09-01

### Fixed

- Prevent the MCP `browser_show` tool from taking foreground keyboard or mouse focus while Lock Tabs is active; agents can still make the window visible without interrupting work in another application.

## [1.11.20] - 2026-09-01

### Fixed

- Keep Lock Tabs from moving keyboard or mouse focus into Hronaut chrome when its state changes, while retaining the native input barrier that blocks physical interaction with locked website pages.
- Reject credential-bearing HTTP(S), `view-source:`, and origin-bound `blob:` URLs across agent workspace navigation so embedded usernames or passwords cannot enter live tabs through direct commands, redirects, or website popups.

### Improved

- Make release auto-tagging idempotent when a matching signed tag is published concurrently, while still failing closed if the remote tag points at another commit.

## [1.11.19] - 2026-09-01

### Fixed

- Block local-file and privileged/internal-scheme navigation in agent-owned workspace tabs, including direct commands, redirects, popups, and restored profile state, so MCP browser access cannot become an unrestricted local-content viewer. Existing unsafe persisted tabs are repaired to blank documents without preventing startup. Normal web, embedded QA, and origin-bound blob documents remain supported; the explicit file-upload tool still attaches agent-supplied local paths only to website file inputs.

## [1.11.18] - 2026-09-01

### Fixed

- Preserve the human's active window and trusted-chrome focus across agent clicks, typing, and key presses, including when page input is locked, so background MCP work cannot reactivate Hronaut and capture physical keyboard or mouse input.

## [1.11.17] - 2026-09-01

### Fixed

- Keep trusted wallet approvals above website content even when a delayed shell measurement arrives, so connection, signing, and transaction confirmations no longer appear only after resizing the window.
- Point the desktop repository's static reference site at the canonical Hronaut storefront and provide complete large-card Open Graph metadata instead of identifying GitHub as the shared page.

### Improved

- Keep the reference site's appearance copy aligned with all eight built-in palettes plus System mode.

## [1.11.16] - 2026-09-01

### Fixed

- Keep Wallet Standard `silent` and legacy `onlyIfTrusted` Solana reconnect checks from opening trusted approval UI before a site has address permission.
- Support the `off` event-listener cleanup used by maintained Solana wallet adapters so disconnecting cannot stall before Hronaut receives the request.
- Wait for the persisted tray-close preference before exercising process shutdown in release validation, removing a race that could leave the test app hidden in the tray and block otherwise valid packages.
- Shut down wallet brokers before deleting their temporary vaults in unit tests so background confirmation and audit work cannot race test cleanup on slower runners.

## [1.11.15] - 2026-09-01

### Release status

- Not published: release validation detected a wallet broker teardown race before any binaries were built. The fixes are included in 1.11.16.

## [1.11.14] - 2026-09-01

### Release status

- Not published: release validation detected a flaky tray-close test before any binaries were built. The fixes are included in 1.11.15.

## [1.11.13] - 2026-09-01

### Fixed

- Publish legacy Solana `publicKey` and connection state after selecting Hronaut so compatible dapps stop waiting and can continue to their trusted approval flow.
- Dispatch agent keyboard shortcuts through Chromium's awaited input channel so background-focus races cannot report a successful key press that the page never received.

## [1.11.12] - 2026-09-01

### Fixed

- Hide native website views while trusted Hronaut dialogs are open so wallet approvals appear immediately after a dapp selects Hronaut, without requiring a window resize, and restore the page between consecutive requests.

## [1.11.11] - 2026-09-01

### Changed

- Clarify Wallets onboarding with descriptive Generate, Import, and Watch-only choices, outcome-specific actions, a distinct wallet-management state, signing-key controls only when a signing wallet exists, and an automatic handoff to the newly added wallet without leaving duplicate-ready form values behind.

### Fixed

- Reveal the GitHub-backed **What's new** reader immediately above normal website content without requiring a window resize, including at the minimum supported window size.
- Refresh Responsive Preview controls from the applied tab viewport after closing and reopening during a pending Apply, without letting an older failure overwrite a newer draft.
- Reveal trusted wallet connection and signing approvals immediately above website content without requiring a window resize, and keep approval actions visible while reviewing long requests.
- Refresh Environment controls from authoritative tab state when a pending Apply finishes across close and reopen cycles, without letting an older failure overwrite a newer draft.
- Keep the Workspace editor visible and clearly busy while saving, closing, or copying browser data; block every dismissal and conflicting edit path until the authoritative operation finishes.
- Keep validated wallet imports visible and immutable until trusted cancellation finishes, preventing a stale cancellation from colliding with a newer onboarding attempt.
- Keep wallet rename and RPC drafts open for retry when persistence fails, prevent conflicting inline editors, and lock drafts while their update is in flight.
- Keep transaction-automation drafts scoped to the selected signing wallet, clear successful policy forms to prevent accidental duplicates, and reject misleading bounded automation policies for watch-only wallets.
- Cancel validated wallet imports when the trusted Wallets panel closes or changes sections so abandoned recovery material is removed from signer memory immediately instead of waiting for expiry.
- Let hidden full-page screenshots use Chromium's own capture presentation path instead of waiting on an unrelated compositor subscription that can be missed under load.

## [1.11.10] - 2026-09-01

### Fixed

- Send a plain-data wallet import confirmation through Electron IPC so validated mnemonic and private-key imports can be encrypted instead of failing with a data-clone error.

### Improved

- Make wallet imports a clear two-step flow that moves focus to a public-details review, explains when local encryption occurs, shows workspace access, and provides an explicit **Add encrypted wallet** action.

## [1.11.9] - 2026-08-31

### Fixed

- Keep every trusted Settings descendant outside title-bar drag regions so Wallet form fields and selectors remain interactive after locking and unlocking tabs.

## [1.11.8] - 2026-08-31

### Fixed

- Return the canonical cancellation result when wallet removal races request preparation, instead of exposing an internal approval-state transition error to the website provider.

## [1.11.7] - 2026-08-31

### Added

- Add a privacy-safe general bug-report form with reproducibility fields and explicit guidance to keep browser, wallet, and MCP secrets out of public issues.

### Improved

- Restyle the GitHub-backed **What's new** history as a compact release reader with date/version headers, denser categorized notes, and a narrower scrollable dialog.

### Fixed

- Drain queued bookmark, credential, site-permission, and commercial-license writes during shutdown so recent changes are not lost when Hronaut quits immediately after an action.
- Keep a newer wallet-vault lock or application shutdown authoritative when an asynchronous unlock is still waiting on the operating-system credential store, preventing stale completion from restoring decrypted key material.
- Restore the cached What's new history to a ready state when its dialog closes during a refresh, instead of leaving the controller permanently marked as loading.

## [1.11.6] - 2026-08-31

### Changed

- Add a three-step first-run path, workflow links, platform/CI badges, and machine-readable package discovery metadata to make the public repository easier to evaluate and adopt, and send first-time downloads through the curated OS/package chooser instead of GitHub's raw asset list.
- Link future unsigned-package release warnings directly to the SHA-256 and GitHub attestation verification guide.

### Fixed

- Drain queued browsing-history writes during shutdown so the final visit is not lost when Hronaut quits immediately after navigation.
- Hand the GitHub-backed **What's new** view off from Settings and About instead of stacking multiple `aria-modal` dialogs, keeping focus and assistive-technology semantics on one trusted surface.
- Treat **What's new** as a real keyboard modal so Escape closes it and application shortcuts cannot execute behind it.
- Keep older stable releases reachable when a GitHub history page contains only filtered prereleases.
- Repair the public security-policy link and guard repository-relative README links against future 404s.

## [1.11.5] - 2026-08-31

### Added

- Add a trusted, paginated **What's new** view in About and Software updates that renders sanitized notes from GitHub Releases, keeps GitHub as the single source of truth, and retains recently loaded history when the network is temporarily unavailable.

## [1.11.4] - 2026-08-31

### Fixed

- Disable configured-wallet mutations while another wallet operation is still refreshing, preventing a fast second click from being silently discarded.

## [1.11.3] - 2026-08-31

### Fixed

- Close Chromium keep-alive connections before local HTTP fixture teardown in long Electron shards, preventing completed shell tests from exhausting the global timeout during cleanup.
- Keep EIP-1193 accounts scoped to the active chain, switch among configured workspace networks with the required provider events, route signing to the requested permitted account, and notify connected dapps when account access changes after vault locking, permission revocation, wallet removal, or network fallback.
- Drive wallet-request expiry regression timing with a controlled clock so loaded CI runners cannot let the fixture expire before the test captures it.
- Scope native input-guard failure injection to the lock operation under test so background debugger synchronization cannot consume the one-shot failure on loaded CI runners.

## [1.11.0] - 2026-08-31

### Added

- Add chain-aware wallet onboarding with curated EVM, Solana, and TRON network presets, editable RPC endpoints, a full custom-network path, and explicit public-RPC/mainnet safety guidance.
- Let each wallet use either an explicit workspace allowlist or an opt-in **Any workspace** scope that also covers future workspaces, without granting address or signing permission.
- Let a dedicated EVM agent wallet opt into a short-lived, fully bounded **Bypass Approve** policy for exact mainnet agent transactions, while websites and requests outside the delegation still require trusted approval.

### Fixed

- Explain wallet-vault locking in context, make it reliably clear OS-protected signing keys from memory, and provide a system-secure-storage unlock path without requesting an irrelevant passphrase.
- Switch wallet imports between a mnemonic phrase textarea and a masked private-key field, clearing any entered secret when the format changes.
- Let configured wallets replace a failed or rate-limited RPC endpoint without recreating their signing identity, while cancelling pending requests and removing endpoint-bound automatic policies.
- Replace Electron's unsupported wallet-rename prompt with an inline trusted editor, and add accessible labels to vault passphrase controls.
- Require an explicit saved workspace selection for bounded wallet policies, preventing policies from silently targeting the first attached workspace.
- Keep bounded-policy submission disabled until its origin, destination, method, limits, expiry, and operation count are valid.
- Validate trimmed custom network identifiers, names, and HTTP(S) RPC URLs before wallet submission, while accepting harmless surrounding whitespace in EVM chain IDs.
- Return a normal validation error for partially typed or malformed wallet RPC URLs instead of letting URL parsing throw from the shared schema.
- Show public-RPC rate-limit guidance only for presets that actually use a public endpoint, not local or custom networks.
- Revalidate automatic-policy expiry and mainnet Bypass Approve invariants at the final serialized signing boundary, preventing a queued transaction from signing after its delegation expires.
- Scope active and archived MCP workspaces to the creating connection, hide other clients' identifiers and label collisions, preserve workspace identity through archive recovery, return a private cleanup capability for retained failed forks, and require that capability before a reconnect can recover persistent browsing state.
- Require human approval for Solana and TRON public-testnet signing until their RPC endpoints can be independently attested, preventing a retained testnet label paired with a mainnet RPC from authorizing automatic transactions.
- Validate custom EVM chain IDs inline and in every trusted wallet-creation path, preventing malformed or unsafe IDs from being persisted and failing later during RPC operations.
- Keep configured wallet RPC endpoints, embedded transport credentials, raw adapter failures, and simulation logs out of MCP responses and durable approval state.
- Keep EVM, Solana, and TRON network identity fields synchronized when switching chains instead of retaining incompatible IDs and endpoints from the previous family.
- Freeze validated import details until confirmation or cancellation so a prepared secret cannot be saved with another chain family's network metadata.
- Keep new-wallet workspace choices independent from the configured-wallet access editor.
- Keep the selected settings section visible at narrow window sizes by using a compact horizontally scrollable navigation strip.
- Route ordinary vertical mouse-wheel input through the responsive Settings section rail without trapping page scroll at either boundary.
- Replace stale Scroll and Celo testnet RPC presets, correct Sonic Testnet's chain ID, and remove the deprecated Taiko Hekla preset.
- Publish message-signing approvals only after their simulation audit is durable, closing a permission-revocation race exposed by hosted CI.

## [1.10.1] - 2026-08-31

### Fixed

- Keep the trusted Settings surface outside Electron title-bar drag regions so wallet names, native selectors, and other controls remain interactive across tab layouts, locked pages, and scaled interfaces.
- Prepare the packaged Windows profile with the Complete MCP tool set before exercising persistence, so the Scoop install smoke verifies its intended `browser_evaluate` workflow instead of failing against the new Browser Essentials default.

## [1.10.0] - 2026-08-30

### Added

- Add profile-wide Browser Essentials, Web QA, and Complete MCP tool sets, with localized Settings controls and deterministic catalogs for every connected client.
- Add local, encrypted EVM, Solana, and Tron wallets with generated, imported, watch-only, and dedicated-agent records; workspace/origin permissions; trusted approval; simulation; bounded local/testnet policy automation; and hash-chained non-secret audit history.
- Add standards-oriented EIP-1193/EIP-6963, Solana Wallet Standard, and TIP-6963 website providers, plus narrowly scoped MCP wallet list, balance, prepare, request, status, and cancellation tools that never expose or approve secrets.

### Changed

- Keep `App.vue` composition-focused by moving tab search, find, zoom, browser collections, workspace editing, credential selection, and the command palette into one focused transient shell layer with a narrow imperative surface.
- Keep `App.vue` composition-focused by moving Settings, trusted wallet approval, and Help mounting into a dedicated dialog layer with explicit controller contracts.
- Keep Hronaut Home aligned with the public client matrix by adding profile-aware Kiro, Mistral Vibe, and Warp setup guides, including environment-backed credentials where those clients support them.
- Parallelize standalone incremental typechecks with a constrained-runner override, run release validation concurrently, and stop repeating successful type analysis in dependent platform packaging jobs.
- Run the two hosted Electron shards on isolated runners and record Playwright traces only on a strict first retry, shortening successful Docker gates without accepting flaky tests.
- Add a warm full-suite Docker preflight that reuses lock-keyed dependencies, skips duplicate type analysis, and runs the complete Electron and native-dialog suite across six local shards while preserving the immutable authoritative gate and two-shard hosted profile.
- Add a focused static validation command that runs content-cached ESLint concurrently with only the incremental TypeScript projects affected by the edited files, and include website TypeScript in both focused and full lint coverage.
- Synchronize physical X11 pointer and wheel delivery in Docker interaction-lock QA so concurrent Electron shards cannot mistake an undelivered probe for a still-locked page.
- Keep setup feedback and generated release guidance aligned with all fourteen focused coding-agent guides, so users can identify their actual client instead of falling back to a generic category.
- Link every focused coding-agent setup guide from the GitHub README so visitors can move directly from their client to the local Hronaut connection flow.
- Avoid repeating the full TypeScript analysis inside hosted Docker integration after the parallel validation job has already run it, while retaining typechecking in standalone Docker runs.
- Keep Docker's dependency layer keyed to the lockfile instead of unrelated package-script metadata, build the application once, and run the authoritative Electron suite across isolated Xvfb and MCP-port shards; focused Electron feedback also skips duplicate type analysis, targeted TypeScript and lint commands avoid unrelated work, and full lint uses a content-addressed cache.
- Reuse lock-keyed focused Docker dependency volumes, cap CI Vitest projects at two isolated fork workers, and provide an incremental full-project typecheck for faster repeated feedback without weakening the clean full gates.
- Start new profiles with the smaller Browser Essentials catalog while preserving the Complete catalog for existing profiles.
- Keep wallet keys and pending signable message bodies in trusted main-process memory only, encrypt managed records with XChaCha20-Poly1305, wrap the vault key with secure operating-system storage, and require Argon2id passphrase protection when Linux reports `basic_text` or no secure secret backend.
- Use the MIT-licensed RustCrypto Argon2id Node-API binding for the Linux passphrase fallback so the vault works in Electron runtimes that do not compile Node's optional Argon2 API.
- Clarify when Hronaut's persistent local browser model fits better than disposable or hosted automation, and document the Web3 trust model, mainnet approval boundary, and testnet automation limits.

### Fixed

- End a missed hidden-page frame subscription before probing readiness with Electron's independent page capture, preventing tray screenshots from timing out under concurrent renderer load.
- Roll back per-tab and global interaction-lock state when Chromium rejects a native input-guard update, including actively removing a partially applied compositor lock so websites cannot remain frozen behind an unlocked UI.
- Clean every wallet startup listener when initialization fails, preserving the source failure alongside any cleanup errors instead of leaking later listeners or masking the cause.
- Subscribe to wallet-service events before reading startup snapshots, preventing status, account, and approval changes during Settings bootstrap from being lost.
- Keep live wallet status and descriptor events authoritative over delayed post-operation snapshots, and stop refresh work cleanly when Settings disposes its wallet controller.
- Keep live wallet-request events authoritative over delayed Settings refreshes, preventing cancelled or expired approvals from reappearing and ensuring overlapping refreshes cannot restore older state.
- Keep trusted browser shortcuts available when only the focused website tab is interaction-locked, while continuing to block page keyboard input and global-lock tab closure.
- Replace the obsolete external-wallet proposal and its broken design-document link in the detailed reference with the implemented local EVM, Solana, and Tron wallet trust model and canonical security documentation.
- Verify Tron transaction JSON against its canonical protobuf bytes and transaction hash at normalization, simulation, signing, and broadcast boundaries, preventing substituted or post-approval-mutated data from being signed.
- Reject negative or unsafe EVM chain IDs and transaction nonces outside JavaScript's safe integer range instead of accepting invalid networks or silently rounding values before simulation, approval, and signing.
- Make MCP `browser_press` insert the intended shifted printable character, so combinations such as `Shift+x`, `Shift+1`, and `Shift+/` produce `X`, `!`, and `?` instead of their unshifted text.
- Store managed wallet descriptors, permissions, policies, and durable automation counters in one encrypted authenticated vault authority state; require a one-shot current-process authorization before key release; reject managed/watch-only identity collisions; migrate legacy plaintext authority by revoking grants and converting bounded automation to Always ask; and prevent an in-flight automatic request from signing after its selected policy is removed or tightened.
- Keep Home, normal browsing, tray, and non-wallet MCP tools available when wallet metadata is malformed or encrypted vault records fail authentication; disable wallet operations with a sanitized failure state, preserve damaged files for recovery, authenticate every encrypted record before reporting the vault ready, and survive Linux keyring availability changes without misclassifying valid passphrase vaults.
- Prevent physical mouse-wheel and compositor scrolling from bypassing per-tab or global website interaction locks, while keeping keyboard shortcuts, Hronaut Home, and trusted agent scrolling available.
- Give hidden tray screenshots enough bounded time to acquire a Chromium compositor frame under concurrent renderer load, while letting PDF export use Electron's independent print pipeline instead of waiting on a frame it does not consume.
- Drain in-flight wallet confirmation and audit work within a bounded shutdown window before locking the vault, preserve unresolved submitted transactions for restart recovery, and stop confirmation or expiry timers from racing disposed wallet state.
- Treat a tab closed during address navigation as a cancelled request instead of showing a false navigation failure after its replacement tab is active.
- Keep concurrent static validation from racing ESLint against Electron Vite's short-lived generated config bundle.
- Reject secret-bearing wallet payloads at every supported nesting level, fail closed when public/provider input exceeds the shared serialization depth, and reject oversized or sparse arrays, shared-reference graphs, and over-budget binary views before expansion, preventing deeply nested secrets and payload-amplification denial of service from reaching the trusted wallet broker.
- Give the theme picker proper radio-group keyboard behavior with one Tab stop plus wrapping Arrow, Home, and End navigation across all regular and expressive themes.
- Treat a sleeping tab closed during restoration as a cancelled selection instead of surfacing a false destroyed-renderer error after the healthy fallback tab is already active.
- Expose each workspace tablist's actual horizontal or vertical orientation to assistive technology so screen-reader guidance matches its arrow-key behavior.
- Speed up repeat validation with cached incremental typechecking, concurrent static gates, tunable Vitest workers, balanced four-way local Docker Electron sharding, and a resource-safe two-shard hosted CI profile.
- Trap keyboard focus inside trusted wallet approvals so a newly presented request cannot leave typing or tab navigation in the underlying website.
- Preserve Page Tools and other shell panels when the global interaction lock blocks a Developer Tools shortcut.
- Invalidate wallet request contexts synchronously on page navigation or tab closure and roll back overtaken account grants, preventing delayed preparation or permission persistence from authorizing a page that is no longer active.
- Preserve the wallet security guide when rebuilding the generated website output instead of deleting it during output cleanup.
- Bind wallet authorization sessions to server-issued MCP transport sessions, preventing another client from reusing a disclosed wallet session token even when both clients present the same User-Agent, removing terminated clients from live dashboard state, and keeping live MCP tool-set changes effective for connected clients.
- Drain and revoke in-flight agent wallet operations before MCP session termination or application shutdown completes, preventing late approval creation or bounded testnet signing after the requester has gone away.
- Keep wallet and tab lifecycle authorities available until MCP shutdown has durably cancelled agent approvals, so a clean application exit cannot leave them awaiting human action.
- Wait for MCP wallet-session request cancellation during listener shutdown, and contain cancellation failures instead of leaving cleanup in flight or producing an unhandled rejection.
- Bind EVM approvals to a fully prepared transaction, including nonce, gas, fee fields, and normalized transaction type, before signing.
- Keep mislabeled mainnets and unknown networks out of bounded automation even when their saved environment claims to be a testnet or local chain.
- Show trusted approval UI the exact canonical message or typed data while keeping message bodies out of durable records and agent responses.
- Reject forged wallet JSON type tags and prototype-like keys, return standards-shaped EIP-1193 errors, and present wallet-vault security states without leaking internal enum values.
- Remove horizontal crowded-tab scroll controls as soon as the tabs fit the full strip again, and keep the Home loading indicator visible in compact and collapsed layouts.
- Stop native tray attention when its requested tab or workspace closes instead of leaving a stale pulsing request behind.
- Let agents show Hronaut or request human attention before their workspace contains a browser tab, while keeping pending tabless requests visible only to their originating workspace.
- Authenticate and validate request origins before parsing MCP JSON bodies, so unauthorized malformed or oversized payloads cannot consume the parser first.
- Cancel and reject live wallet requests when a wallet is detached or removed, its account permission is revoked, or its website renderer is destroyed; clear retained message bytes and revalidate attachment and permission immediately before signing.
- Automatically zero and discard unconfirmed imported wallet secrets when their five-minute confirmation window expires, even while Settings remains idle.
- Remove a wallet's bounded automation policies when it is detached from their workspace, preventing old authorization from silently returning after a later reattachment.
- Reject expired wallet policies and path-bearing policy URLs before persistence, keeping bounded automation tied to exact HTTP or HTTPS origins that can actually match requests.
- Roll back newly generated wallets when recovery confirmation is declined or fails, instead of retaining an unusable account whose recovery phrase cannot be shown again.
- Scope Solana disconnect to the selected wallet and requesting site, cancel its pending signatures, and preserve unrelated same-origin chain permissions.
- Expire untouched wallet approval requests at their deadline, reject the waiting website caller, and clear retained message bytes without requiring a click or restart.
- Fail wallet request preparation closed so connection, transaction, and message setup errors cannot leave stale requests available for approval.
- Always settle wallet callers and clear retained message bytes after approval, rejection, cancellation, revocation, or expiry, even when audit persistence fails after the terminal state change.
- Keep polling submitted wallet transactions until confirmation becomes terminal, resume confirmation tracking after restart, and record submission and confirmation in the immutable audit history.
- Keep MCP wallet addresses hidden from request-status and cancellation responses until account permission is active, and bind those operations to the exact page origin and navigation that created the request.
- Keep Repro recorder copy confirmation visible when a background recording refresh arrives immediately after the clipboard write.
- Keep the packaged MCP smoke aligned with the Complete tool catalog it verifies after new profiles began defaulting to Browser Essentials.

## [1.9.11] - 2026-08-28

### Changed

- Add a focused Docker/Vitest command for fast file- or case-level unit and component feedback without building or launching Electron.

### Fixed

- Treat Electron's aborted page loads as normal navigation supersession and keep stale address submissions from showing a false failure over the newer page.
- Keep delayed native workspace-editor requests from opening over a newer Settings, Help, Command Palette, or credential dialog.
- Keep keyboard and programmatic focus inside the active Hronaut modal, including reverse tabbing at the minimum window size and 125% interface scale.
- Keep the current page visible when closing it would require a sleeping replacement that cannot wake, and preserve newer tab selections while replacement restoration is pending.
- Keep the active split-view pane attached and visible when its inactive partner closes.
- Add credential-free one-click VS Code MCP setup from Hronaut Home while retaining manual setup for authenticated profiles.
- Recover Hronaut Home endpoint and client setup instructions after committed MCP or language changes even when the main-process reload fails.

## [1.9.10] - 2026-08-28

### Changed

- Move the browser tabs, title-bar surfaces, navigation controls, and page actions into a focused presentation layer while keeping application orchestration in `App.vue`.
- Speed up focused Docker/Xvfb regression runs by reusing a dependency-only image layer and bind-mounting the live checkout, while keeping the full immutable-image Docker suite as the delivery gate.

### Fixed

- Serialize native website permission prompts and revalidate queued requests before showing them.
- Preserve MCP download ownership when an archived workspace is reopened with a new workspace ID.
- Wait for in-flight workspace storage changes to finish before flushing browser profiles during shutdown.
- Let the release workflow advance the last verified Scoop manifest only after new artifacts and checksums exist, instead of blocking artifact creation on a future manifest.
- Retry transient Chromium profile-directory cleanup races in Electron integration fixtures.

## [1.9.9] - 2026-08-28

### Added

- Add a focused Docker/Xvfb Playwright command for fast file- or test-level regression feedback while keeping the full Docker suite as the delivery gate.
- Add a portable Hronaut Agent Skill for safe workspace creation, semantic browser interaction, and human handoff across skill-aware coding clients.

### Changed

- Move the page-tools and developer-panel presentation layer out of `App.vue` while preserving its controller-owned panel models and imperative handles.

### Fixed

- Keep the native Pick Element action from starting a hidden website picker behind command-palette, workspace, credential, Help, and Settings modals.
- Preserve newer human tab selections while MCP wakes a sleeping selection target, and close sleeping MCP tabs without reloading them first.
- Attribute MCP activity to the validated tab in the requested workspace, including while an omitted-target command wakes a sleeping tab.
- Keep the native Command Palette action from opening behind workspace and credential modals, so the visible dialog remains authoritative for Escape and focus handling.
- Preserve the existing browser session when Hronaut receives a quit request before cold-start tab restoration begins, instead of flushing an uninitialized empty model over `tabs.json`.
- Keep detached tool-panel switches exclusive, preserve newer user selections and close actions over queued native presentations, and keep automatic refresh bookkeeping from cancelling a newer native request.
- Wait for sleeping tabs to wake successfully before presenting them from tray and MCP attention actions, preserving the current visible tab when restoration fails.

## [1.9.8] - 2026-08-28

### Fixed

- Keep a focused address-bar selection authoritative while an earlier navigation commits, so rapid consecutive searches cannot append the new query to a redirected page URL.
- Keep Hronaut Home controls interactive while the global website-tab interaction lock is enabled.

## [1.9.7] - 2026-08-28

### Changed

- Move Downloads, Bookmarks, and History panel rendering out of `App.vue` into a focused browser-collections layer while preserving controller-owned panel refs and models.
- Consolidate active-tab presentation, origin-scoped credential filling, emulation labels, and detached-panel state behind a focused feature controller, keeping `App.vue` composition-focused.
- Extract active-tab derivation, diagnostic-log preservation, and MCP tab-activity composition from `App.vue` into a focused runtime feature controller.
- Extract full-modal state, shell geometry, and competing-overlay coordination from `App.vue` into a focused layout feature controller.
- Extract shell appearance, custom title-bar, detached-panel, tab-rail, and panel-dock presentation composition from `App.vue` into a focused feature controller.
- Extract startup task aggregation, bounded recovery, and coordinated teardown from `App.vue` into a focused feature controller.
- Update the embedded accessibility and performance audit engines to axe-core 4.13.0 and web-vitals 6.2.1.

### Fixed

- Persist profile state through one exclusive randomized atomic-file writer, preventing predictable temp-file symlinks from redirecting credentials, license data, tabs, settings, permissions, history, bookmarks, or window-state writes onto unrelated user files.
- Prefix Windows reserved device names suggested by websites before allocating download paths, while preserving normal filenames and collision-safe numbering.
- Search scheme-less email-shaped address-bar input instead of interpreting it as URL credentials, while preserving `@` characters in valid URL paths.
- Reject Windows reserved device names for requested PDF and sanitized HAR exports, and prefix title-derived reserved names so generated files remain portable across supported platforms.
- Bind native website-permission prompts to the exact requesting frame, preserving valid cross-origin iframe grants while rejecting late decisions after frame or tab navigation and destruction.
- Strip embedded HTTP credentials from bookmark and visit-history fallback titles, and repair existing credential-bearing history records instead of dropping them.
- Keep MCP download history, save paths, cancellation, and clearing isolated to the agent workspace that created each download.
- Strip embedded HTTP credentials from active and archived tab URLs before persistence, and repair credential-bearing profile state during startup.
- Recover from malformed profile MCP token files by generating one new owner-only token instead of leaving Hronaut running without a window or MCP listener.
- Keep simultaneous same-named website downloads in distinct collision-safe files instead of silently overwriting one response.

## [1.9.6] - 2026-08-28

### Added

- Add localized, profile-aware Zed setup to Hronaut Home with its remote `context_servers` schema, explicit non-OAuth marker for unprotected profiles, and live status verification.
- Add localized, profile-aware Devin Local setup to Hronaut Home with current user-scoped configuration, owner-token file interpolation, and connection verification commands.
- Add localized, profile-aware JetBrains Junie setup to Hronaut Home using the user-level MCP configuration shared by Junie CLI and JetBrains IDEs.
- Add localized, profile-aware Kilo Code setup to Hronaut Home with trusted token-file references and a connection verification command.
- Add localized, profile-aware Cline setup to Hronaut Home with explicit Streamable HTTP configuration, authentication-aware headers, approval-safe defaults, and a connection verification command.

### Changed

- Extract workspace-editor visibility and create, edit, and close routing from `App.vue` into a focused shell controller.
- Refresh patch-level application dependencies and expand release/setup-feedback client discoverability for current MCP clients.
- Extract app-level keyboard surface priority and shortcut composition from `App.vue` into a focused feature controller.
- Extract application command-palette routing from `App.vue` into a focused feature controller.
- Extract site controls, storage, privacy, and settings navigation composition from `App.vue` into a focused feature controller.
- Extract responsive-preview and environment-emulation composition from `App.vue` into a focused feature controller.
- Extract Downloads, Bookmarks, and History composition from `App.vue` into a focused browser-collections feature controller.

### Fixed

- Accept the case-insensitive HTTP `Bearer` authentication scheme used by standards-compliant MCP clients.
- Recover with safe defaults when profile persistence files contain a valid JSON value with the wrong shape instead of failing Hronaut startup.
- Make a first-instance `--quit` request exit cleanly instead of launching a new Hronaut window and MCP listener.
- Keep launch-only MCP port overrides separate from saved preferences so unrelated settings changes cannot persist the temporary port.
- Ignore unchanged MCP port submissions while the healthy listener is already running, while still allowing same-port recovery after a listener failure.
- Make concurrent first-start MCP token loads converge on one atomically published owner-only token without temporary-file collisions or token replacement.
- Include IPv6 cookie-only sites in browsing-data inventories without producing double-bracketed invalid origins.
- Persist the anonymous commercial-license installation identity on first load so activation device names remain stable across restarts.

## [1.9.5] - 2026-08-27

### Changed

- Extract panel registration, transient-panel coordination, detached-window synchronization, and developer-panel actions from `App.vue` into a focused feature controller.
- Extract page capture, export, diagnostics, and page-tools presentation composition from `App.vue` into a focused feature controller.
- Update Electron 42 to 42.10.1 for upstream window, Wayland, shutdown, printing, and renderer reliability fixes while the Electron 43+ migration remains blocked upstream.

### Fixed

- Release failed detached-panel windows and clear their runtime owner so a later detach request can retry after a renderer load failure.
- Remove malformed, duplicate, unsafe, expired, and overflow bookmark, credential, permission, and visit-history records from the persisted profile during startup repair instead of leaving filtered private data on disk.
- Strip embedded usernames and passwords from HTTP(S) bookmark URLs before storing them.

## [1.9.4] - 2026-08-27

### Changed

- Move settings, update, MCP, license, privacy, permission, credential, download, performance, and search feature composition out of `App.vue` into a focused controller.

### Fixed

- Keep replacement MCP listeners paused while port or reset settings are staging, then apply the latest pause and authentication state atomically at cutover.
- Generate Gemini CLI Streamable HTTP setup with its documented `httpUrl` schema so copied Hronaut Home configuration connects successfully.

## [1.9.3] - 2026-08-27

### Changed

- Document the release-synchronized Scoop command for installing the verified Windows x64 portable build and Start Menu shortcut.

### Fixed

- Keep MCP paused until password decryption and page injection finish, even when the user requests Resume during the fill.
- Keep MCP paused for the full browsing-data cleanup and preserve newer user or credential-fill pause intent when cleanup finishes.
- Complete renderer teardown even when one native listener or controller disposer throws, preventing later IPC subscriptions, timers, and shell resources from surviving an unmount.
- Roll back earlier native event subscriptions when a later subscription fails during renderer startup, preventing duplicate or orphaned IPC listeners after a retry.
- Roll back partially attached Downloads, Bookmarks, and History listeners when collection startup fails, allowing a clean retry without leaked or permanently missing updates.
- Fully tear down address-suggestion watchers and native overlay listeners after failed setup or shell disposal so queued work cannot reopen the overlay or navigate a page afterward.
- Roll back live MCP activity subscriptions when tab tracking cannot start and always clear agent badges, request state, and linger timers even if native listener teardown fails.
- Preserve and report the real update-service failure when listener cleanup also fails, and always clear pending update UI operations during teardown.
- Preserve MCP and commercial-license source errors through listener cleanup failures, and clear their pending UI feedback before teardown completes.
- Roll back partial title-bar listener setup and always remove remaining geometry listeners and safe-area styles when one cleanup fails.

## [1.9.2] - 2026-08-27

### Fixed

- Ignore late shell notifications after renderer teardown so delayed clipboard or browser-action failures cannot recreate toast state and timers after the app has unmounted.
- Serialize Hronaut Home status polling so a slow local MCP response cannot create overlapping requests, starve dashboard updates as stale, or accumulate pending work.
- Generate PowerShell-safe authenticated Codex and Claude Code setup commands on Windows, including token paths with spaces or apostrophes.

## [1.9.1] - 2026-08-27

### Changed

- Move panel-dock preference validation and persistence out of `App.vue` into a focused controller shared by shell layout behavior.

### Fixed

- Always release Chromium's native pointer when an element or coordinate drag fails mid-movement so later human and agent input cannot remain stuck in a pressed state.
- Keep Hronaut usable when local layout preference storage cannot be read or written, falling back to safe panel sizes and preserving live dock and workspace-collapse actions.

## [1.9.0] - 2026-08-27

### Added

- Show copy-ready connection verification commands for Codex and Claude Code on Hronaut Home, matching the existing OpenCode and Gemini CLI guidance.
- Advertise Hronaut's persistent-workspace, semantic-inspection, and human-handoff workflow through MCP server instructions during client initialization.
- Let agents hover bounded viewport coordinates to reveal tooltips and hover states on canvas, WebGL, maps, remote desktops, and other visual-only surfaces.
- Let agents drag between bounded viewport coordinates for canvas, maps, custom controls, remote desktops, and other pixel-precise targets.
- Add first-class Gemini CLI setup, authentication-aware configuration, and connection verification to Hronaut Home.
- Add a localized, copy-ready first-success task to Hronaut Home so a newly connected agent can prove isolated workspace creation, navigation, and semantic inspection immediately.

### Changed

- Move renderer startup, window-listener wiring, and idempotent resource disposal out of `App.vue` into a focused lifecycle controller.
- Move bookmark and history entry navigation out of `App.vue` into the existing browser-collections shell controller.
- Move guarded, serialized Chromium Developer Tools toggles out of `App.vue` into the browser-tab action controller.
- Move site and update settings-entry policy out of `App.vue` into a focused navigation controller.

### Fixed

- Preserve keyboard focus when switching Hronaut Home setup guides and expose the selected client as an accessible pressed button.
- Close About before opening Commercial license settings so the two modal surfaces never stack.
- Keep Find cleanup running when a competing shell action throws synchronously.
- Make the complete horizontal “Workspace” action, including its visible label, clickable instead of limiting its title-bar hit target to the plus icon.
- Keep a horizontal-only `browser_scroll` action from also applying the default vertical scroll distance.
- Prevent an older bookmark or history navigation from closing a panel that the user reopened while that navigation was still pending.
- Clear stale Downloads actions when the panel is closed so an older reveal, cancel, or cleanup cannot lock or report errors in a reopened panel.
- Keep an externally reopened Downloads panel visible when an older refresh fails after another shell action or download event changed its visibility.
- Prevent queued Network refresh and request-condition actions from running inside a panel that was closed and reopened by newer shell coordination.
- Keep diagnostic “Copied” feedback scoped to the current page and restart its confirmation timeout when the same report is copied again.
- Keep Console, Network, Site Storage, and MCP endpoint copy confirmations scoped to the latest clipboard action and current context, with full confirmation time after repeated copies.
- Keep Hronaut Home on the newest status response and prevent repeated or guide-switched setup copies from clearing, sticking, or showing stale feedback.

## [1.8.0] - 2026-08-27

### Added

- Let agents wait for full or same-document navigation to reach a wildcard URL pattern, with prompt tab-close cancellation and redacted matched URLs.
- Let agents wait for a snapshot ref or CSS selector to become attached, detached, visible, or hidden without brittle JavaScript polling.
- Let agents single- or double-click bounded viewport coordinates for canvas, WebGL, maps, remote desktops, and other visual-only surfaces without weakening the preferred semantic-ref workflow.

### Changed

- Move Home navigation, last-website tracking, and competing-surface cleanup out of `App.vue` into a focused controller.
- Left-align Home and the title/tab cluster in horizontal mode, and align the vertical rail title to its left edge while preserving native window-control safe areas.
- Move shell-wide browser, startup, search, settings, and clipboard feedback out of `App.vue` into a focused controller.

### Fixed

- Prevent an already-finished page from timing out when loading stops between `browser_wait`'s state check and lifecycle-listener registration.
- Honor accept and dismiss consistently for alerts, confirmations, and prompts opened by agent clicks without racing another dialog handler.
- Keep hidden-tab screenshots, PDF exports, and visual comparisons reliable when Chromium renders the offscreen surface but omits its first presentation callback under load.

## [1.7.0] - 2026-08-26

### Added

- Add an all-platform, restart-required “Use system title bar” fallback for desktop environments where compact window controls are unreliable.
- Add Ctrl/Cmd+1–8 direct website-tab selection and Ctrl/Cmd+9 last-tab selection for crowded horizontal and vertical tab layouts.

### Changed

- Replace the redundant main-window title row with a native-controls overlay: horizontal tabs, the vertical navigation row, and Home now provide compact drag surfaces with theme-matched controls.
- Keep the vertical tab rail in its own left column while navigation and address controls use only the right content column.
- Publish the verified Windows portable checksum into the Scoop manifest after each release, then automatically dispatch full CI and the Windows install/reinstall smoke.

### Fixed

- Match native tab-menu directions to the selected layout: vertical rails now say “Move Tab Up,” “Move Tab Down,” and “Close Tabs Below” instead of describing horizontal movement.
- Keep “Close Other Tabs,” “Close Tabs to the Right,” and “Close Duplicate Tabs” inside the selected tab’s workspace so cleanup cannot remove unrelated workspace tabs.
- Show authoritative success or failure feedback after a human PDF export, including write errors that occur after Page Tools closes.
- Keep every tab, address input, toolbar action, and menu control explicitly non-draggable, preserve bare-Alt access to the native application menu, and reserve left- or right-side window-control safe areas at narrow widths and scaled displays.
- Keep the selected crowded tab fully reachable when the window or title-bar safe area changes, including compact horizontal layouts.
- Keep MCP user-attention requests active when an agent shows or focuses Hronaut, clearing them only after real human input.
- Keep Site Storage controls locked while a write, delete, or clear is pending so rapid actions cannot overlap, show stale entries, or discard a newer edit draft.
- Reset both Memory Saver preferences in one persisted transaction so a write failure cannot leave only half of the defaults applied.
- Reset MCP authentication and its listener port as one main-process transaction so a busy default port cannot leave authentication disabled on the previous listener.

## [1.6.1] - 2026-08-26

### Added

### Changed

- Move browser navigation, address, find, zoom, and bookmark controls out of `App.vue` into a focused component.
- Move website interaction-lock, split-view, capture, picker, and page-tools controls out of `App.vue` into a focused component.
- Move docked-panel resize presentation and input events out of `App.vue` into a focused accessible component.

### Fixed

- Retry transient renderer service startup failures without requiring an application restart, while keeping retries bounded and reporting recovery.
- Apply rapid repeated mute and interaction-lock toggles in order against the latest browser state instead of losing the second user action to a stale renderer snapshot.
- Prevent an element picker from starting while a viewport or full-page screenshot is still capturing and writing to the clipboard.
- Keep the latest Settings change authoritative when concurrent responses settle in request order, including full Appearance resets and language snapshots.
- Keep the latest successful browser action authoritative when concurrent responses settle in request order, preventing rapid tab selections from reverting while retaining a successful fallback if a newer action fails.

## [1.6.0] - 2026-08-26

### Added

- Add Midnight and Sepia everyday themes plus Matrix, Machine, and Galactic cinematic themes, with matching previews, native control color schemes, address suggestions, localization, and reduced-motion-safe effects.

### Changed

- Split the renderer's global stylesheet into ordered token, base, shell, tool, collection, dialog, settings, and docking modules, and colocate toast presentation with its component.
- Move detached-panel query parsing, labels, and window-title presentation out of `App.vue` into a focused controller.

### Fixed

## [1.5.3] - 2026-08-26

### Added

- Add a zero-cost Windows Scoop package smoke test that builds the portable app locally, verifies its shortcut and loopback MCP runtime, preserves external AppData across uninstall/reinstall, and avoids consuming public release-download counts.

### Changed

- Move Help and support shell orchestration out of `App.vue` into a focused controller.
- Verify after every published release that `hronaut.dev` resolves the new version and every platform download.
- Move detached-panel refresh dispatch out of `App.vue` into a focused, exhaustively tested controller.
- Reset all Appearance preferences in one authoritative transaction and prevent conflicting settings edits while a reset is pending.
- Move Settings reset routing and Appearance defaults out of `App.vue` into a focused controller.
- Move Privacy Settings open, refresh, and search-reset lifecycle ownership out of `App.vue` into its focused shell controller.
- Move update-notification visibility and auto-dismiss timing out of `App.vue` into a focused lifecycle controller.
- Move locale-aware shell formatting out of `App.vue` into a focused reactive composable.
- Use 100% as the default interface scale for fresh profiles and Appearance resets while preserving an existing explicit scale choice.

### Fixed

- Report a failed native GitHub Repository menu action in the shell instead of only logging it.
- Report failed Help and support link navigation instead of silently closing the dialog.
- Keep committed language changes authoritative when the follow-up Home refresh fails.
- Keep committed MCP authentication changes authoritative when the follow-up Home refresh fails.
- Make tab mute and close actions keyboard-operable from the focused tab and remove invalid nested button semantics.
- Keep completed workspace storage transfers authoritative when the follow-up workspace refresh fails, and block duplicate transfers until that refresh settles.
- Keep a tab context update from canceling a newer detached-panel request, and suppress refresh failures from panels that have already been superseded.
- Reset the interface language to the system default with the rest of the Appearance preferences.
- Keep completed browsing-data clears authoritative when the follow-up website inventory refresh fails, instead of presenting the destructive clear as failed.
- Reveal the selected tab after startup when its workspace had previously been collapsed, while preserving collapse state for unrelated workspaces.
- Give workspace tabs valid tab-list semantics, keep Settings landmarks valid, and raise light-theme secondary text contrast to WCAG AA across browser controls and Settings.
- Keep crowded-tab scroll buttons in reserved space instead of covering workspace names, tab titles, and the selected-tab marker.
- Open scheme-less localhost and IP loopback development addresses over HTTP instead of forcing them through HTTPS and producing a TLS failure.

## [1.5.2] - 2026-08-25

### Added

- Show OpenCode's `opencode mcp list` connection check directly beside its Hronaut Home setup.

### Changed

- Make the selected tab unmistakable with a persistent accent marker and stronger active surface, including the collapsed vertical rail.
- Move the complete tab and application-action chrome into the left rail when tabs are placed on the left, leaving only the navigation and address toolbar across the top.

### Fixed

- Open commercial-license pricing directly in the system browser and send license API requests to the canonical domain without a redirect that can rewrite POST requests.
- Remove vertical tab overflow controls once the remaining tabs fit the full rail again.
- Keep the selected tab immediately visible when switching a crowded tab strip from the top to the left rail.

## [1.5.1] - 2026-08-25

### Added

- Let an unpinned vertical tab rail collapse to favicon width and temporarily expand for pointer or keyboard interaction.

### Changed

- Move localized keyboard-shortcut presentation out of `App.vue` into the Help controller.

### Fixed

- Keep crowded vertical tabs clear of the fixed previous/next scroll controls.
- Preserve every rapid next/previous-tab shortcut by queueing relative selections against the latest active tab.
- Wait for Electron to finish opening Developer Tools before allowing debugger-backed browser actions to continue.

## [1.5.0] - 2026-08-25

### Added

- Add a persisted top/left tab position setting with a scrollable vertical rail for crowded sessions.
- Add a workspace context action that sleeps only eligible background tabs while preserving active, pinned, busy, and unsaved-form tabs.

### Changed

- Move browser tab mutation and action-specific error policy out of `App.vue` into a focused controller.
- Move Console and Network panel shell orchestration out of `App.vue` into a focused controller.

### Fixed

- Keep a partially visible active tab in view when earlier crowded-strip items expand, while still respecting deliberate scrolling away from it.
- Prevented rapid detached Page Tools switches from refreshing a panel that was already superseded before rendering.
- Keep the active tab visible when earlier pinned tabs or workspace labels expand in a crowded strip, without overriding deliberate tab-strip scrolling.
- Cancel a queued Network refresh when the panel is closed again before it finishes opening.

## [1.4.5] - 2026-08-25

### Changed

- Move global shell keyboard, modal priority, and Escape-surface routing out of `App.vue` into a focused controller.
- Move saved-password fill and account-picker orchestration out of `App.vue` into a focused controller.

### Fixed

- Keep command palettes, dialogs, and tool panels open when Escape belongs to an active IME composition.
- Cancel a pending credential fill when the user changes tabs or its page navigates or reloads, including same-origin pages, instead of filling a stale background document.
- Keep IME candidate navigation and confirmation inside address, command, tab-search, and credential inputs instead of moving, running, filling, or closing shell results.

## [1.4.4] - 2026-08-25

### Changed

- Split active-tab context transitions and detached-panel refresh coordination out of `App.vue` into focused controllers.
- Move shell overlay exclusivity, relayout, and native address-overlay coordination out of `App.vue` into a focused controller.

### Fixed

- Close crowded tabs with the familiar middle-click gesture without activating the page or bypassing the global interaction lock.
- Reset docked diagnostic panels when the current page reloads at the same URL so stale Network and Console evidence is not left visible.
- Keep an active tab visible when its workspace changes, and recompute crowded-tab overflow after tabs move into collapsed workspaces.
- Keep the active tab visible when a crowded tab strip becomes narrower after a window or toolbar resize.
- Close every competing docked tool panel when Site Controls, Site Storage, Bookmarks, or another shell overlay opens.
- Ignore stale detached-panel refresh failures after a newer tab context or window teardown.

## [1.4.3] - 2026-08-25

### Added

- Add workspace-aware Left/Right/Home/End keyboard navigation across visible tabs, with manual Enter/Space activation so browsing tab labels does not wake or switch pages.

### Changed

- Split address-focus and new-tab shell orchestration out of `App.vue` into focused navigation controllers.
- Split Site Storage shell orchestration out of `App.vue` into a focused controller.

### Fixed

- Prevent delayed shortcut or workspace tab creation from stealing address focus after a newer tab selection.
- Reject cross-workspace tab drag targets before showing a drop indicator or attempting an invalid reorder.
- Suppress obsolete Site Storage refresh failures after the panel closes or resets for a newer tab.

## [1.4.2] - 2026-08-25

### Fixed

- Keep crowded tab strips navigable with visible overflow controls, horizontal mouse-wheel scrolling, and automatic active-tab reveal.

## [1.4.1] - 2026-08-25

### Fixed

- Make `browser_press` dispatch modifier combinations and printable characters correctly instead of sending chord text as an invalid literal key.

## [1.4.0] - 2026-08-24

### Added

- Let `browser_wait` accept up to 20 candidate texts and resolve with the first visible match for workflows with multiple possible outcomes.
- Let `browser_click` dispatch Chromium's native double-click sequence for controls that require two clicks or a `dblclick` event.

### Changed

- Split Find-in-page shell orchestration out of `App.vue` into a focused controller.
- Split Tab Search shell orchestration out of `App.vue` into a focused controller.
- Split Zoom shell orchestration out of `App.vue` into a focused controller.

### Fixed

- Close the Split View menu and other competing surfaces when Find-in-page opens instead of stacking controls over the page.
- Close the Split View menu and other competing surfaces when Tab Search opens instead of stacking side panels over the page.
- Close the Split View menu and other competing surfaces when Zoom opens instead of stacking controls over the page.
- Fail `textGone` waits when the renderer cannot verify page text before the deadline instead of reporting unobserved absence as success.
- Reject `browser_click` prompt text unless the same call explicitly accepts the prompt, preventing an accidental blocking native dialog.

## [1.3.0] - 2026-08-24

### Added

- Add `textGone` to `browser_wait` for bounded waits until rendered page text disappears.

### Changed

- Split shared transient-panel closing policy out of `App.vue` into a focused controller.
- Split Split View menu shell orchestration out of `App.vue` into a focused controller.

### Fixed

- Close Find-in-page immediately when Page Tools or another transient panel opens, while completing browser-side Find cleanup in the background.
- Close Find-in-page when the Split View menu opens instead of stacking both controls over the page.

## [1.2.2] - 2026-08-24

### Changed

- Split Privacy Settings shell orchestration out of `App.vue` into a focused controller.
- Start Home, address-focus, and Zoom actions before awaiting Find-in-page cleanup through a shared transition controller.
- Retain the first failed Playwright Electron trace in CI without enabling retries, extract diagnostics from the disposable Docker container, and upload them for seven days.

### Fixed

- Open Privacy Settings immediately while Find-in-page cleanup finishes, and keep a newer close, section change, or Privacy request authoritative over delayed cleanup results.
- Prevent delayed Find-in-page cleanup from opening Home after a newer tab selection.

## [1.2.1] - 2026-08-24

### Added

- Add verified OpenCode MCP setup to Hronaut Home, the README, and the public setup guide, including global/project paths and connection diagnostics.

### Changed

- Split browser-collection panel orchestration out of `App.vue` into a focused controller.
- Split Site Controls shell orchestration out of `App.vue` into a focused controller.

### Fixed

- Keep the newest Downloads, Bookmarks, and History request authoritative, and prevent a late Downloads refresh from reopening or displacing a newer panel choice.
- Prevent a delayed Find-in-page cleanup from opening Site Controls underneath a newer Settings surface.
- Generate authenticated OpenCode headers with its token-file substitution instead of asking people to paste the owner token into JSON.
- Show the Hronaut “H” mark on Home instead of the stale pre-rename “B”.
- Document the canonical Cloudflare Pages storefront repository instead of a nonexistent GitHub Pages workflow in the desktop repository.

## [1.2.0] - 2026-08-24

### Added

- Add `browser_generate_locator`, which turns a snapshot ref or CSS selector into a unique Playwright locator while excluding form values and page source.
- Cover semantic, test-ID, CSS-fallback, escaping, and privacy edge cases with unit and real-Electron Docker regression tests.

### Changed

- Split command-palette shell orchestration and exhaustive command dispatch out of `App.vue` into a focused controller.
- Update the Home and public website catalog to advertise all 65 MCP tools and the locator-generation workflow.

## [1.1.1] - 2026-08-24

### Fixed

- Open **Buy commercial license** in the operating system's default browser instead of creating a Hronaut tab.

## [1.1.0] - 2026-08-24

### Added

- Add `browser_find`, a bounded literal search over Hronaut's sanitized semantic page snapshot that returns compact matching snippets and refs.
- Cover extracted browser-shell components, compact snapshot search, release workflow contracts, and the new MCP capability with unit and real-Electron regression tests.

### Changed

- Split the address and site-controls row, recoverable page-problem bar, and detached-panel empty state out of the renderer root component.
- Require lint, unit tests, production builds, dependency audits, and the Docker Electron suite before release package builds can start.

### Fixed

- Keep the Home dashboard and public website MCP tool counts derived from or tested against the live server catalog.
- Preserve source offsets for case-insensitive snapshot matches whose Unicode case folding changes string length.

## [1.0.0] - 2026-08-24

### Added

- Launch Hronaut 1.0.0: a visible, persistent local browser and QA workspace controlled through MCP.
- Publish Hronaut under the PolyForm Noncommercial License 1.0.0 with a separate paid commercial subscription license.

### Changed

- Establish the Hronaut release, update, package, executable, URL-scheme, profile, and environment-variable identities.
- Move the canonical source and release feed to `github.com/hronaut/hronaut`.
