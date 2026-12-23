# Runtime ownership after the architecture review

The first staged extraction is complete around page metadata, Home delivery, and
workspace archive/restore transitions. These boundaries are intentionally narrower
than the entire browser runtime.

- Startup runs in stages, each starting from what the one before finished, so no service is created with a dependency
  that is not there yet. `main/index.ts` does what must happen before Electron is ready and then runs the stages:
  `openSettings` reads the settings; `main/startup/open-profile.ts` checks the saved workspaces' metadata, alone, and
  then reads the rest of the profile; `main/startup/create-runtime.ts` creates the window, the browser and every service
  around them in one turn of the event loop, with the browser's options in `main/startup/browser-options.ts`;
  `main/startup/open-workspaces.ts` loads the shell and restores the workspaces; then the tray, the MCP listener, the
  update check and license refreshes start. The services and the browser need each other, so `createRuntime` gives them
  `tabs()`, which answers with the browser created at its end; it is never null. What stays nullable is late by nature:
  the password store and the wallets wait for the operating system's secure storage, the MCP listener stops and starts,
  and windows close. A quit before `createRuntime` has nothing to release.
- `main/app-ipc.ts` registers trusted IPC through
  per-feature `main/**/*-ipc.ts` modules, which name each channel's sender check
  when they register its handler, so none is left out, and read runtime state through a small host object. The checks
  themselves, which shell document sent a message and whether saved workspaces are
  ready, come from `main/ipc-guards.ts`. Home's dashboard state comes from
  `main/home/home-dashboard.ts`, and `createRuntime` supplies it through
  `platform/home-protocol.ts`; that protocol owns its assets, MIME types, CSP, and
  status response in Home's separate application session.
  What a page asks the person in Hronaut's own dialogs is in `main/browser-questions.ts`, and what follows the main
  window's events, such as the overlays above it, in `main/windows/main-window-events.ts`.
  Startup features are controllers built from the same kind of host:
  `main/windows/application-menu.ts`, `main/windows/window-state-persistence.ts`,
  `main/attention/tray-attention.ts`, `main/license/commercial-license-runtime.ts` and `main/updates/app-updates.ts`.
  Browser sessions, clipboard copies, saved passwords, overlay view surfaces and the
  detached panel window are built the same way: `main/browser-session.ts`,
  `main/clipboard-operations.ts`, `main/credentials/credential-runtime.ts`,
  `main/windows/overlay-surfaces.ts` and `main/windows/panel-window.ts`. So are site
  data summaries and clearing, the MCP status and pause, agent presence, the main
  window's chrome and the address suggestions overlay: `main/site-data/site-data.ts`,
  `main/mcp-runtime/mcp-control-state.ts`, `main/agents/agent-presence.ts`, `main/windows/main-window.ts`
  and `main/windows/address-suggestion-overlay.ts`, whose messages
  `main/overlays/address-overlay-ipc.ts` checks. Both windows' theme and interface scale,
  bookmarks and visit history, and the services agents use beside the browser come
  from `main/windows/appearance.ts`, `main/bookmarks-history/bookmarks-and-history.ts` and
  `main/agent-services.ts`. Showing the shell windows, sending them messages and
  asking on the main window, changing the interface language, routing browser
  shortcuts pressed in pages and enabling Chromium's native WebMCP come from
  `main/windows/shell-windows.ts`, `main/settings/interface-language.ts`,
  `main/browser-shortcut-routing.ts` and `main/native-webmcp-switch.ts`. The shell's
  tooltip, agent card and toast overlays and the runtime's orderly shutdown come from
  `main/windows/shell-overlays.ts` and `main/runtime-shutdown.ts`. State that several
  features read or change is one record that is created once, by the stage that opens what it holds, typed beside its
  owner: `McpRuntimeState` in
  `main/mcp-runtime/mcp-runtime.ts`, which starts, moves and resets the listener, `SettingsState`
  in `main/settings/settings-runtime.ts`, which loads, commits and publishes settings,
  translates into the interface language and creates the manager of the operating
  system's launch at login setting, `WalletRuntimeState` in
  `main/wallet/runtime.ts`, which starts wallets and admits page and agent requests,
  `UserAttentionState` in `main/attention/tray-attention.ts`, which shows and ends the request
  for the person's attention, `AppQuitState` in `main/app-lifecycle.ts`, whether the
  app is quitting, which the tray, the application menu, the shell IPC, the lifecycle
  events and the main window's close set and the license runtime reads,
  `FollowSuspensionState` in `main/overlays/agent-card-overlay.ts`, the shell's request and an
  open agent card, either of which keeps Follow from switching tabs,
  `WorkspaceStartupState` in `main/workspace-startup.ts`, how far the saved
  workspaces got in starting, whose module skips native browser actions until
  they are up (`main/startup-notices.ts` tells the person when they cannot be, or
  when Hronaut cannot start at all), `CredentialRuntimeState`, `BrowserSessionState` and
  `CommercialLicenseRuntimeState` in the modules that open the password store, the
  profile's session and site permissions, and the license store,
  `BookmarksAndHistoryState`, `AgentServicesState` and `AppUpdatesState` in their
  modules, `MainWindowRefs` in `main/windows/main-window.ts` and `PanelWindowRefs` in
  `main/windows/panel-window.ts`, whose module and IPC take the record itself.
  What the MCP server offers agents is built by the feature that owns it: agents'
  wallets in `main/wallet/runtime.ts`, site data in `main/site-data/site-data.ts`, bookmarks
  and history in `main/bookmarks-history/bookmarks-and-history.ts`, the automation license checks in
  `main/license/commercial-license-runtime.ts` and agents' view of the attention request in
  `main/attention/tray-attention.ts`; `createRuntime`'s `createRuntimeMcpServer` only hands them to
  the server. `main/app-lifecycle.ts` registers the application's events and runs
  index.ts's `startRuntime` once Electron is ready.
- `browser/browser.ts` (the `Browser` registry) remains the **TabRuntime** host: Electron contents,
  navigation generations, input, storage operations, native presentation, and
  persistence. `workspace-registry.ts` owns active/archive identity transitions,
  public archive projections, and restore rollback through narrow runtime ports.
  Its maps are shared only with the host during this staged extraction. Disposal
  occurs after draining operations and closing tabs, never during tab reordering.
- The MCP modules remain the **AutomationGateway**: `mcp/http-server.ts` owns
  transport, authentication, origin checks and rate limits;
  `mcp/request-authorization.ts` says whose authority a request has and
  `mcp/client-connections.ts` which clients still count as connected.
  `mcp/browser-mcp-server.ts` and `mcp/workspace-tool-call.ts` own the call
  wrappers, with what a call asks of a capability profile in
  `mcp/capability-requests.ts` and its human review in
  `mcp/human-review-binding.ts`; `mcp/server.ts` is their public entry. Existing transport metadata,
  workspace authorization, write leases, pause checks, origin/navigation fences,
  and dispatch receipts retain their central authority. Diagnostic services must
  not reproduce or weaken these checks.
- `wallet/broker.ts` remains the **WalletBroker** host: request, permission,
  connection and timer state, the lifecycle queue, shutdown, lock, provider
  sessions and small shared checks. Each feature is a module of plain functions
  in `wallet/broker/` over an access object the broker builds per call, with
  delegates under the original method names: page calls, page lifecycle, agent
  operations, request records, transaction and message requests, website
  sign-in, account connections, execution, prompt approvals and request list,
  and wallet management. Approvals and policy re-checks stay in its queue.
- `wallet/signer/` is the wallet signer, the only code that opens the vault and
  signs. It runs in its own utility process, whose entry is
  `signer/signer.process.ts`. `wallet/launch-signer.ts` starts it when there is a
  wallet to protect, `wallet/signer-client.ts` calls it over the typed messages of
  `wallet/signer-protocol.ts`, and `WalletService` locks the wallets when it
  ends. The process asks main only for the operating system's secure storage.
  What the person types and a new recovery phrase go between the main window and
  the signer over a message port of their own: `preload/bridges/wallets.ts` opens
  the channel, `wallet/ipc.ts` passes its other end on with the call, and main
  never listens on it.
- `browser/diagnostics/page-metadata-controller.ts` owns one read-only diagnostic
  domain through tab lookup and isolated-world evaluation ports. It retains no
  listeners or debugger session. Closed, replaced, or navigated tabs invalidate
  pending results. A metadata change needs no workspace lifecycle edit.
- `renderer/src/features/diagnostics/page-metadata/` co-locates the shared panel,
  request controller, and race tests. Docked and detached presentations use that
  contract. Unrelated state broadcasts keep results; close/tab/navigation/dispose
  invalidate pending requests. App and the diagnostics host compose the slice.
  Each other diagnostics panel has its own `features/diagnostics/<panel>/` folder;
  `useDiagnosticsController.ts` and `DiagnosticsPanels.vue` beside them compose all.
- `renderer/src/home/` owns typed Home interactions and their disposal. The main
  process supplies escaped bootstrap data and the static document; the narrow
  `HronautHomeApi` authorizes native actions. Home imports shared semantic theme
  tokens and keeps workspace elements stable during polling.

Follow these boundaries for subsequent diagnostic slices and runtime services.
Extract cohesive resource owners through typed ports rather than adding forwarding
layers. Electron/native behavior remains covered by the immutable Docker gate,
including pause/ownership, cross-workspace isolation, restart, and native dialogs.

## Review delivery scope

The staged A4/A6 exit criteria are the independent metadata service and complete
renderer slice, plus the workspace archive/restore owner. Other diagnostic
domains and TabRuntime services can follow this pattern incrementally. This
delivery does not claim a wholesale decomposition of TabsManager or the MCP
gateway. Their authority checks and resource ownership remain centralized.

For A5, Home interaction logic is bundled TypeScript checked by the renderer
project. Its escaped static document is still rendered by main, and small
dynamic templates live in typed controllers. A Vue conversion is not required
for this boundary: the application partition, narrow preload bridge, shared
theme tokens, disposal, and stable polling behavior are the contract.

## Human usability validation still to record

The automated `connection-journey.e2e.ts` covers setup copying, a real initialized
MCP client, a benign fixture-page snapshot, keyboard dismissal/focus restoration,
and pause/resume. Its recorded duration measures test execution, not usability.
`home-startup-continuity.e2e.ts` holds the real HTTP listener startup, edits Home,
then verifies that readiness updates preserve the document, draft, and focus.
Complete D1/D4's observed-user criteria in a fresh disposable profile:

1. Ask a first-time user to connect their chosen local client and report a heading
   from a benign page. Record time from launch to the verified snapshot, errors,
   help requests, and successful recovery from a copy failure.
2. Before connecting, ask whether “Ready for agents” proves the client is connected.
   Have the user open the summary and identify listener, client, and probe states.
3. Ask them to stop new agent commands and then block page input. Record whether
   they choose the correct separate controls and understand a settling command.
4. With direct agent access disabled, ask whether an agent can reuse copied
   sign-ins. Compare their prediction with the visible fork/access explanation.
5. Return to an existing profile and locate a workspace without repeating setup.

Record actual observations before claiming improved onboarding time or control
comprehension. No human study or conversion measurement is implied by the tests.
