# Development

Tests, the website, and releases. Part of the [Hronaut reference](../../REFERENCE.md).

## Testing

Unit tests live in `tests/*.test.ts` and use Vitest. Real-application integration tests live in `tests/integration/*.e2e.ts` and use Playwright's Electron API with reusable fixtures from `tests/integration/fixtures.ts`. Every integration test launches Hronaut with an isolated temporary profile and cleans it up afterward. The suite covers the visible shell, tabs, MCP, Home, themes, site permissions, restart persistence, and updater settings without contacting the live release feed. Application, test, preload, website, and build configuration source is TypeScript.

The responsiveness gate, `tests/integration/responsiveness.perf.ts`, runs alone after the Docker suite, or by itself with `npm run test:performance:headless` after a build (`playwright.performance.config.ts`: one worker, no retries, no trace). Four agents open pages, read them and take screenshots in their own workspaces while the person clicks tabs in theirs. It fails when the shell's heap, a click's time to show its tab, main's thread time per agent call, how late main's event loop runs its timers, the share of time the shell is busy, the agents' screenshot or snapshot time, or the bytes their work sends Hronaut's windows per call passes the limit at the top of the test, and it prints every measurement with its limit, and the shell's first paint, which has none because a start right after a build, with a cold disk cache, takes several times as long.

Run `npm run evaluate:browser:docker` for the opt-in local browser-boundary evaluation. It launches Hronaut in Docker against loopback-only synthetic pages and exercises navigation and reconnect drift, expired authentication, an unattended human-review expiry, a flaky read, and a possible write followed by ambiguous browser state and independent fixture read-back. The command writes `test-results/browser-evaluation/report.json`; use `-- --output <repository-relative-path>` to choose another location. The deterministic report records pinned fixture, client, and Hronaut versions; stable logical task and action-attempt identities; fixed context roles; capability and approval transitions; tool, dispatch, transport, postcondition, and final reconciliation states. Its closed schema cannot carry raw URLs, selectors, page content, cookies, credentials, resume keys, MCP tokens, or live account identifiers. These disposable scenarios evaluate failure handling and do not establish production correctness.

Run `npm run example:scheduled-browser-task:docker` for the same real-Electron
fixture with its report written to
`test-results/scheduled-browser-task/report.json`. The report also records the
external scheduler, calling agent, Hronaut, and target-system ownership boundary;
stable synthetic trigger, task, session, and action-attempt identities; and a
cancellation-before-dispatch case. The complete orchestration, cancellation,
reconnect, retry, and receipt interpretation is in the
[scheduled browser workflow](../../SCHEDULED_BROWSER_WORKFLOW.md).

```bash
npm run lint
npm test
npm run test:integration
npm run test:integration:headless
npm run test:integration:docker
npm run test:integration:dialogs
npm run test:performance:headless
npm run build
npm run build:website
npm run build:unpack
npm run test:package:smoke
```

On Linux, use the Xvfb-backed command to run the real Electron application on an in-memory display. No Hronaut window appears on the desktop or steals focus:

```bash
npm run test:integration:headless
```

For complete host isolation, run the same Playwright Electron and native-dialog suites in Docker:

```bash
npm run test:integration:docker
```

The Docker runner is defined once in `compose.test.ci.yaml`. It pins Microsoft's Playwright `v1.62.1-noble` image to the exact project Playwright version, caches `npm ci` in a separate image layer, uses a private virtual display, removes the container after each run, and never mounts the host display socket or Hronaut profile. Docker startup is slower than local Xvfb, so use the headless command for rapid iteration and Docker for clean release or environment verification. CI runs this same Compose service, and release builds cannot start until it passes against the immutable tag commit.

The CI workflow runs lint, unit tests, the production build, the Playwright Electron suite, a raw Electron dialog test without a competing automation debugger, and the production dependency audit. Playwright retains traces from failed attempts. The Electron fixtures begin recording after the first window finishes DOM initialization so snapshot installation cannot race Electron startup. They explicitly record page snapshots and screenshots for their browser contexts, including manually launched applications and instances closed before a later test failure. The recorder honors file-level trace overrides. Intentional renderer-crash cases disable frame recording to avoid a late-response assertion in Playwright's CDP driver, while retaining DOM snapshots and call/network evidence. Passing tests discard these temporary archives. A closed process or an export that exceeds the five-second cleanup deadline produces bounded diagnostic metadata without preventing application shutdown. CI permits one diagnostic retry but fails on flaky tests, so a retry that passes cannot turn the gate green; local non-CI Playwright runs do not retry. The Docker runners set CI mode and use the same strict retry gate. On an integration failure, CI copies the traces, test output, and self-contained HTML report out of the stopped Docker container through a runner-owned tar stream, removes the container, and keeps the uploaded diagnostics for seven days. Tagged releases repeat lint, unit, build, dependency-audit, and the same failure-diagnostics validation against the immutable tag before any platform package build starts. Pull requests whose branch name starts with `release/` additionally build the complete Linux, macOS, and Windows package sets in a hosted matrix before merge.

## Product website

The canonical English commercial storefront is authored in the sibling `hronaut-page` repository and deployed to `hronaut.dev` through Cloudflare Pages. Public and non-indexed staging deployments use separate Pages projects, D1 databases, Creem environments, and explicit serialized deploy commands. The `website/` directory in this desktop repository is a lightweight static reference and is not the deployed storefront.

Tagged releases export `hronaut-public-contract.json` with client templates, tool
metadata, package targets, and license API compatibility fixtures. The release
checksum and attestation cover this artifact. The storefront consumes a reviewed,
version-pinned snapshot; its independent latest-release download resolver remains
authoritative for downloads. In-app setup substitutes the current profile's
endpoint and authentication, while exported templates contain placeholders.

See [runtime ownership](../RUNTIME_BOUNDARIES.md) for the staged diagnostic,
workspace, and isolated Home boundaries and their verification scope.

Build the desktop repository's static reference locally:

```bash
npm run build:website
npm run preview:website
```

## Releases

GitHub Actions validates every pull request and every push to `main`. When `package.json` changes to a new version on `main`, the auto-tag workflow creates an annotated `v<version>` tag and dispatches the release workflow. A tag is created only when the version differs from the parent commit.

The release workflow creates one draft release, builds Linux, macOS, and Windows artifacts in parallel from the immutable tag commit, uploads the updater manifests and a `hashes.txt` SHA-256 manifest, and publishes only after every platform job succeeds. Uploads are reconciled one at a time against the draft by filename, uploaded state, size, and GitHub's SHA-256 digest. A failed response is read back before any replay, verified assets are preserved, transient retries are bounded, and invalid requests or authorization failures stop without retrying. If the attempt budget is exhausted, fix any reported nonretryable error and rerun the failed release job: the same draft is the resume point and already verified assets are skipped. The workflow refuses conflicting, unexpected, or already-public assets rather than replacing them. Packaged Hronaut builds use those manifests through `electron-updater`. After public download routes are verified, the workflow updates the matching Scoop manifest from the published Windows portable checksum and dispatches full CI plus the Windows Scoop install/reinstall smoke. It skips that write if `main` has already advanced to another package version. The workflow can also be dispatched manually for an existing version tag.

macOS packages are signed by Hronaut with a Developer ID certificate and the hardened runtime, and notarized by Apple. Before a release is published, its macOS job checks each app's and disk image's signature, its signing team, its stapled notarization ticket and that Gatekeeper accepts it as notarized; it stops instead of publishing unsigned macOS packages. The signing secrets reach only the step that packages and signs, never the dependency install or the app build. Windows binaries are not code-signed, so Windows SmartScreen may warn before first launch. Build jobs never receive release-write credentials; the final job publishes the completed set and generates GitHub artifact attestations. Verify a downloaded asset with `gh attestation verify <asset> -R hronaut/hronaut`, then compare it with `hashes.txt`.

Dependabot checks npm packages, the Playwright Docker image and GitHub Actions weekly: every npm update and the Playwright Docker image arrive in one pull request, and GitHub Actions updates in another. The Cloudflare Pages storefront deploys independently from the desktop release workflow in `hronaut-page`.
