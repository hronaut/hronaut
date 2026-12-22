import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

function job(source: string, name: string): string {
  const marker = `  ${name}:\n`
  const start = source.indexOf(marker)
  if (start < 0) throw new Error(`Workflow job not found: ${name}`)
  const contents = source.slice(start + marker.length)
  const nextJob = contents.search(/^ {2}[a-zA-Z0-9-]+:\n/m)
  return nextJob < 0 ? contents : contents.slice(0, nextJob)
}

const gitEnvironment = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }

function git(directory: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd: directory, encoding: 'utf8', env: gitEnvironment, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

async function withVersionHistory(versions: string[], check: (directory: string, commits: string[]) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'hronaut-auto-tag-'))
  try {
    git(directory, 'init', '--initial-branch=main')
    const commits: string[] = []
    for (const [index, version] of versions.entries()) {
      await writeFile(join(directory, 'package.json'), JSON.stringify({ version }))
      await writeFile(join(directory, 'notes.txt'), `Change ${index}`)
      git(directory, 'add', '.')
      git(directory, '-c', 'user.name=Release test', '-c', 'user.email=release@example.invalid', 'commit', '--no-gpg-sign', '-m', `Change ${index}`)
      commits.push(git(directory, 'rev-parse', 'HEAD'))
    }
    await check(directory, commits)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function detectVersion(directory: string, environment: Record<string, string>) {
  const workflow = await readFile('.github/workflows/auto-tag.yml', 'utf8')
  const step = workflow.split('      - name: Detect a version bump\n')[1]?.split('\n      - name:')[0]
  const run = step?.split('        run: |\n')[1]
  if (!run) throw new Error('Version detection shell was not found')
  const script = run.split('\n').map(line => line.replace(/^ {10}/, '')).join('\n')
  const output = join(directory, 'detection-output')
  const result = spawnSync('bash', ['-c', script], {
    cwd: directory,
    encoding: 'utf8',
    env: { ...gitEnvironment, EVENT_NAME: 'push', PUSH_BEFORE: '', GITHUB_OUTPUT: output, RUNNER_TEMP: directory, ...environment }
  })
  return { status: result.status, stderr: result.stderr, stdout: result.stdout, output: await readFile(output, 'utf8').catch(() => '') }
}

// The production workflow runs Bash on Ubuntu; native Windows need not provide it.
describe.skipIf(process.platform === 'win32')('auto-tag push range', () => {
  it('detects a version bump before the final commit of a multiple-commit push', async () => {
    await withVersionHistory(['1.0.0', '1.1.0', '1.1.0'], async (directory, commits) => {
      const result = await detectVersion(directory, { PUSH_BEFORE: commits[0]! })
      expect(result.status, result.stderr).toBe(0)
      expect(result.output).toContain('should_tag=true')
      expect(result.output).toContain('tag=v1.1.0')
    })
  })

  it('skips a push whose baseline already has the current version', async () => {
    await withVersionHistory(['1.0.0', '1.1.0', '1.1.0'], async (directory, commits) => {
      const result = await detectVersion(directory, { PUSH_BEFORE: commits[1]! })
      expect(result.status, result.stderr).toBe(0)
      expect(result.output).toContain('should_tag=false')
    })
  })

  it('detects a single-commit version bump', async () => {
    await withVersionHistory(['1.0.0', '1.1.0'], async (directory, commits) => {
      const result = await detectVersion(directory, { PUSH_BEFORE: commits[0]! })
      expect(result.status, result.stderr).toBe(0)
      expect(result.output).toContain('should_tag=true')
    })
  })

  it('fetches the exact baseline outside a shallow checkout', async () => {
    await withVersionHistory(['1.0.0', '1.1.0', '1.1.0', '1.1.0'], async (directory, commits) => {
      const checkout = join(directory, 'shallow')
      git(directory, 'clone', '--depth=2', pathToFileURL(directory).href, checkout)
      expect(spawnSync('git', ['cat-file', '-e', `${commits[0]}^{commit}`], { cwd: checkout }).status).not.toBe(0)
      const result = await detectVersion(checkout, { PUSH_BEFORE: commits[0]! })
      expect(result.status, result.stderr).toBe(0)
      expect(result.output).toContain('should_tag=true')
      expect(git(checkout, 'rev-parse', 'HEAD')).toBe(commits.at(-1))
    })
  })

  it('allows explicit dispatch without a push baseline', async () => {
    await withVersionHistory(['1.1.0'], async directory => {
      const result = await detectVersion(directory, { EVENT_NAME: 'workflow_dispatch' })
      expect(result.status, result.stderr).toBe(0)
      expect(result.output).toContain('should_tag=true')
    })
  })

  it('skips a new branch without inferring a bump from its last commit', async () => {
    await withVersionHistory(['1.0.0', '1.1.0'], async directory => {
      const result = await detectVersion(directory, { PUSH_BEFORE: '0'.repeat(40) })
      expect(result.status, result.stderr).toBe(0)
      expect(result.output).toContain('should_tag=false')
      expect(result.stdout).toMatch(/new branch/i)
    })
  })

  it.each(['', 'not-a-sha', 'f'.repeat(40)])('fails clearly for missing, invalid or unavailable baseline %j', async before => {
    await withVersionHistory(['1.0.0', '1.1.0'], async directory => {
      const result = await detectVersion(directory, { PUSH_BEFORE: before })
      expect(result.status).not.toBe(0)
      expect(result.stderr).toMatch(/push baseline/i)
      expect(result.output).not.toContain('should_tag=true')
    })
  })
})

describe('release quality gates', () => {
  it('validates Scoop-only publication without canceling application CI', async () => {
    const source = await readFile('.github/workflows/release.yml', 'utf8')
    const scoop = job(source, 'update-scoop-manifest')
    expect(scoop).toContain('npx vitest run tests/update-scoop-manifest.test.ts tests/scoop-packaging.test.ts')
    expect(scoop).toContain('git add packaging/scoop/hronaut.json')
    expect(scoop).toContain('gh workflow run scoop-smoke.yml --repo "$GITHUB_REPOSITORY" --ref main')
    expect(scoop).not.toContain('gh workflow run ci.yml')
    expect(scoop).toContain("if: steps.push.outputs.pushed == 'true'")
  })

  it('binds the checkout and baseline to the triggering event', async () => {
    const workflow = await readFile('.github/workflows/auto-tag.yml', 'utf8')
    expect(workflow).toContain('ref: ${{ github.sha }}')
    expect(workflow).toContain('PUSH_BEFORE: ${{ github.event.before }}')
  })

  it('treats a concurrently published version tag as an idempotent auto-tag success', async () => {
    const workflow = await readFile('.github/workflows/auto-tag.yml', 'utf8')
    const remoteCheck = workflow.indexOf('git ls-remote --exit-code --tags origin "refs/tags/$TAG"')
    const createTag = workflow.indexOf('git tag -a "$TAG"')

    expect(remoteCheck).toBeGreaterThanOrEqual(0)
    expect(createTag).toBeGreaterThan(remoteCheck)
  })

  it('keeps full validation available manually while routine pushes defer tests to release', async () => {
    const [workflow, packageSource] = await Promise.all([
      readFile('.github/workflows/ci.yml', 'utf8'),
      readFile('package.json', 'utf8')
    ])
    const validate = job(workflow, 'validate')
    const releaseCandidate = job(workflow, 'package-release-candidate')
    const packageJson = JSON.parse(packageSource) as { scripts: Record<string, string> }

    const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:\n'))
    expect(triggers).toContain('workflow_dispatch:')
    expect(triggers).not.toMatch(/^[ ]{2}(push|pull_request|schedule):/m)
    expect(validate).toContain('run: npm run validate')
    expect(validate).toContain('HRONAUT_TYPECHECK_JOBS: "1"')
    expect(validate).not.toContain('run: npm run lint')
    expect(validate).not.toContain('run: npm test')
    expect(validate).not.toContain('run: npm run build\n')
    expect(releaseCandidate).toContain("if: github.event_name == 'workflow_dispatch' && startsWith(github.ref_name, 'release/')")
    expect(releaseCandidate).toContain('command: package:linux')
    expect(releaseCandidate).toContain('command: package:win')
    // The Mac packages are signed in their own job, which builds and packages as package:mac does.
    const macCandidate = job(workflow, 'package-macos-release-candidate')
    expect(macCandidate).toContain("if: github.event_name == 'workflow_dispatch' && startsWith(github.ref_name, 'release/')")
    expect(macCandidate).toContain('run: npm run build:app')
    expect(macCandidate).toContain('npx electron-builder --mac --publish never')
    expect(packageJson.scripts['package:mac']).toBe('npm run build:app && electron-builder --mac --publish never')
    for (const platform of ['linux', 'mac', 'win']) {
      expect(packageJson.scripts[`package:${platform}`]).toContain('npm run build:app')
      expect(packageJson.scripts[`package:${platform}`]).not.toContain('npm run build &&')
    }
  })

  it('restores TypeScript build state only after install and saves it only after validation, without ESLint results', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8')
    const validate = job(workflow, 'validate')
    const install = validate.indexOf('name: Install dependencies')
    const restore = validate.indexOf('uses: actions/cache/restore@v6')
    const staticValidation = validate.indexOf('run: npm run validate')
    const save = validate.indexOf('uses: actions/cache/save@v6')
    const configHash = "${{ hashFiles('package-lock.json', 'package.json', 'eslint.config.mjs', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json', 'tsconfig.website.json') }}"
    const cachePrefix = `static-analysis-v3-\${{ runner.os }}-node24-${configHash}`

    expect(install).toBeGreaterThanOrEqual(0)
    expect(restore).toBeGreaterThan(install)
    expect(staticValidation).toBeGreaterThan(restore)
    expect(save).toBeGreaterThan(staticValidation)
    expect(validate).toContain('if: success()')
    expect(validate).toContain(`key: ${cachePrefix}-\${{ github.sha }}`)
    expect(validate).toContain(`restore-keys: |\n            ${cachePrefix}-`)
    for (const path of [
      'tsconfig.node.tsbuildinfo',
      'tsconfig.web.tsbuildinfo',
      'tsconfig.website.tsbuildinfo'
    ]) expect(validate).toContain(path)
    // A cached ESLint result for an unchanged file hides a type-aware error that a change in another file causes, and
    // the release gate lints without a cache, so the rehearsal does too.
    expect(validate).not.toContain('.cache/eslint')
    // The release takes a rehearsal's validate result, so a rehearsal typechecks without earlier state as the release does.
    expect(validate).toContain("- name: Restore static-analysis state\n        if: ${{ !startsWith(github.ref_name, 'release/') }}\n        uses: actions/cache/restore@v6")
  })

  it('blocks native preflights on the release gate\'s advisories and only reports development ones', async () => {
    const mac = await readFile('.github/workflows/macos-native-preflight.yml', 'utf8')
    const windows = await readFile('.github/workflows/windows-native-preflight.yml', 'utf8')
    const warning = '::warning title=Development dependency advisories::'
    // macOS steps stop at the first failing command, so the full audit must not be able to fail the step.
    expect(mac).toMatch(/run: \|\n +npm audit --omit=dev --audit-level=high\n +npm audit --audit-level=high \|\| echo "::warning title=Development dependency advisories::/)
    expect(mac.match(/npm audit --/g)).toHaveLength(2)
    // PowerShell carries on after a failing command, so each result is checked and the step ends successfully.
    expect(windows).toMatch(/npm audit --omit=dev --audit-level=high\n +if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}\n +npm audit --audit-level=high\n +if \(\$LASTEXITCODE -ne 0\) \{ Write-Output "::warning title=Development dependency advisories::.*\n +exit 0\n/)
    expect(windows.match(/npm audit --/g)).toHaveLength(2)
    expect(windows).toContain(warning)
  })

  it('validates the immutable tag before any platform release build starts', async () => {
    const workflow = await readFile('.github/workflows/release.yml', 'utf8')
    const validate = job(workflow, 'validate')

    expect(validate).toContain('needs: prepare-release')
    expect(validate).toContain('ref: ${{ github.sha }}')
    expect(validate).toContain('run: npm run validate')
    expect(validate).not.toContain('run: npm run lint')
    expect(validate).not.toContain('run: npm test')
    expect(validate).not.toContain('run: npm run build\n')
    expect(validate).toContain('run: npm audit --omit=dev --audit-level=high')

    for (const build of ['build-linux', 'build-macos', 'build-windows']) {
      const buildJob = job(workflow, build)
      expect(buildJob).toMatch(/needs:\n(?: {6}- .+\n)* {6}- validate\n/)
      expect(buildJob).toContain('npm run build:app')
      expect(buildJob).not.toContain('npm run build\n')
    }
  })

  // The release ran validate and all the Electron shards again on the tree its rehearsal had just passed.
  it('takes validate and Electron shard results from a release rehearsal that passed on the same tree', async () => {
    type Step = { name?: string, id?: string, if?: string, run?: string, uses?: string, with?: Record<string, unknown>, env?: Record<string, string> }
    type Job = { name?: string, needs?: string | string[], if?: string, permissions?: Record<string, string>, outputs?: Record<string, string>, strategy?: { matrix: { shard: number[] } }, steps: Step[] }
    const [releaseSource, ciSource] = await Promise.all([
      readFile('.github/workflows/release.yml', 'utf8'),
      readFile('.github/workflows/ci.yml', 'utf8')
    ])
    const release = parse(releaseSource) as { on: { workflow_dispatch: { inputs: Record<string, { type: string, default: unknown }> } }, jobs: Record<string, Job> }
    const ci = parse(ciSource) as { jobs: Record<string, Job> }
    const ciWorkflow = parse(ciSource) as { on: unknown }
    const { REHEARSED_JOBS } = await import('../scripts/find-release-rehearsal.ts')
    const step = (job: Job, name: string) => {
      const found = job.steps.find((candidate) => candidate.name === name)
      if (!found) throw new Error(`Workflow step not found: ${name}`)
      return found
    }
    const reused = "needs.prepare-release.outputs.rehearsal_run != ''"
    const finder = await readFile('scripts/find-release-rehearsal.ts', 'utf8')
    const notReused = "needs.prepare-release.outputs.rehearsal_run == ''"

    expect(release.on.workflow_dispatch.inputs.full_tests).toMatchObject({ type: 'boolean', default: false })
    const prepare = release.jobs['prepare-release']!
    expect(prepare.permissions).toEqual({ actions: 'read', contents: 'read' })
    expect(prepare.outputs?.rehearsal_run).toBe('${{ steps.rehearsal.outputs.run_id }}')
    expect(finder).toContain('appendFile(process.env.GITHUB_OUTPUT, `run_id=${run}\\n`)')
    const find = step(prepare, 'Find the release rehearsal that passed on this tree')
    expect(find).toMatchObject({
      id: 'rehearsal',
      if: "github.event_name != 'workflow_dispatch' || inputs.full_tests != true",
      run: 'node scripts/find-release-rehearsal.ts "$(git rev-parse "$GITHUB_SHA^{tree}")"'
    })

    const integration = release.jobs['test-integration']!
    expect(step(integration, 'Take the shard\'s result from the release rehearsal').if).toBe(reused)
    expect(step(integration, 'Checkout immutable release source').if).toBe(notReused)
    expect(step(integration, 'Run Electron integration tests in Docker').if).toBe(notReused)
    const validate = release.jobs.validate!
    expect(step(validate, 'Take static validation from the release rehearsal').if).toBe(reused)
    expect(step(validate, 'Run static validation')).toMatchObject({ if: notReused, run: 'npm run validate' })
    // Advisories can be published after the rehearsal.
    expect(step(validate, 'Audit production dependencies').if).toBeUndefined()

    // The finder asks for the rehearsal's jobs by the names ci.yml gives them.
    const shards = ci.jobs['integration-shard']!
    expect(REHEARSED_JOBS).toEqual([
      'validate',
      ...shards.strategy!.matrix.shard.map((shard) => shards.name!.replace('${{ matrix.shard }}', String(shard)))
    ])
    expect(integration.strategy!.matrix.shard).toEqual(shards.strategy!.matrix.shard)
    expect(step(integration, 'Run Electron integration tests in Docker').env)
      .toEqual(step(shards, 'Run Electron integration tests in Docker').env)
    // A rehearsal stands for the tree it was dispatched on only while ci.yml takes no input and checks out that commit.
    expect(ciWorkflow.on).toEqual({ workflow_dispatch: null })
    for (const job of ['validate', 'integration-shard']) {
      const checkout = ci.jobs[job]!.steps.find(({ uses }) => uses?.startsWith('actions/checkout@'))
      expect(checkout).toBeDefined()
      expect(checkout?.with).toBeUndefined()
    }
    for (const job of ['validate', 'integration-shard']) {
      expect(ci.jobs[job]!.steps.map(({ run }) => run).filter(Boolean)).toEqual(expect.arrayContaining(
        release.jobs[job === 'validate' ? 'validate' : 'test-integration']!.steps
          .filter(({ if: condition }) => condition === notReused).map(({ run }) => run).filter(Boolean)
      ))
    }
  })

  it.each(['build-linux', 'build-macos', 'build-windows'])(
    'does not package desktop artifacts after adapter validation fails (%s)', async build => {
      const workflow = parse(await readFile('.github/workflows/release.yml', 'utf8')) as {
        jobs: Record<string, { needs?: string[], if?: string }>
      }
      const packaging = workflow.jobs[build]!
      expect(packaging.needs).toEqual(expect.arrayContaining([
        'prepare-release', 'validate', 'test-integration', 'test-mcpb'
      ]))
      // Keep Actions' default success gate; do not bypass a failed prerequisite.
      expect(packaging.if).toBeUndefined()
    }
  )

  it('does not restore dependency caches across untrusted and privileged release jobs', async () => {
    const workflow = await readFile('.github/workflows/release.yml', 'utf8')

    expect(workflow).not.toContain('cache: npm')
    expect(workflow).not.toContain('uses: actions/cache')
  })

  it('tests the packaged MCPB connection on every supported desktop platform before building it', async () => {
    const workflow = await readFile('.github/workflows/release.yml', 'utf8')
    const testMcpb = job(workflow, 'test-mcpb')
    const buildMcpb = job(workflow, 'build-mcpb')

    for (const os of ['ubuntu-latest', 'macos-latest', 'windows-latest']) {
      expect(testMcpb).toContain(`- ${os}`)
    }
    expect(testMcpb).toContain('npm test -- tests/mcpb-adapter.test.ts tests/mcpb-packaging.test.ts')
    expect(buildMcpb).toContain('- test-mcpb')
    expect(buildMcpb).toContain('npm run package:mcpb')
    expect(buildMcpb).toContain('dist/hronaut-operator-manifest.json')
  })

  it('announces only a publicly verified release on Discord, without blocking it', async () => {
    const releaseWorkflow = await readFile('.github/workflows/release.yml', 'utf8')
    const announce = job(releaseWorkflow, 'announce-discord')

    expect(announce).toContain("if: github.event_name != 'workflow_dispatch' || inputs.dry_run != true")
    expect(announce).toContain('- publish-release')
    expect(announce).toContain('- verify-public-release')
    expect(announce).toContain('continue-on-error: true')
    expect(announce).toContain('persist-credentials: false')
    expect(announce).toContain('secrets.DISCORD_RELEASE_WEBHOOK_URL')
    expect(announce).toContain('secrets.DISCORD_RELEASE_BOT_TOKEN')
    expect(announce).toContain('git show "$NOTES_SHA:CHANGELOG.md"')
    for (const name of ['publish-release', 'verify-public-release', 'publish-mcp-registry', 'update-scoop-manifest']) {
      expect(job(releaseWorkflow, name)).not.toContain('announce-discord')
    }
  })

  it('publishes only verified release MCPB assets to the official Registry', async () => {
    const [releaseWorkflow, registryWorkflow] = await Promise.all([
      readFile('.github/workflows/release.yml', 'utf8'),
      readFile('.github/workflows/publish-mcp-registry.yml', 'utf8')
    ])
    const publishRegistry = job(releaseWorkflow, 'publish-mcp-registry')

    expect(() => parse(releaseWorkflow)).not.toThrow()
    expect(() => parse(registryWorkflow)).not.toThrow()
    expect(publishRegistry).toContain('- publish-release')
    expect(publishRegistry).toContain('- verify-public-release')
    expect(publishRegistry).toContain('attestations: read')
    expect(publishRegistry).toContain('id-token: write')
    expect(publishRegistry).toContain('uses: ./.github/workflows/publish-mcp-registry.yml')
    expect(registryWorkflow).toContain('MCP_PUBLISHER_VERSION: v1.8.41')
    expect(registryWorkflow).toContain('MCP_PUBLISHER_LINUX_AMD64_SHA256: 19c312e8ca959461cdcd66dd64439a0cbfba0ba0ad546faf9ab2b69d66955821')
    expect(registryWorkflow).not.toContain('/releases/latest/')
    expect(registryWorkflow).toContain('environment: mcp-registry-publish')
    expect(registryWorkflow).toContain('git merge-base --is-ancestor "$tag_sha" origin/main')
    expect(registryWorkflow).toContain('gh attestation verify "registry-release/$asset"')
    expect(registryWorkflow).toContain('--signer-workflow "$GITHUB_REPOSITORY/.github/workflows/release.yml"')
    expect(registryWorkflow).toContain('--source-ref "refs/tags/$TAG"')
    expect(registryWorkflow).toContain('--source-digest "$TAG_SHA"')
    expect(registryWorkflow).toContain('--deny-self-hosted-runners')
    expect(registryWorkflow).toContain('sha256sum --check mcp-checksums.txt')
    expect(registryWorkflow).toContain('login github-oidc --registry "$REGISTRY_URL"')
    expect(registryWorkflow).toContain('publish registry-release/hronaut-mcp-server.json')
    expect(registryWorkflow).not.toContain('/v0.1/servers/io.github.hronaut%2Fhronaut/versions/$VERSION')
    expect(registryWorkflow).toContain("encoded_name=\"$(jq -rn --arg name \"$name\" '$name | @uri')\"")
    expect(registryWorkflow).toContain('/v0.1/servers/$encoded_name/versions/$VERSION')
    expect(registryWorkflow).toContain('.server.version == $version')
  })

  it('binds release execution to the selected mainline tag and treats corrected notes as data', async () => {
    const [workflow, autoTag] = await Promise.all([
      readFile('.github/workflows/release.yml', 'utf8'),
      readFile('.github/workflows/auto-tag.yml', 'utf8')
    ])
    const prepare = job(workflow, 'prepare-release')
    const publish = job(workflow, 'publish-release')

    expect(workflow).not.toContain('inputs.tag')
    expect(workflow).not.toContain('REQUESTED_TAG')
    expect(workflow).not.toContain('needs.prepare-release.outputs.sha')
    expect(prepare).toContain('if [[ "$GITHUB_REF" != refs/tags/* ]]')
    expect(prepare).toContain('if [[ "$GITHUB_SHA" != "$tag_sha"')
    expect(prepare).toContain('git merge-base --is-ancestor "$tag_sha" origin/main')
    expect(prepare).toContain('git merge-base --is-ancestor "$notes_sha" origin/main')
    expect(prepare).toContain('git cat-file -t "$notes_object"')
    expect(prepare).toContain('git cat-file -s "$notes_object"')
    for (const name of [
      'prepare-release',
      'test-integration',
      'validate',
      'test-mcpb',
      'build-mcpb',
      'build-linux',
      'build-macos',
      'build-windows',
      'publish-release',
      'verify-public-release'
    ]) expect(job(workflow, name)).toContain('ref: ${{ github.sha }}')
    expect(publish).not.toContain('ref: ${{ needs.prepare-release.outputs.notes_sha }}')
    expect(publish).toContain('git show "$NOTES_SHA:CHANGELOG.md" > "$RUNNER_TEMP/hronaut-release-CHANGELOG.md"')
    expect(autoTag).toContain('gh workflow run release.yml --ref "$TAG"')
    expect(autoTag).not.toContain('-f tag="$TAG"')
  })

  it('keeps published release notes focused on changes and the verification note', async () => {
    const [workflow, generator] = await Promise.all([
      readFile('.github/workflows/release.yml', 'utf8'),
      readFile('scripts/release-notes.ts', 'utf8')
    ])
    const warningStart = generator.indexOf('<!-- release-verification-note -->')
    const changesStart = generator.indexOf("## What's changed")
    const verifyNote = generator.slice(warningStart, changesStart)

    expect(workflow).toContain('node scripts/release-notes.ts "$VERSION" "$RUNNER_TEMP/hronaut-release-CHANGELOG.md" current-release-notes.md')
    for (const source of [workflow, generator]) {
      expect(source).not.toContain("echo '## Start here'")
      expect(source).not.toContain('Watch the 35-second product demo')
      expect(source).not.toContain('Choose the right Windows, macOS, or Linux package')
      expect(source).not.toContain('Connect Codex, Claude Code, Gemini CLI')
      expect(source).not.toContain('Permitted noncommercial use is free')
    }
    expect(warningStart).toBeGreaterThanOrEqual(0)
    expect(verifyNote).toContain('https://hronaut.dev/security#verify-release')
    expect(verifyNote).not.toMatch(/unsigned|not code-signed/i)
    expect(warningStart).toBeLessThan(changesStart)
  })

  it('verifies hronaut.dev has resolved every published release and download', async () => {
    const workflow = await readFile('.github/workflows/release.yml', 'utf8')
    const verification = job(workflow, 'verify-public-release')

    expect(verification).toContain('- publish-release')
    expect(verification).toContain('ref: ${{ github.sha }}')
    expect(verification).toContain('VERSION: ${{ needs.prepare-release.outputs.version }}')
    expect(verification).toContain('gh api "repos/hronaut/hronaut/releases/tags/v$VERSION" > "$RUNNER_TEMP/github-release.json"')
    expect(verification).toContain('node scripts/verify-public-release.ts "$VERSION" "$RUNNER_TEMP/github-release.json"')
    expect(verification).toContain('GH_TOKEN: ${{ github.token }}')
  })

  it('freezes complete published history after release notes and before checksums and attestations', async () => {
    const workflow = await readFile('.github/workflows/release.yml', 'utf8')
    const publish = job(workflow, 'publish-release')
    const notes = publish.indexOf('node scripts/release-notes.ts')
    const history = publish.indexOf('node scripts/release-history.ts')
    const hashes = publish.indexOf('Generate SHA-256 manifest')
    const attest = publish.indexOf('Attest release assets')
    expect(history).toBeGreaterThan(notes)
    expect(hashes).toBeGreaterThan(history)
    expect(attest).toBeGreaterThan(hashes)
    expect(publish.indexOf('node scripts/release-asset-publisher.ts')).toBeGreaterThan(attest)
    expect(publish).toContain('release-assets/release-history.json')
  })

  it('reconciles only regular release files before publishing when a rerun still has failure diagnostics', async () => {
    const workflow = await readFile('.github/workflows/release.yml', 'utf8')
    const publish = job(workflow, 'publish-release')

    expect(publish).toContain('timeout-minutes: 90')
    expect(publish).toContain("find release-assets -maxdepth 1 -type f -print0")
    expect(publish).toContain('node scripts/release-asset-publisher.ts "$TAG" "$GITHUB_REPOSITORY" "${release_files[@]}"')
    expect(publish).not.toContain('gh release upload "$TAG" "${release_upload_files[@]}"')
    expect(publish).not.toContain('--clobber')
    expect(publish).not.toContain('gh release upload "$TAG" release-assets/*')
    expect(publish).not.toContain('gh release edit "$TAG" --repo "$GITHUB_REPOSITORY" --draft=false')
  })

  it('retains bounded Playwright diagnostics when Docker integration fails', async () => {
    const [ciWorkflow, releaseWorkflow, runner, playwright] = await Promise.all([
      readFile('.github/workflows/ci.yml', 'utf8'),
      readFile('.github/workflows/release.yml', 'utf8'),
      readFile('scripts/run-integration-ci.sh', 'utf8'),
      readFile('playwright.config.ts', 'utf8')
    ])
    const manualIntegration = job(ciWorkflow, 'integration-shard')
    const releaseIntegration = job(releaseWorkflow, 'test-integration')

    for (const integration of [manualIntegration, releaseIntegration]) {
      expect(integration).toContain('run: bash scripts/run-integration-ci.sh')
      expect(integration).not.toContain('docker/build-push-action')
      expect(integration).not.toContain('type=gha,scope=hronaut-integration')
      expect(integration).not.toContain('HRONAUT_INTEGRATION_IMAGE_PREBUILT')
      // A shard that passed only after a flaky-test recheck keeps the first failures' traces too.
      expect(integration).toContain('if: ${{ !cancelled() }}')
      expect(integration).toContain('uses: actions/upload-artifact@v7')
      expect(integration).toContain('path: ci-artifacts/')
      expect(integration).toContain('retention-days: 7')
    }
    expect(manualIntegration).toContain('name: Electron integration shard ${{ matrix.shard }}/12')
    expect(manualIntegration).toContain('HRONAUT_INTEGRATION_SHARD: "${{ matrix.shard }}/12"')
    expect(releaseIntegration).toContain('fail-fast: false')
    expect(releaseIntegration).toContain('name: Electron integration shard ${{ matrix.shard }}/12')
    expect(releaseIntegration).toContain('shard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]')
    expect(releaseIntegration).toContain('HRONAUT_INTEGRATION_SHARD: "${{ matrix.shard }}/12"')
    expect(releaseIntegration).toContain('HRONAUT_INTEGRATION_RUN_DIALOGS: "${{ matrix.shard == 1 }}"')
    expect(releaseIntegration).toContain('HRONAUT_INTEGRATION_RUN_PERFORMANCE: "${{ matrix.shard == 2 }}"')
    expect(releaseIntegration).toContain('diagnostics-playwright-electron-${{ github.run_id }}-${{ github.run_attempt }}-${{ matrix.shard }}')
    // The publish job downloads every release-* artifact into the assets it attests and publishes; only builds may match.
    const releaseArtifacts = [...releaseWorkflow.matchAll(/^ +name: (release-.*)$/gm)].map((match) => match[1])
    expect(releaseArtifacts).toEqual(['release-mcpb', 'release-linux-${{ matrix.slug }}', 'release-macos', 'release-windows-${{ matrix.target }}'])
    expect(releaseWorkflow).toContain('          pattern: release-*\n          path: release-assets\n')
    expect(playwright).toContain('retries: process.env.CI ? 1 : 0')
    expect(playwright).toContain('failOnFlakyTests: Boolean(process.env.CI)')
    expect(playwright).toContain("[['json', { outputFile: `test-results/json/${artifactShard}.json` }]]")
    expect(runner).toContain("grep -q '^::warning title=Flaky Electron tests::' \"$startup_log\"")
    expect(runner).toContain('if { (( status != 0 )) || [[ "$flaky_passed" == true ]]; } && docker inspect "$container_name" >/dev/null 2>&1; then')
    expect(playwright).toContain("trace: process.env.CI ? 'retain-on-failure' : 'off'")
    expect(runner).toContain('compose_build_arguments+=(--build)')
    expect(runner).not.toContain('--no-build')
    expect(runner).toContain('docker compose --file compose.test.ci.yaml run "${compose_build_arguments[@]}" --name "$container_name" integration')
    expect(runner).toContain('docker cp "$container_name:/workspace/$source_directory" - | tar -xf - -C "$artifact_directory"')
    expect(runner).toContain('docker rm --force "$container_name"')
    expect(runner).not.toContain('run --build --rm integration')
  })

  // A retry or a recorded trace would let a run that missed a limit pass, or measure the recording with the app.
  it('measures responsiveness once, alone and unrecorded', async () => {
    const config = await readFile('playwright.performance.config.ts', 'utf8')
    expect(config).toContain("testMatch: '**/*.perf.ts'")
    expect(config).toContain('workers: 1')
    expect(config).toContain('retries: 0')
    expect(config).toContain("use: { trace: 'off' }")
  })

  it('keeps wallet documentation in the website public source before output cleanup', async () => {
    const [
      config,
      publicWallets,
      builtWallets,
      publicQuickstart,
      builtQuickstart,
      publicWatchOnly,
      builtWatchOnly,
      publicExternalBoundary,
      builtExternalBoundary
    ] = await Promise.all([
      readFile('vite.website.config.ts', 'utf8'),
      readFile('website/public/WALLETS.md', 'utf8'),
      readFile('docs/WALLETS.md', 'utf8'),
      readFile('website/public/WALLET_QA_QUICKSTART.md', 'utf8'),
      readFile('docs/WALLET_QA_QUICKSTART.md', 'utf8'),
      readFile('website/public/WATCH_ONLY_WALLET_QA.md', 'utf8'),
      readFile('docs/WATCH_ONLY_WALLET_QA.md', 'utf8'),
      readFile('website/public/EXTERNAL_WALLET_QA_BOUNDARIES.md', 'utf8'),
      readFile('docs/EXTERNAL_WALLET_QA_BOUNDARIES.md', 'utf8')
    ])

    expect(config).toContain("root: 'website'")
    expect(config).toContain("outDir: '../docs'")
    expect(config).toContain('emptyOutDir: false')
    expect(publicWallets).toBe(builtWallets)
    expect(publicQuickstart).toBe(builtQuickstart)
    expect(publicWatchOnly).toBe(builtWatchOnly)
    expect(publicExternalBoundary).toBe(builtExternalBoundary)
  })

  it('keeps the reference aligned with the implemented local-wallet trust model', async () => {
    const reference = await readFile('docs/reference/safety-and-permissions.md', 'utf8')

    expect(reference).toContain('## Local Web3 wallets')
    expect(reference).toContain('[wallet security and usage reference](../WALLETS.md)')
    expect(reference).toContain('Mainnet defaults to explicit human approval')
    expect(reference).toContain('Bypass Approve')
    expect(reference).toContain('does not integrate WalletConnect, Reown, or external-wallet SDKs')
    expect(reference).toContain('Available since Hronaut 2.4.21')
    expect(reference).not.toContain('unreleased local-wallet preview')
    expect(reference).not.toContain('external-wallet signing')
    expect(reference).not.toContain('design/web3-wallet-architecture.md')
  })

  it('publishes a safe reproducible wallet QA quickstart', async () => {
    const [guide, fixture] = await Promise.all([
      readFile('docs/WALLET_QA_QUICKSTART.md', 'utf8'),
      readFile('examples/wallet-qa/index.html', 'utf8')
    ])

    expect(guide).toContain('Hronaut 2.4.21 or newer')
    expect(guide).toContain('ghcr.io/foundry-rs/foundry:v1.3.1')
    expect(guide).toContain('examples/wallet-qa')
    expect(guide).toContain('prepared')
    expect(guide).toContain('submitted')
    expect(guide).toContain('confirmed')
    expect(guide).toContain('eth_getTransactionReceipt')
    expect(guide).toContain('WalletConnect')
    expect(guide).toContain('Do not use a real recovery phrase')
    expect(guide).not.toContain('ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
    expect(fixture).toContain('eip6963:requestProvider')
    expect(fixture).toContain("request('eth_requestAccounts')")
    expect(fixture).toContain("request('wallet_switchEthereumChain'")
    expect(fixture).toContain("request('eth_sendTransaction'")
    expect(fixture).toContain("request('personal_sign'")
    expect(guide).toContain('Let this site connect and sign in without asking')
    expect(fixture).toContain("request('eth_signTypedData_v4'")
    expect(guide).toContain('Sign a token permit')
    expect(fixture).toContain("request('wallet_watchAsset'")
    expect(guide).toContain('Add token to wallet')
    expect(fixture).toContain("const method = 'eth_getTransactionReceipt'")
    expect(fixture).toContain("stage: 'provider-selection'")
    expect(fixture).toContain("stage: 'provider-validation'")
    expect(fixture).toContain("stage: 'provider-rejection'")
    expect(fixture).toContain("stage: 'local-receipt-result'")
    expect(fixture).toContain("walletBackendDispatch: 'unknown'")
    expect(fixture).toContain("walletBehavior: 'not-exercised'")
  })

  it('publishes a public-address-only wallet QA recipe with enforced negative controls', async () => {
    const guide = await readFile('docs/WATCH_ONLY_WALLET_QA.md', 'utf8')

    expect(guide).toContain('Hronaut 2.4.31 or newer')
    expect(guide).toContain('0x000000000000000000000000000000000000dead')
    expect(guide).toContain('anvil_setBalance')
    expect(guide).toContain('capabilities: ["read"]')
    expect(guide).toContain('permission-required')
    expect(guide).toContain('wallet_balance')
    expect(guide).toContain('watch-only wallet has no signing material')
    expect(guide).toContain('main-process authority rejects attempts')
    expect(guide).toContain('WalletConnect or Reown')
    expect(guide).toContain('-t "watch-only"')
    expect(guide).not.toMatch(/(?:private key|seed phrase).{0,40}(?:enter|import|paste)/i)
  })

  it('publishes an explicit external-wallet and mobile QA handoff boundary', async () => {
    const guide = await readFile('docs/EXTERNAL_WALLET_QA_BOUNDARIES.md', 'utf8')

    expect(guide).toContain('Hronaut 2.4.31 or newer')
    expect(guide).toContain('## Supported and unsupported matrix')
    expect(guide).toContain('MetaMask, Phantom, TronLink')
    expect(guide).toContain('WalletConnect/Reown')
    expect(guide).toContain('mobile wallet application')
    expect(guide).toContain('[watch-only public-address recipe](WATCH_ONLY_WALLET_QA.md)')
    expect(guide).toContain('[local EVM signing quickstart](WALLET_QA_QUICKSTART.md)')
    expect(guide).toContain('0x000000000000000000000000000000000000dead')
    expect(guide).toContain('Provider selection and validation')
    expect(guide).toContain('Hronaut authorization')
    expect(guide).toContain('| Dispatch |')
    expect(guide).toContain('| Submission |')
    expect(guide).toContain('| Independent observation |')
    expect(guide).toContain('| Unknown outcome |')
    expect(guide).toContain('Wrong workspace or top-level origin')
    expect(guide).toContain('Navigate, reload, or replace the tab')
    expect(guide).toContain('Let an untouched request expire')
    expect(guide).toContain('do not automatically retry')
    expect(guide).toContain('production dApp, funded account')
    expect(guide).not.toMatch(/(?:private key|recovery phrase).{0,40}(?:enter|import|paste)/i)
  })
})
