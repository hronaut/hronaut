# Set up and update

Run Hronaut, connect an MCP client, change its port, and keep it up to date. Part of the [Hronaut reference](../../REFERENCE.md).

## Run

Requirements: Node.js 22+ and a graphical Linux, macOS, or Windows session.

```bash
npm install
npm run dev
```

Development runs use a persistent `hronaut-dev` profile. This keeps development cookies, tabs, storage, and window state across restarts while avoiding the single-instance lock and profile of an installed Hronaut build. If an older window appears after upgrading the source, quit it from **Hronaut → Quit** once instead of only closing the window.

For the built application:

```bash
npm run build
npm start
```

To ask an already running development instance to flush its profile and quit cleanly:

```bash
node_modules/.bin/electron . --quit
```

The MCP endpoint is available while the app is running:

```text
http://127.0.0.1:47812/mcp
```

Health check:

```bash
curl http://127.0.0.1:47812/healthz
```

The authenticated health response includes the same bounded `readiness` report shown on Home. A healthy listener or a successful direct `initialize` / `tools/list` request proves only the Hronaut side of the connection. It does not prove that the active custom-agent host exposed those tools to the current task. Verify the tool inventory inside that active client, paste it into Home for a local comparison, then invoke `browser_status` or `browser_snapshot` once in a task-owned workspace. Hronaut reports unavailable host-side evidence as `client_visibility_unknown`; it never upgrades listener health into `client_tools_verified`. The report contains typed states, aggregate counts, bounded tool names, and timestamps, without client/session identifiers, configuration paths, tokens, raw errors, tool arguments, URLs, or page content.

Run reachability checks from the environment that actually launches the MCP client. A WSL distribution, container or Dev Container, local VM, Remote SSH session, and hosted runner can each have a different `127.0.0.1` from the Hronaut desktop process. The canonical [client topology guide](https://hronaut.dev/client-topology) separates `app_not_running`, `endpoint_unreachable_from_client_namespace`, `authentication_required`, `mcp_handshake_failed`, and `browser_not_ready`, then verifies the supported native same-host path with health, MCP discovery, and a harmless read of synthetic public content. For deliberate LAN access, enable **Allow connections from other computers** in **Settings → MCP security** and restart Hronaut. It binds all IPv4 interfaces with bearer authentication, on by default; use the desktop computer’s LAN IP and configured port in the remote client. Direct HTTP is unencrypted and intended only for trusted networks. **Reset to default** in **Settings → MCP security** turns remote access off from the next start, and turns authentication on at once if it was off, so a reset never opens Hronaut to your network.

Authentication is on for a new profile, so agents send the profile's token. A profile from an earlier version keeps the setting it saved, which was off unless you turned it on. While **Require MCP authentication** is on in Settings, the exact token path is shown on Hronaut Home. On Linux, the packaged default is `~/.config/hronaut/mcp-token`; development builds use `~/.config/hronaut-dev/mcp-token`. Hronaut creates one random token per profile and restricts the token file to the profile owner.

Trusted Settings can also create named capability credentials with a smaller tool preset and optional workspace, origin, exact-argument, expiry, and use limits. Exact argument constraints use `tool.argument.path=value` entries and can bind a credential to a tab, wallet, recipient, target, or payload field. Hronaut canonicalizes each value and persists only a domain-separated SHA-256 digest; the private value is used transiently during profile creation and authorization. Select an existing active capability as the parent to derive a delegated credential. Hronaut requires the child to be a strict subset of that parent, records the opaque parent profile, revision, and credential identifiers, and stores only credential and constraint digests. Every bounded child call consumes its own use budget and each bounded ancestor budget atomically. Parent rotation, editing, revocation, expiry, or exhaustion makes descendants inactive; reconnecting does not restore stale lineage. Derived profiles cannot be reparented through an edit, and their parent linkage remains visible in Settings. Creating a derived credential is a trusted local Settings action; browser pages and connected MCP clients cannot mint authority.

When a capability rejects a registered tool call, the MCP error gives a bounded human-readable reason and adds a machine-readable `policyDecision` object. The trace evaluates `grant`, `lineage`, `session`, `tool`, `action`, `operation-class`, `workspace`, `origin`, and `argument` in that fixed precedence order; it identifies the first denying rule and stable reason code, marks later rules as not evaluated, distinguishes missing from unrecognized operation classes, and distinguishes a direct credential from a delegated lineage. It includes the presented and active numeric session generations so stale context is diagnosable without exposing identity. The request summary includes only registered tool/action/category names and presence classifications, never configured origins, workspace IDs, profile names, credentials, selectors, prompts, constraint values or digests, or payloads. Permission, dispatch, and postcondition are separate fields: a pre-dispatch rejection has no effects, while a capability change detected after dispatch remains `OUTCOME_UNKNOWN` with possible effects and requires reconciliation. Every non-read tool has an explicit operation-class entry, and startup fails if a future tool is added without one instead of silently assigning a fallback category.

When action audit recording is active, each decision records whether the connection had full access or used a capability profile. Capability decisions include the bounded root-to-leaf profile IDs and revisions so a reviewer can verify delegation lineage. Decision and outcome observations also retain the privacy-safe exclusive-write lease mode, holder state, expiry, and only the current owner's opaque lease generation. A reviewer can therefore distinguish one continuous writer from a release, reconnect, expiry, or handoff without receiving a foreign generation or transport identity. Audit receipts never record bearer credentials, credential identifiers, profile scopes, cookies, tokens, page content, tool arguments, or MCP client/session identifiers.

## Connect an MCP client

Use a Streamable HTTP MCP configuration and start Hronaut before the client connects. A generic JSON configuration looks like:

```json
{
  "mcpServers": {
    "hronaut": {
      "url": "http://127.0.0.1:47812/mcp"
    }
  }
}
```

The exact schema depends on the MCP client; Hronaut Home includes separate current instructions for the major coding agents. Disconnecting or closing that client does not close Hronaut.

Tool availability must be checked in the active client or custom-agent context. A valid configuration file and a direct protocol probe can still coexist with a host policy that omits MCP tools. This verification remains entirely local: Hronaut defaults to loopback and requires an explicit Settings opt-in for LAN listeners and does not inspect or control another vendor's client.

Each GitHub release also publishes `hronaut-operator-manifest.json`. Its
`hronautVersion` matches that release, and its tool sets are generated from the
same runtime catalog Hronaut advertises to MCP clients. The manifest describes
local prerequisites, context invalidation, human takeover, bounded privacy
rules, and the `unsupported`, `blocked`, `unknown`,
`reconciliation_required`, and `verified` result states. Download it beside a
matching release with:

```bash
gh release download vVERSION --repo hronaut/hronaut --pattern hronaut-operator-manifest.json
```

A client flow reads the matching manifest, establishes the named workspace and
current browser context, makes a fresh bounded observation, requests or
dispatches the exact operation through the available MCP tool, and performs an
independent bounded read-back from the target system. Only that read-back can
support `verified`; a timeout or possible side effect remains `unknown` or
`reconciliation_required` before any retry. The manifest does not grant
authority, approve an operation, contain the live endpoint or credentials, or
replace current host policy.

Optional environment variables:

- `HRONAUT_MCP_PORT`: override the saved listen port for the current launch. Without the override, the port can be changed under **Settings → MCP security** and defaults to `47812` for new profiles.
- `HRONAUT_MCP_HOST`: loopback listen host, default `127.0.0.1`. Non-loopback values are rejected.
- `HRONAUT_MCP_TOKEN`: override the generated per-profile token with at least 32 URL-safe characters. While authentication is enabled, every MCP and health request must send `Authorization: Bearer <token>`.
- `HRONAUT_DISABLE_MCP_AUTH`: force the current launch to keep MCP authentication disabled even if the profile normally requires it. The setting can be changed immediately under **Settings → MCP security**, and **Reset to default** turns it on for this launch too when the profile has it saved off. This override does not change the remote-access setting. Anyone who can reach the listener can control the profile while authentication is off; enable authentication on computers where local processes are not equally trusted.
- `HRONAUT_USER_DATA_DIR`: use an alternate profile directory instead of the packaged or `hronaut-dev` default. This is primarily useful for isolated integration tests.
- `HRONAUT_DISABLE_AUTO_UPDATE`: set to `1` to disable update checks for the current launch.
- `HRONAUT_DOWNLOAD_DIR`: use this directory as the profile's default instead of the operating system's Downloads directory. A folder explicitly chosen in Settings takes precedence.

## Change the MCP port

Open **Settings → MCP security**, enter an available port from 1024 through 65535, and choose **Apply port**. Hronaut starts the replacement listener before stopping the old one; if the requested port is unavailable, the current MCP endpoint keeps running and the saved setting is unchanged. Connected clients must be updated to the new endpoint after a successful move.

If the listener cannot start because another app already uses its port, or the system refuses the port, Hronaut says so in plain words on Home, in the agent status button's popover, in **Settings → MCP security** and in the startup dialog, and looks for a free port up to 20 above it on the same host; when none of those is free (for example inside a port range Windows reserves), it offers a free port the operating system picks. Each of those places offers **Use port N**, which moves the listener there and saves it as the MCP port; only the port Hronaut offered is accepted, and two clicks at once make one move. If that port was taken in the meantime, every one of those places says so and offers the next free one (the startup dialog comes back with it); if the move fails for another reason, such as saving the setting, Hronaut says it could not switch and keeps the offer; if no port is free, it asks you to choose another port in Settings. The startup dialog closes by itself once the listener starts from Home or Settings. Update your coding agent with the new address afterwards (Home shows it, and **Set up Claude Code** offers to update Claude Code). The raw error stays available under **Details** on Home. When `HRONAUT_MCP_PORT` is set, it still decides the port at the next launch, so a move lasts for this session only. A failed **Apply port** while the listener is running keeps the current endpoint, as above.

## Updates

Automatic update checks are enabled by default. Packaged builds check the public GitHub release feed shortly after startup unless you disable **Check for updates on startup**. Hronaut never downloads an update silently: an in-app notification shows the available version and release notes, then asks you to **Download update** and **Install and restart**. On Linux, when your package manager replaces Hronaut while it runs, the next check restarts Hronaut into the installed version instead, after the same question about downloads in progress that **Install and restart** asks; if you keep downloading, the notification says the new version is installed, and **Try again** restarts Hronaut once they finish, or asks again while any are still in progress.

Open **What's new** from **Settings → Updates** or **Help → About Hronaut** to browse the complete published release history without leaving Hronaut. GitHub Releases is the source of truth: Hronaut fetches stable releases in bounded pages, sanitizes their notes before rendering, opens note links through trusted external navigation, and temporarily caches pages so an already viewed history remains available during a short GitHub outage. Use **View all on GitHub** when you want the canonical public release pages directly.

On Linux, Hronaut waits for the old single-instance process to finish its bounded profile and MCP shutdown before launching the newly installed DEB, RPM, or AppImage. This prevents an immediate second update prompt from the still-running old binary during consecutive releases.

You can also check manually from Settings, the Hronaut application menu, or the tray menu. Update preferences are stored in the persistent profile. Development builds do not contact the release feed; set `HRONAUT_DISABLE_AUTO_UPDATE=1` to disable checks for a packaged launch as well.

## Use graphics acceleration when available

**Settings → Performance → Graphics → Use graphics acceleration when available** lets Chromium draw pages and Hronaut's own windows with the graphics card, as Chrome's setting of the same name does. It is on by default. Turn it off when a graphics driver leaves parts of a window black or blank, or makes them flicker; pages may then scroll and play video less smoothly, and pages that draw 3D graphics with WebGL or WebGPU, such as maps, may draw slowly or not at all. Chromium takes the choice only when Hronaut starts, so a change is saved at once and applies at the next start, and until then the row says **Restart Hronaut to apply this change.** with **Restart** beside it, as Chrome's **Relaunch**: like Quit, it first asks, as **Restart Hronaut?**, before cancelling downloads in progress, then starts Hronaut again with the same command-line switches, except those about one run such as `--disable-gpu`, and its tabs restored. **Use system title bar** in Appearance, which also applies at the next start, has the same **Restart**. Hronaut reads it from the profile's `settings.json` before Electron is ready; a missing or unreadable file keeps it on. **Reset to default** for Performance turns it back on, also from the next start. If a window stays so black that you cannot reach Settings, quit Hronaut and start it once with Chromium's own switch, as for Chrome: `hronaut --disable-gpu`. That run draws without the graphics card, and Settings counts it as one without it, so you can turn the setting off for good.

## Get help from the application menu

Use the native **Help** menu beside Hronaut, Edit, and View below the window title. It follows Textonom's familiar structure: Keyboard Shortcuts, About Hronaut, Support Hronaut, GitHub Repository, and Check for Updates. Because the menu is owned by the operating system rather than drawn inside the browser toolbar, it remains visible above Home, websites, and native page views on every tab. On macOS the menus have a Mac app's own items, as in Chrome there: the Hronaut menu starts with **About Hronaut** and **Settings…** (**Cmd+,**) and has **Services**, **Hide Hronaut** (**Cmd+H**), **Hide Others** (**Cmd+Option+H**) and **Show All** before **Quit**; the Edit menu also has **Paste and Match Style** (**Cmd+Option+Shift+V**) and **Delete**; a **Window** menu before Help has **Minimize** (**Cmd+M**), **Zoom**, **Bring All to Front** and the open windows; and Help, which then leaves About to the Hronaut menu, has the system's search of the menus.
