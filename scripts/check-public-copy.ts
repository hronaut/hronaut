import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

interface PublicFacts {
  schemaVersion: number
  factSetVersion: string
  lastReviewedAt: string
  product: {
    name: string
    sourceAvailability: string
    licenseName: string
    licenseIdentifier: string
    licensePath: string
  }
  subscription: {
    trialDays: number
    trialStartsAt: string
    currency: string
    monthlyPerNamedUser: number
    annualPerNamedUser: number
    annualReferenceTotal: number
    annualSavingsPercent: number
    activeDevicesPerSeat: number
  }
  urls: { homepage: string; setup: string; downloads: string; repository: string }
  directoryListing: {
    description: string
    deployment: string
    remoteDeploymentSupported: boolean
    install: string
    transport: string
    networkScope: string
    visibleBrowser: boolean
    humanTakeover: boolean
  }
  mcpRegistry: {
    name: string
    registryType: string
    latestRecordUrl: string
    versionRecordUrlTemplate: string
    adapterGuideUrl: string
    desktopApplicationRequired: boolean
    startsDesktopApplication: boolean
    remoteDeploymentSupported: boolean
  }
  platforms: Array<{ name: string; architectures: string[] }>
  clients: Array<{ id: string; name: string; setupUrl: string }>
  historicalPublications: Array<{ url: string; status: string; correctionPath: string }>
}

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url))
const errors: string[] = []
const read = (path: string): string => readFileSync(resolve(repositoryRoot, path), 'utf8')
const facts = JSON.parse(read('docs/PUBLIC_FACTS.json')) as PublicFacts
const report = (condition: unknown, message: string): void => { if (!condition) errors.push(message) }

report(facts.schemaVersion === 1, 'PUBLIC_FACTS.json has an unsupported schemaVersion')
report(/^\d{4}-\d{2}-\d{2}\.\d+$/u.test(facts.factSetVersion), 'PUBLIC_FACTS.json has an invalid factSetVersion')
report(/^\d{4}-\d{2}-\d{2}$/u.test(facts.lastReviewedAt), 'PUBLIC_FACTS.json has an invalid lastReviewedAt date')
report(facts.product.name === 'Hronaut', 'PUBLIC_FACTS.json has an unexpected product name')
report(facts.product.licensePath === 'LICENSE', 'PUBLIC_FACTS.json must point at LICENSE')
report(/^LicenseRef-[A-Za-z0-9.-]+$/u.test(facts.product.licenseIdentifier),
  'PUBLIC_FACTS.json must use a valid custom SPDX license reference')
report(facts.directoryListing.deployment === 'local-only', 'PUBLIC_FACTS.json must classify Hronaut as local-only')
report(facts.directoryListing.remoteDeploymentSupported === false,
  'PUBLIC_FACTS.json must reject remote deployment support')
report(facts.directoryListing.transport === 'streamable-http',
  'PUBLIC_FACTS.json has an unexpected MCP transport')
report(facts.directoryListing.networkScope === 'loopback-only',
  'PUBLIC_FACTS.json must keep the MCP server loopback-only')
report(facts.directoryListing.visibleBrowser && facts.directoryListing.humanTakeover,
  'PUBLIC_FACTS.json must preserve visible browser and human takeover facts')
report(facts.directoryListing.description.length >= 40 && facts.directoryListing.description.length <= 240,
  'PUBLIC_FACTS.json must provide a bounded directory description')
report(facts.directoryListing.install.includes('Hronaut desktop application')
  && facts.directoryListing.install.includes('Hronaut Home'),
'PUBLIC_FACTS.json must describe the local desktop installation flow')
report(facts.mcpRegistry.name === 'io.github.hronaut/hronaut',
  'PUBLIC_FACTS.json has an unexpected official MCP Registry name')
report(facts.mcpRegistry.registryType === 'mcpb',
  'PUBLIC_FACTS.json must classify the official Registry package as MCPB')
report(facts.mcpRegistry.desktopApplicationRequired
  && !facts.mcpRegistry.startsDesktopApplication
  && !facts.mcpRegistry.remoteDeploymentSupported,
'PUBLIC_FACTS.json must preserve the local desktop boundary for the MCP Registry package')
report(facts.mcpRegistry.latestRecordUrl.endsWith('/io.github.hronaut%2Fhronaut/versions/latest'),
  'PUBLIC_FACTS.json has an unexpected latest MCP Registry record URL')
report(facts.mcpRegistry.versionRecordUrlTemplate.endsWith('/io.github.hronaut%2Fhronaut/versions/{version}'),
  'PUBLIC_FACTS.json has an unexpected versioned MCP Registry record URL template')
report(facts.subscription.annualReferenceTotal === facts.subscription.monthlyPerNamedUser * 12,
  'The annual reference total does not equal twelve monthly payments')
report(facts.subscription.annualSavingsPercent
  === (1 - facts.subscription.annualPerNamedUser / facts.subscription.annualReferenceTotal) * 100,
'The annual savings percentage does not match the canonical prices')
report(new Set(facts.clients.map(client => client.id)).size === facts.clients.length,
  'PUBLIC_FACTS.json contains duplicate client IDs')

for (const [label, value] of [
  ...Object.entries(facts.urls),
  ['MCP Registry latest record', facts.mcpRegistry.latestRecordUrl],
  ['MCP Registry version record', facts.mcpRegistry.versionRecordUrlTemplate.replace('{version}', '1.0.0')],
  ['MCPB adapter guide', facts.mcpRegistry.adapterGuideUrl],
  ...facts.clients.map(client => [`client ${client.id}`, client.setupUrl] as const),
  ...facts.historicalPublications.map((publication, index) => [`historical publication ${index + 1}`, publication.url] as const)
]) {
  try {
    const url = new URL(value)
    report(url.protocol === 'https:' && !url.username && !url.password, `${label} must be a credential-free HTTPS URL`)
  } catch {
    errors.push(`${label} is not a valid public URL`)
  }
}

const currentSurfaces = [
  'README.md',
  'REFERENCE.md',
  'website/index.html',
  'docs/DIRECTORY_LISTINGS.md',
  'docs/SUPPORT_RECOVERY.md'
] as const
const staleClaims = [
  { pattern: /PolyForm Noncommercial/iu, description: 'superseded PolyForm license wording' },
  { pattern: /\$10\s*(?:\/|per(?:\s+named\s+user)?\s+per)\s*month/iu, description: 'superseded monthly price' },
  { pattern: /\$60\s*(?:\/|per(?:\s+named\s+user)?\s+per)\s*year/iu, description: 'superseded annual price' }
] as const
const unsupportedDeploymentClaims = [
  /remote deployment (?:is )?supported/iu,
  /supports remote deployment/iu,
  /one-click deploy(?:ment)? (?:of )?Hronaut/iu,
  /wait for Hronaut to deploy/iu,
  /hosted Hronaut (?:browser|connector|server)/iu
] as const

function checkCurrentClaims(label: string, source: string): void {
  report(source.includes(`$${facts.subscription.monthlyPerNamedUser}`), `${label} is missing the canonical monthly price`)
  report(source.includes(`$${facts.subscription.annualPerNamedUser}`), `${label} is missing the canonical annual price`)
  report(source.includes(`${facts.subscription.annualSavingsPercent}%`), `${label} is missing the canonical annual saving`)
  report(new RegExp(`${facts.subscription.trialDays}[- ]day`, 'iu').test(source), `${label} is missing the canonical trial duration`)
  report(new RegExp(facts.product.sourceAvailability, 'iu').test(source), `${label} is missing the source-availability wording`)
  for (const stale of staleClaims) report(!stale.pattern.test(source), `${label} contains ${stale.description}`)
}

for (const page of readdirSync(resolve(repositoryRoot, 'docs/reference'))) {
  const path = `docs/reference/${page}`
  const source = read(path)
  for (const stale of staleClaims) report(!stale.pattern.test(source), `${path} contains ${stale.description}`)
  for (const claim of unsupportedDeploymentClaims) {
    report(!claim.test(source), `${path} contains an unsupported remote deployment claim`)
  }
}
for (const path of currentSurfaces) {
  const source = read(path)
  checkCurrentClaims(path, source)
  for (const claim of unsupportedDeploymentClaims) {
    report(!claim.test(source), `${path} contains an unsupported remote deployment claim`)
  }
}
const supportGuide = read('docs/SUPPORT_RECOVERY.md')
report(supportGuide.includes(`Fact set: ${facts.factSetVersion}`),
  'SUPPORT_RECOVERY.md does not identify the current fact set')
report(supportGuide.includes(`Last verified: ${facts.lastReviewedAt}`),
  'SUPPORT_RECOVERY.md does not use the current review date')
for (const path of ['scripts/build-mcpb.ts'] as const) {
  const source = read(path)
  for (const stale of staleClaims) report(!stale.pattern.test(source), `${path} contains ${stale.description}`)
}

const readme = read('README.md')
for (const client of facts.clients) {
  const hasClientName = client.id === 'generic'
    ? /generic (?:Streamable HTTP |MCP )?(?:setup|client)/iu.test(readme)
    : readme.includes(client.name)
  report(hasClientName, `README.md is missing supported client ${client.name}`)
  report(readme.includes(client.setupUrl), `README.md is missing the setup URL for ${client.name}`)
}
for (const platform of facts.platforms) report(readme.includes(platform.name), `README.md is missing platform ${platform.name}`)

const packageJson = JSON.parse(read('package.json')) as { homepage?: string; license?: string }
const scoop = JSON.parse(read('packaging/scoop/hronaut.json')) as { homepage?: string; license?: string }
for (const [label, manifest] of [['package.json', packageJson], ['packaging/scoop/hronaut.json', scoop]] as const) {
  report(manifest.homepage === facts.urls.homepage, `${label} has a non-canonical homepage`)
  report(manifest.license === 'SEE LICENSE IN LICENSE', `${label} has a non-canonical license declaration`)
}

for (const argument of process.argv.slice(2)) {
  const path = resolve(process.cwd(), argument)
  const label = basename(path)
  try {
    report(statSync(path).size <= 1_048_576, `${label} exceeds the 1 MiB public-copy review limit`)
    const source = readFileSync(path, 'utf8')
    for (const stale of staleClaims) report(!stale.pattern.test(source), `${label} contains ${stale.description}`)
    for (const claim of unsupportedDeploymentClaims) {
      report(!claim.test(source), `${label} contains an unsupported remote deployment claim`)
    }
    if (/\b(?:price|pricing|subscription|trial|license)\b|\$\d/iu.test(source)) checkCurrentClaims(label, source)
  } catch (error) {
    errors.push(`${label} could not be read: ${error instanceof Error ? error.message : String(error)}`)
  }
}

if (errors.length) {
  for (const error of errors) console.error(`[public-copy] ${error}`)
  process.exit(1)
}

console.log(`[public-copy] ${facts.factSetVersion} verified: ${currentSurfaces.length} surfaces, ${facts.clients.length} clients, ${facts.platforms.length} platforms.`)
