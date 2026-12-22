# Hronaut

Hronaut is a visible, multi-tab Electron browser that exposes its live tabs to AI clients through MCP. It is deliberately not headless and is not tied to the lifetime of an AI session.

Hronaut is source-available under the [Subscription and Trial License](LICENSE). All users need a paid subscription after one 10-day trial from the first agent tool call: $4/month or $24/year per named user (50% off $48), with three devices per seat. Earlier releases retain their original terms.

For supported platforms, connection prerequisites, workspace recovery, client
replacement, support routes, and the product's identity boundary, use the
canonical [Support, recovery, and exit path](docs/SUPPORT_RECOVERY.md).

Project home: https://github.com/hronaut/hronaut

## Use the browser

- [Set up and update](docs/reference/setup.md): run Hronaut, connect an MCP client, change its port, and keep it up to date.
- [The window and Home](docs/reference/window-and-home.md): appearance, language, the toolbar, Home, following agents, and full-page view.
- [Getting around](docs/reference/getting-around.md): addresses, search, commands, keyboard shortcuts, and page menus.
- [Tabs and workspaces](docs/reference/tabs-and-workspaces.md): workspaces, tabs, split view, the rail, and what tabs use.
- [Saved data](docs/reference/saved-data.md): what a profile keeps, passwords, bookmarks, history, downloads, and clearing data.
- [Safety and permissions](docs/reference/safety-and-permissions.md): pausing agents, input locks, website permissions and sign-ins, DNS, and the security model.
- [Page tools](docs/reference/page-tools.md): the tools a person opens on a page.
- [Video recorder](docs/reference/video.md): record, edit, and export a walkthrough of a page.
- [Repro recorder](docs/reference/repro.md): turning what a person does into steps and a Playwright test.

## MCP tools

- [MCP tools](docs/reference/mcp-tools.md): what every tool shares, the list of tools, and reading tabs.
- [Workspaces for agents](docs/reference/mcp-workspaces.md): creating workspaces, their tabs and isolation, and news from other tabs.
- [Agents and people](docs/reference/mcp-people.md): asking a person, comments, decisions, and who holds a page.
- [Snapshots](docs/reference/mcp-snapshots.md): reading a page as text with refs, finding in it, and comparing captures.
- [Input](docs/reference/mcp-input.md): clicking, typing, keys, touch, files, dialogs, and waiting.
- [Elements](docs/reference/mcp-elements.md): inspecting one element, its state, styles, and a locator for it.
- [Screenshots and saved files](docs/reference/mcp-captures.md): screenshots, frame streams, saved captures, and copied downloads.
- [Site data](docs/reference/mcp-storage.md): storage, cookies, databases, and offline apps.
- [Network](docs/reference/mcp-network.md): requests, waiting for them, and mocked or throttled responses.
- [Console, issues and audits](docs/reference/mcp-diagnostics.md): console, issues, accessibility, performance, coverage, memory, and debug reports.
- [Page changes](docs/reference/mcp-changes.md): recording what changed on a page, its styles, announcements, and pictures.
- [Emulation](docs/reference/mcp-emulation.md): viewport, dates, passkeys, and the limits of an emulated environment.
- [Scripts and debugging](docs/reference/mcp-scripts.md): evaluating code, workers, logpoints, and tools a page provides.
- [Task records](docs/reference/task-records.md): task runs, action receipts, and incident packages.

## Work on Hronaut

- [Development](docs/reference/development.md): tests, the website, and releases.

## License and contributions

Hronaut uses the [Subscription and Trial License](LICENSE). Agent tools check access in the main process at admission and again before dispatch, including after asynchronous tab wake and review waits. Agent wallet requests also recheck before signing/broadcast after approval waits; manual wallet requests and confirmation of already-broadcast transactions remain available. Expiry prevents subsequent dispatch; it does not undo an already-dispatched effect or automatically retry it. The local trial survives restart and license deactivation; invalid persisted trial data fails closed. Offline paid access is limited to seven days after successful validation, or earlier stored subscription expiry. A validation stamped up to a day ahead of the clock still counts, so a clock that starts ahead at sign-in and is set back by the network afterwards does not end access. Manual browsing and composition, recovery, export, deletion, and license management remain available. Once access has ended, a card under the toolbar asks for a license, at launch or as soon as access ends: it names what is kept and the price, and offers a user-initiated purchase link to https://hronaut.dev/#pricing, **Enter license key** and **Not now**. After a paid license ended, **License settings** replaces **Enter license key** and comes first, since a grant past its offline limit only needs checking again. The card never opens a browser automatically, and Hronaut asks nothing during the trial. **Not now** closes the card until the next launch, or until access returns and later ends again, and leaves a red **License needed** reminder in the top bar that opens License settings and takes the focus Not now had. With the tab rail the reminder sits in the rail's footer, which a collapsed rail shows only when it is revealed. Main publishes elapsed expiry at the stored trial, subscription or offline-grace boundary, with a one-minute clock-change fallback; provider refresh remains hourly. Renewing or refreshing a valid grant clears the card and the reminder and unlocks the same MCP session. Local enforcement cannot prevent a modified source build or deliberate profile deletion; those actions do not grant a new trial under the license. Bundled dependencies retain their own terms as documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Bug reports, documentation suggestions, and private security reports are welcome. Code contributions remain paused until a contributor agreement supplies the relicensing rights required by the dual-license model; see [CONTRIBUTING.md](CONTRIBUTING.md).
