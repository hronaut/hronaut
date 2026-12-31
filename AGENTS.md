# Hronaut contributor instructions

Hronaut is a visible desktop browser for coding agents, with a separate
workspace for each project. Your everyday Chrome stays out of it, and you can
pause and take over at any time. Agents control it through a local Streamable
HTTP MCP server. Keep the browser useful to both its human operator and
connected coding agents. Read `README.md` for the product overview and
`REFERENCE.md`, the contents of `docs/reference/`, for detailed behavior and operational contracts.

## Runtime boundaries

- `src/main/` owns Electron, browser contents, persistence, native dialogs,
  operating-system integration, licensing, updates, and the MCP server.
- `src/main/mcp/tools/<tool-name>/` holds each MCP tool: `definition.ts` says
  what the tool is (name, title, description, tool set, and what its calls
  touch), and `index.ts` has its input schema, handler, registration options
  and, when it needs one, its settlement.
  `src/main/mcp/browser-mcp-server.ts` (with `workspace-tool-call.ts` for
  workspace tools) admits, guards and settles every call the same way and
  registers the tools in order. Those call wrappers never name a tool: a tool
  declares what differs about its calls in its options and settlement (see
  `tools/tool-context.ts`). `server.ts` is the public entry other modules and
  tests import. Add a new tool as its own folder and list its definition in
  `src/main/mcp/tool-catalog.ts`, which only orders them.
- `src/preload/` exposes the narrow typed bridge used by trusted renderer code.
- `src/renderer/` owns Vue UI state. Renderer stores mirror main-process state;
  they do not become the authority for browser or operating-system behavior.
- `src/shared/` contains contracts and utilities shared across processes.
- `tests/*.test.ts` contains Vitest unit and component tests.
- `tests/integration/*.e2e.ts` exercises the real Electron application through
  Playwright with an isolated temporary profile.

Do not expose Node or Electron primitives directly to rendered web content.
Keep privileged actions in the main process and expose only the smallest
required preload API. Preserve workspace isolation and reject cross-workspace
tab access.

## Making changes

- Use TypeScript and follow the existing ESM import style.
- UI strings go in every language under `src/shared/locales/`. Run
  `npm run format:locales` after editing them: it keeps one key per line, in
  the order en-US has them, and the tests fail on a file it would change.
  When you add or change an English string, translate it in every language,
  then run `npm run locales:mark-translated`: `english-sources.json` records
  the English text each key was translated from, and the tests fail when
  English changed without it.
- Prefer a self-contained module per feature. A reader should understand one
  feature, or one MCP tool, from its own folder without hopping across shared
  files. Duplicating a few lines is fine; a shared helper that couples
  unrelated features is not. Shared contracts in `src/shared/` stay the one
  source of truth for data crossing a process boundary.
- Keep functions autonomous and clearly on one layer (main, preload, renderer
  or shared), and keep files within 800 lines. When a file grows past that,
  split it by feature, not by technical layer.
- Do not branch on MCP tool names in shared code. Behavior that one tool needs
  belongs in that tool's own module, even if another tool repeats it.
- Whether a call only reads comes from `access` and `actionAccess` in the
  tool's definition and from nowhere else: leases, capability profiles, audit
  receipts and interrupted results all ask `mcpCapabilityOperationClass`. A
  tool with actions names each one that only reads in `actionAccess`.
- Keep `src/renderer/src/App.vue` focused on composition. Move cohesive state
  transitions or reusable UI into a focused composable or component, with a
  targeted test.
- Treat asynchronous panel and dialog actions as races: a late completion must
  not reopen, close, or overwrite a newer user action.
- Preserve the Hronaut name in UI, package, profile, protocol, release, and MCP
  identities. Do not reintroduce the former Bronom name.
- Keep public text privacy-safe. Diagnostic output must remain bounded and must
  not expose credentials, form values, complete page source, or private browser
  data unless an existing explicit opt-in contract permits it.

## Architecture rules

These hold for new code and for code you move; `tests/architecture-guards.test.ts`
checks the first eight and the rule about saved files.

- Files stay within 800 lines, locale files aside. The few larger today, with
  their budgets in `tests/architecture/budgets.json`, may only shrink: move code
  out to a feature module rather than growing them, and lower a budget when its
  file shrinks.
- TypeScript and Vue lines in `src/` stay within 160 characters, locale files
  aside. The files that have longer ones, with their counts in the same budgets
  file, may only lose them: wrap a line you touch, and lower the count.
- Feature functions import each other directly. Do not add access objects
  (`*-access.ts` files, or `...Access` interfaces of delegates) or `Browser`
  methods that only pass a call on; the existing ones go away as features
  move out of `browser/browser.ts`, and the budgets file lists the files left.
- Imports only go down the layers: page primitives (debugger use, page
  evaluation, input authorization, workspace scope) come first, features use
  them, and workflows (tab sleep, tab close, window layout, workspace archive)
  use features. No file statically imports, directly or through others, a
  file that imports it; imports of types only do not count.
- `src/main/browser/` knows nothing of the MCP server, not even its types:
  `src/main/mcp/` works the browser and imports from it. Main, the preloads and
  the renderer share only `src/shared/`, which imports from none of them.
  `src/main/wallet/signer/` holds the wallet keys and runs only in its own
  process: nothing main runs imports it, and main asks it through
  `src/main/wallet/signer-client.ts`.
- An MCP tool declares its fields as a module-level `inputSchema`, never inline
  in its registration, so its schema is built once and shared by every client
  session (`workspaceToolSchema`).
- IPC channels are declared once in `src/shared/ipc/<feature>.ts`, typed with
  their arguments and result, and main and the preloads use those constants
  instead of writing channel names out; the architecture guards allow none.
  Main registers on `TypedIpcMain` and sends events with `sendTo`
  (`src/main/typed-ipc.ts`), so each answer and event is checked against its
  channel; arguments from a renderer arrive as `unknown` and are checked first.
  Every registration names who may send on the channel, a check from
  `src/main/ipc-guards.ts` or the feature's own, which runs before the handler;
  one without it does not compile. After an `await` that a sender could outlive,
  a handler calls the check again itself.
- Code that runs in a page is a typed function in a `<feature>.page.ts` file
  beside its feature, not a script in a template literal. `pageScript(fn, ...)`
  (`src/shared/page-script.ts`) sends the function's own source, created in
  strict code, with its arguments, so a page function imports only types and
  uses nothing of its module but its parameters; pass a helper in as a function
  argument.
- A feature keeps the state it has for a browser in its own module, made with
  `perBrowser` (`src/main/browser/per-browser.ts`). `Browser` holds only what
  several features share; do not add a field to it for one feature.
- A store saves its file through a `fileQueue()` and, when a change is saved a
  while later, a `DelayedSave` (`src/main/file-saves.ts`). Quitting saves and
  waits for all of them, so a new store is not named in the shutdown; other
  work that runs one at a time uses `SerialQueue`.
- Every `BrowserState` carries a `revision` that grows with each reading. The
  renderer keeps the highest it has seen, so an action's reply and an event may
  arrive in either order; do not add rules about which comes first.
- Startup runs in stages (`src/main/index.ts`, `src/main/startup/`): the
  settings, the profile, the runtime, the saved workspaces, serving agents. A
  service gets its dependencies complete: open a new store in the profile stage,
  and do not hand out a record with a null field that a later step fills.
  `createRuntime` stays synchronous, so nothing runs between its parts.
- A feature keeps the tab state it owns in one typed field of the tab, as
  `tab.emulation` does, with its type declared beside the feature, not as
  loose fields on the tab.

## Verification

Routine improvement commits may be reviewed, committed, pushed, and merged
without executing test suites. Add relevant regression coverage, but explicitly
record it as untested until executed. Do not wait on test runs during routine
improvement cycles. Respect any required reviews, branch protections, and
remaining checks; CodeQL continues independently.

Full validation is required at release time. Use the existing version-bump →
auto-tag → release pipeline: the immutable release tag gets static validation,
all unit/component tests, the full Docker/Electron, native-dialog and
responsiveness gate, and platform packaging before publication. A failed
release gate blocks publication; fix it without overwriting a published tag.
The CI workflow is manual-only for explicit investigations or release
rehearsals, with packaging on `release/` branches. When a rehearsal on a
`release/` branch passed `npm run validate` (lint, unit/component tests,
typecheck and the application build) and every Electron shard (including
native dialogs and the responsiveness gate) on the tag's own tree, the release
takes those results from it, with a notice linking the rehearsal, instead of
running them again. The release still audits production dependencies, runs the
MCPB tests, and builds every platform package. Dispatch the release with
`full_tests` to run everything. Never describe unexecuted checks as passing.

The responsiveness gate (`tests/integration/responsiveness.perf.ts`) measures
the app while four agents work and fails when a measurement passes its limit.
A missed limit is a regression to find before releasing, even when a re-run
passes. Change a limit only with measurements that show why, and say so in the
pull request.

Install with Node.js 22 or newer:

```bash
npm ci
```

For release validation or an explicitly requested investigation, run the relevant gates:

```bash
npm run lint
npm test
npm run build
```

For fast static feedback on a focused change, pass its files to `lint:focused`
and run only the owning TypeScript project before the full gates:

```bash
npm run validate:focused -- src/main/wallet/broker.ts tests/wallet-broker.test.ts
npm run typecheck:incremental
```

`validate:focused` runs content-cached ESLint and only the affected incremental
TypeScript project or projects concurrently. Use the separate `lint:focused`
and `typecheck:*` scripts when diagnosing one gate in isolation.
The full incremental typecheck runs two independent project graphs concurrently
by default; set `HRONAUT_TYPECHECK_JOBS=1` on a constrained machine or up to `3`
when measuring a dedicated typecheck run. Hosted CI deliberately uses one job
because Vitest, lint, and the application build already share that runner.

Every bug fix needs regression coverage for the original failure. During routine
cycles, describe the expected failure and defer executing the test to release validation.
Prefer stable semantic roles, test IDs, and observable UI or process state over
timing-only assertions. Clean up every Electron listener, IPC handler, window,
server, and temporary profile created by a test.

The authoritative clean-environment Electron gate is:

```bash
npm run test:integration:docker
```

Keep both Playwright image pins in `Dockerfile.test` aligned with the resolved
`playwright` version in `package-lock.json` when upgrading the test driver.
`tests/docker-playwright-version.test.ts` checks this: a mismatched image can
pass Electron-only tests while standalone browser launches cannot find a binary.

It builds and runs the Playwright Electron suite, native-dialog checks and the
responsiveness gate (`tests/integration/responsiveness.perf.ts`, alone, last)
inside the pinned Docker/Xvfb image. The single test service uses Docker's
existing bridge network: Electron, MCP, and fixture servers communicate through
container-local loopback. New project names and dependency cache keys therefore
do not allocate extra subnets. Do not add service-name DNS dependencies or host
port mappings without revisiting this setup and its networking regression tests.

Its dependency stage normalizes only the
root application version, so release-only version bumps can reuse installed
dependencies. Dependency contents and install constraints still invalidate that
cache; the final integration stage copies the original checkout and version.
Local runs use four workers with separate Xvfb displays
and one shared test queue after one application build, so a worker that finishes
a short test can take the next pending case. Hosted CI gives each of twelve shards
an isolated runner with two workers, each on its own Xvfb display.
Each shard lists the suite and takes its part of a split by the test durations in
`tests/integration/durations.json` (`scripts/plan-integration-shard.ts`), so the
shards take about the same time; a test without a recorded duration counts as the
median one. A shard that cannot list the suite fails instead of splitting it by
itself; titles a test list cannot name make every shard keep Playwright's split.
Refresh the file from a CI run's `durations-electron-*` artifacts as
CONTRIBUTING.md describes.
When a hosted shard fails because of at most three tests (failed, or passed only
on a retry), every other test ran, and no error came from outside a test, it
reruns each of them three times with no retries. If every rerun passes, the
shard passes with a "Flaky Electron tests" warning and uploads the first
failures' traces. Fix each flake it names as you would a failing test. Use
`HRONAUT_INTEGRATION_SHARD_WORKERS` to tune a selected hosted shard. The existing
`HRONAUT_INTEGRATION_SHARDS` setting controls the local worker count. Set
`HRONAUT_INTEGRATION_SHARDS=1` when diagnosing order or resource-sensitive behavior.
Run it before publishing a release, including changes to the main/preload
boundary, browser lifecycle, persistence, MCP, or native integration accumulated
since the previous release. Do not replace this gate with a mocked renderer-only check.
For fast regression-first unit or component feedback, pass the affected Vitest
files and options through the focused Docker runner:

```bash
npm run test:unit:docker:focused -- tests/home-page.test.ts
npm run test:unit:docker:focused -- tests/home-page.test.ts -t "renders the VS Code action"
```

For one Playwright file or one named integration case, use the same pinned image
without running the entire suite:

```bash
npm run test:integration:docker:focused -- tests/integration/browser-shell.e2e.ts --grep "test title"
```

For release visual-baseline repairs, generate screenshots in the pinned Docker
image, for example with `npm run test:integration:docker:focused --
tests/integration/ui-primitives-visual.e2e.ts --update-snapshots`. Inspect the new
images before committing them. Host-native screenshots can use different fonts
and must not replace Linux CI baselines. Keep visual comparison tolerances intact.

Arguments after `--` are passed directly to Vitest or Playwright respectively.
The Docker dependency layer and focused `node_modules` volume are keyed to the
lockfile and dependency-image definition, so repeat runs reuse them safely. Use
`npm run test:docker:cache:prune` to remove old focused dependency volumes.
Focused Electron runs reuse a content-verified application build when both its
inputs and `out/` are unchanged, and compile again after any input or output
change. They do not repeat the separate type-analysis gate. A focused Docker
pass is not a substitute for
`npm run test:integration:docker` before release publication.

When a change spans many Electron cases, run the complete live-checkout suite
through the same warm dependency volume without repeating type analysis:

```bash
npm run test:integration:docker:fast
```

This fast full-suite preflight includes native-dialog coverage and the
responsiveness gate, and supports `HRONAUT_INTEGRATION_SHARDS=1` through `8`,
but its bind-mounted source is not the immutable-image proof supplied by the
authoritative Docker gate.

## Releases and adjacent repositories

Document user-visible changes under `CHANGELOG.md`'s Unreleased section. The
release workflow builds from an immutable `v<package version>` tag and publishes
only after validation and platform packaging succeed; do not hand-publish local
artifacts. The Claude Code plugin and the VS Code extension live in their own
repositories, hronaut/hronaut-claude-plugin and hronaut/hronaut-vscode, with
their own versions. They rely on the owner token file (`mcp-token` in the
`Hronaut` profile folder) and its format, the default MCP port and the
`HRONAUT_MCP_TOKEN`, `HRONAUT_MCP_PORT` and `HRONAUT_USER_DATA_DIR` variables,
so a change to any of these needs a matching change there. The plugin also
carries a copy of `skills/hronaut/SKILL.md`; update it there when the skill
changes.

The deployed commercial website is maintained separately in the sibling
`../hronaut-page` repository. Changes there have independent tests, history,
Cloudflare configuration, and deployment approval. Do not edit or deploy it as
an incidental part of a desktop-app change.
